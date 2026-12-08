/**
 * GitHub Version Checker & SillyTavern Native Extension Updater
 *
 * Uses SillyTavern's official `/api/extensions/update` endpoint and compares
 * local `manifest.json` against the remote GitHub repository `manifest.json`.
 */

export function compareVersions(a, b) {
    const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
    const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
    const len = Math.max(pa.length, pb.length, 3);
    for (let i = 0; i < len; i++) {
        const va = pa[i] || 0;
        const vb = pb[i] || 0;
        if (va > vb) return 1;
        if (va < vb) return -1;
    }
    return 0;
}

export function parseGitHubRepo(urlStr) {
    const s = String(urlStr || '').trim();
    const m = s.match(/github\.com\/([^/\s]+)\/([^/\s#.]+?)(?:\.git)?(?:\/|$)/i);
    if (!m) return null;
    return { owner: m[1], repo: m[2] };
}

export function detectExtensionNameFromUrl(moduleUrl, fallbackName = 'third-party/st-gal-engine') {
    try {
        const pathname = new URL(moduleUrl).pathname;
        const m = pathname.match(/\/scripts\/extensions\/(third-party\/[^/]+)/i);
        if (m && m[1]) return decodeURIComponent(m[1]);
    } catch {}
    return fallbackName;
}

export async function readLocalManifest(baseUrl) {
    try {
        const res = await fetch(new URL('./manifest.json', baseUrl).href, { cache: 'no-store' });
        if (!res.ok) return null;
        return await res.json();
    } catch {
        return null;
    }
}

export async function checkRemoteUpdate({ localVersion = '1.0.0', repoUrl = '' } = {}) {
    const parsed = parseGitHubRepo(repoUrl);
    if (!parsed) {
        return {
            ok: false,
            hasUpdate: false,
            localVersion,
            remoteVersion: null,
            error: '未配置有效的 GitHub 仓库地址',
        };
    }

    const branches = ['main', 'master'];
    let lastError = '';
    for (const branch of branches) {
        const rawUrl = `https://raw.githubusercontent.com/${parsed.owner}/${parsed.repo}/${branch}/manifest.json?t=${Date.now()}`;
        try {
            const res = await fetch(rawUrl, { cache: 'no-store' });
            if (!res.ok) {
                lastError = `HTTP ${res.status}`;
                continue;
            }
            const manifest = await res.json();
            const remoteVersion = String(manifest?.version || '').trim();
            if (!remoteVersion) {
                lastError = '远端 manifest.json 缺少 version 字段';
                continue;
            }
            return {
                ok: true,
                hasUpdate: compareVersions(remoteVersion, localVersion) > 0,
                localVersion,
                remoteVersion,
                branch,
                repoUrl: `https://github.com/${parsed.owner}/${parsed.repo}`,
                checkedAt: Date.now(),
            };
        } catch (err) {
            lastError = String(err?.message || err || '网络请求失败');
        }
    }

    return {
        ok: false,
        hasUpdate: false,
        localVersion,
        remoteVersion: null,
        error: lastError || '无法连接 GitHub',
    };
}

export async function performSillyTavernUpdate({ extensionName, getRequestHeaders } = {}) {
    const preferred = String(extensionName || 'third-party/st-gal-engine').trim();
    const candidateNames = [...new Set([
        preferred,
        'third-party/st-gal-engine',
        'third-party/douluo-gal-engine',
        preferred.replace(/^third-party\//, ''),
    ].filter(Boolean))];
    const headers = typeof getRequestHeaders === 'function'
        ? getRequestHeaders()
        : { 'Content-Type': 'application/json' };

    const tryScope = async (extName, isGlobal) => {
        const res = await fetch('/api/extensions/update', {
            method: 'POST',
            headers,
            body: JSON.stringify({ extensionName: extName, global: isGlobal }),
        });
        const text = await res.text().catch(() => '');
        let data = null;
        try { data = text ? JSON.parse(text) : null; } catch {}
        return { ok: res.ok, status: res.status, data, text };
    };

    let result = null;
    for (const candidate of candidateNames) {
        result = await tryScope(candidate, false);
        if (result.ok) break;
        if (result.status === 404 || result.status === 500 || result.status === 400) {
            const retryGlobal = await tryScope(candidate, true);
            if (retryGlobal.ok) {
                result = retryGlobal;
                break;
            }
        }
    }

    if (!result.ok) {
        const detail = result.data?.message || result.data?.error || result.text || `HTTP ${result.status}`;
        const notGitHint = /not a git|repository|404/i.test(detail)
            ? '（当前文件夹为手动复制而非 Git 安装，请在酒馆扩展页用 GitHub 地址安装一次，之后即可一键自动更新）'
            : '';
        return {
            ok: false,
            message: `更新失败：${detail}${notGitHint}`,
        };
    }

    return {
        ok: true,
        isUpToDate: Boolean(result.data?.isUpToDate),
        shortCommitHash: result.data?.shortCommitHash || '',
        message: result.data?.isUpToDate
            ? '已是最新版本'
            : `已更新到最新提交 ${result.data?.shortCommitHash || ''}`.trim(),
    };
}
