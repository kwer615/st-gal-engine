/**
 * GitHub Version Checker & SillyTavern Native Extension Updater
 *
 * Check Git ancestry through SillyTavern. The public release number stays fixed.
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

export async function checkRemoteUpdate({ localVersion='1.0', getRequestHeaders } = {}) {
    const headers = getRequestHeaders?.() || { 'Content-Type':'application/json' };
    try {
        for (const global of [false,true]) {
            const res=await fetch('/api/extensions/version',{
                method:'POST', headers, body:JSON.stringify({extensionName:'st-gal-engine',global}),
            });
            if (res.status===404 && !global) continue;
            if (!res.ok) throw Error('Git 检查失败 HTTP '+res.status);
            const git=await res.json();
            if (!/^(?:https:\/\/github\.com\/|git@github\.com:)kwer615\/st-gal-engine(?:\.git)?\/?$/i.test(git.remoteUrl || '') ||
                git.currentBranchName!=='main' || !git.currentCommitHash || typeof git.isUpToDate!=='boolean') {
                throw Error('保留本地扩展，当前来源或分支与官方仓库不同');
            }
            return {ok:true,hasUpdate:!git.isUpToDate,localVersion,remoteVersion:'1.0',global,checkedAt:Date.now()};
        }
    } catch (error) {return {ok:false,hasUpdate:false,localVersion,error:error.message};}
}

export async function pullVerifiedUpdate(info,getRequestHeaders) {
    if (!info?.ok || !info.hasUpdate) return {ok:!!info?.ok,isUpToDate:!!info?.ok,message:info?.error || '已是最新提交'};
    const res=await fetch('/api/extensions/update',{method:'POST',headers:getRequestHeaders?.() || {'Content-Type':'application/json'},
        body:JSON.stringify({extensionName:'st-gal-engine',global:info.global})});
    if (!res.ok) return {ok:false,message:'扩展更新未完成，已保留本地文件。HTTP '+res.status};
    const data=await res.json();
    return {ok:true,isUpToDate:!!data.isUpToDate,shortCommitHash:data.shortCommitHash,
        message:data.isUpToDate?'已是最新提交':'扩展已更新，刷新页面生效'};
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
