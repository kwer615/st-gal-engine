/**
 * Douluo Gal Engine — SillyTavern Thin Adapter
 *
 * Strictly zero Tavern Helper / JS-Slash-Runner dependency.
 * Uses ONLY the official `SillyTavern.getContext()` API surface.
 * Namespaced under `extensionSettings['douluo-gal-engine']`.
 * Every listener & DOM node is paired with `dispose()` cleanup.
 */

import { AssetMatcher } from '../core/matcher.js';
import { GalStageState } from '../core/state.js';
import { GalStageRenderer } from '../core/renderer.js';
import { stripDirectorTags } from '../core/protocol.js';

export const EXTENSION_ID = 'douluo-gal-engine';
const DIRECTOR_PROMPT_KEY = 'douluo-gal-engine-director';

const DEFAULT_EXT_SETTINGS = {
    enabled: true,
    autoInjectPrompt: true,
    autoOpenOnDirectorTag: true,
    era: 'auto',
    theme: 'dark',
    showProtagonistSprite: false,
    artStyle: 'auto',
    allowNpcFallback: false,
    hideDirectorTagsInChat: true,
    customBaseUrl: '',
    externalPackUrl: '',
    extraProtagonistAliases: '',
};

function buildDirectorPromptText() {
    return `<gal_director_protocol>
你在撰写正常叙事与对话时，只需在场景切换、角色出场、神情变化或换装的瞬间，于对应段落前插入一行极简中文导演指令（方括号单独成行），正文照常抒写，绝不向读者解释指令。

可用指令：
1. [背景: 地点名, 时段] — 仅在真实转换场景或时段变化时输出；时段从 清晨/日间/黄昏/夜晚/雨雪/微光 中选。
2. [登场: 角色名, 槽位, 服装, 表情, 阶段] — 槽位用 左/中/右（最多同时 3 人，同槽新角色会自然顶替）；后三项可省略，按已换服装继承；跨时代/跨分组角色照常直接写原名登场。
3. [表情: 角色名, 表情] — 仅切换当前场上角色神情（微笑/平静/开心/害羞/生气/委屈/惊讶/认真/战斗/得意/深情）。
4. [换装: 角色名, 服装, 阶段] — 角色更换装束时输出（常服/校服/礼服/古风/军装/战斗/神装/正装/暗黑，或具体形态名如 外院新生绿校服/海神神装），换装后跨回合保持直至再次换装。
5. [退场: 角色名] / [清场] — 角色离场或过场切黑时使用。
6. [镜效: 震动/闪白/呼吸/微震] — 仅用于关键冲击瞬间。

严守边界：
- 仅在画面确实变化时发指令，不刷屏；未变化则不重复发 [背景] 或 [登场]。
- 禁止使用英文文件名或图片路径；路人甲/无名杂兵不要发 [登场]。
- 主角正常可用 [登场] 标注，前端默认隐藏主角立绘并由玩家自行决定是否开启。
</gal_director_protocol>`;
}

function isProtocolActiveInPreset(ctx) {
    try {
        const prompts = ctx?.chatCompletionSettings?.prompts;
        const orders = ctx?.chatCompletionSettings?.prompt_order;
        if (!Array.isArray(prompts)) return false;
        const enabledIds = new Set();
        if (Array.isArray(orders)) {
            for (const group of orders) {
                for (const item of group?.order || []) {
                    if (item?.enabled && item?.identifier) enabledIds.add(item.identifier);
                }
            }
        }
        return prompts.some((p) => {
            if (!p || typeof p.content !== 'string') return false;
            if (!p.content.includes('<gal_director_protocol>')) return false;
            if (enabledIds.size > 0 && p.identifier) return enabledIds.has(p.identifier);
            return p.enabled !== false;
        });
    } catch {
        return false;
    }
}

const LAUNCHER_ICON = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-4 4-2-2-6 5"/></svg>`;

function getStContext() {
    if (typeof globalThis.SillyTavern?.getContext === 'function') {
        return globalThis.SillyTavern.getContext();
    }
    return null;
}

async function loadCatalogJson() {
    const url = new URL('../data/catalog.json', import.meta.url);
    const res = await fetch(url);
    if (!res.ok) {
        throw new Error(`[${EXTENSION_ID}] Failed to load catalog.json (${res.status})`);
    }
    return res.json();
}

export async function mountSillyTavernAdapter() {
    const ctx = getStContext();
    if (!ctx) {
        console.warn(`[${EXTENSION_ID}] SillyTavern.getContext() not available; skipping ST adapter mount.`);
        return null;
    }

    const builtinCatalog = await loadCatalogJson();

    // Initialize namespaced extension settings cleanly
    ctx.extensionSettings = ctx.extensionSettings || {};
    ctx.extensionSettings[EXTENSION_ID] = {
        ...DEFAULT_EXT_SETTINGS,
        ...(ctx.extensionSettings[EXTENSION_ID] || {}),
    };
    const settings = ctx.extensionSettings[EXTENSION_ID];

    const matcher = new AssetMatcher(builtinCatalog, {
        packId: 'douluo',
        packName: '斗罗纪元（内置图包）',
        customBaseUrl: settings.customBaseUrl,
    });
    const state = new GalStageState(matcher, settings);

    const loadExternalPackByUrl = async (url) => {
        try {
            const res = await fetch(url);
            if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
            const json = await res.json();
            if (!json || typeof json !== 'object' || (!json.sprites && !json.backgrounds)) {
                return { ok: false, error: 'JSON 缺少 sprites 或 backgrounds 字段' };
            }
            const name = json.packName || json.name || '外部通用图包';
            matcher.setCatalog(json, { id: json.packId || 'external', name });
            settings.externalPackUrl = url;
            settings.era = 'auto';
            state.updateSettings({ era: 'auto' });
            saveSettings();
            replayFromCurrentChat();
            return { ok: true, name };
        } catch (err) {
            return { ok: false, error: err?.message || '网络错误' };
        }
    };

    const resetBuiltinPack = async () => {
        matcher.setCatalog(builtinCatalog, { id: 'douluo', name: '斗罗纪元（内置图包）' });
        settings.externalPackUrl = '';
        saveSettings();
        replayFromCurrentChat();
    };

    const syncProtagonistNames = () => {
        const curCtx = getStContext() || ctx;
        const extras = String(settings.extraProtagonistAliases || '')
            .split(/[,，、\s]+/)
            .map((s) => s.trim())
            .filter(Boolean);
        state.setProtagonistNames([curCtx.name1, ...extras]);
    };
    syncProtagonistNames();

    const syncDirectorPromptInjection = () => {
        const curCtx = getStContext() || ctx;
        if (typeof curCtx?.setExtensionPrompt !== 'function') return;
        const providedByPreset = isProtocolActiveInPreset(curCtx);
        const promptValue = (settings.enabled && settings.autoInjectPrompt && !providedByPreset)
            ? buildDirectorPromptText()
            : '';
        // extension_prompt_types.IN_CHAT = 1, depth = 1, scan = false, extension_prompt_roles.SYSTEM = 0
        try {
            curCtx.setExtensionPrompt(DIRECTOR_PROMPT_KEY, promptValue, 1, 1, false, 0);
        } catch {}
    };

    const cleanups = [];
    syncDirectorPromptInjection();
    cleanups.push(() => {
        const curCtx = getStContext() || ctx;
        try { curCtx?.setExtensionPrompt?.(DIRECTOR_PROMPT_KEY, '', 1, 1, false, 0); } catch {}
    });
    let isOpen = false;

    // 1) Overlay host container
    const hostEl = document.createElement('div');
    hostEl.id = 'dge-overlay-host';
    hostEl.className = 'dge-overlay-host';
    document.body.appendChild(hostEl);
    cleanups.push(() => hostEl.remove());

    // 2) Floating launcher toggle button
    const launcherBtn = document.createElement('button');
    launcherBtn.type = 'button';
    launcherBtn.id = 'dge-launcher-btn';
    launcherBtn.className = 'dge-launcher-btn';
    launcherBtn.title = '打开 / 收起斗罗 Gal 舞台';
    launcherBtn.innerHTML = LAUNCHER_ICON;
    document.body.appendChild(launcherBtn);
    cleanups.push(() => launcherBtn.remove());

    const saveSettings = () => {
        try {
            const curCtx = getStContext() || ctx;
            curCtx.saveSettingsDebounced?.();
        } catch {}
    };

    const setOpen = (next) => {
        isOpen = Boolean(next);
        hostEl.classList.toggle('is-open', isOpen);
        if (isOpen) {
            replayFromCurrentChat();
            renderer.render();
        }
    };

    const onLauncherClick = () => setOpen(!isOpen);
    launcherBtn.addEventListener('click', onLauncherClick);
    cleanups.push(() => launcherBtn.removeEventListener('click', onLauncherClick));

    // 3) Mount renderer inside overlay host
    const renderer = new GalStageRenderer(hostEl, state, matcher, {
        onSettingsChange(patch) {
            Object.assign(settings, patch);
            syncDirectorPromptInjection();
            saveSettings();
            syncSettingsPanel();
            if (patch.hideDirectorTagsInChat !== undefined) {
                cleanVisibleChatTags();
            }
            if (patch.era !== undefined || patch.artStyle !== undefined) {
                replayFromCurrentChat();
            }
        },
        onLoadPackUrl(url) {
            return loadExternalPackByUrl(url);
        },
        onResetBuiltinPack() {
            return resetBuiltinPack();
        },
        onReloadStage() {
            syncDirectorPromptInjection();
            replayFromCurrentChat();
            renderer.render();
        },
        isProtocolProvidedByPreset() {
            return isProtocolActiveInPreset(getStContext() || ctx);
        },
        onClose() {
            setOpen(false);
        },
        onSendInput(text) {
            // Submit through SillyTavern's standard chat textarea + send button cleanly
            const textarea = document.getElementById('send_textarea');
            const sendBtn = document.getElementById('send_but');
            if (textarea && sendBtn) {
                textarea.value = text;
                textarea.dispatchEvent(new Event('input', { bubbles: true }));
                sendBtn.click();
            }
        },
    });
    cleanups.push(() => renderer.destroy());

    if (settings.externalPackUrl) {
        loadExternalPackByUrl(settings.externalPackUrl).catch(() => {});
    }

    // 4) Non-destructive visual tag stripper for ST #chat display
    const cleanVisibleChatTags = () => {
        if (!settings.hideDirectorTagsInChat) return;
        const nodes = document.querySelectorAll('#chat .mes[is_user="false"] .mes_text');
        nodes.forEach((node) => {
            if (node.dataset.dgeCleanedLen === String(node.innerHTML.length)) return;
            const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
            let cur;
            while ((cur = walker.nextNode())) {
                if (/[\[【]\s*(?:背景|场景|BG|登场|立绘|出场|CHAR|表情|神情|EXPR|换装|服装|穿搭|OUTFIT|退场|离场|HIDE|清场|CLEAR|特写|聚焦|FOCUS|镜效|特效|FX|纪元|时代|ERA)/i.test(cur.nodeValue || '')) {
                    cur.nodeValue = stripDirectorTags(cur.nodeValue);
                }
            }
            node.dataset.dgeCleanedLen = String(node.innerHTML.length);
        });
    };

    // 5) Replay chat transcript from SillyTavern context
    const replayFromCurrentChat = () => {
        const curCtx = getStContext() || ctx;
        syncProtagonistNames();
        const chatArr = Array.isArray(curCtx.chat) ? curCtx.chat : [];
        const normalized = chatArr
            .filter((m) => m && !m.is_system)
            .map((m) => ({
                isUser: Boolean(m.is_user),
                name: m.name || '',
                text: String(m.mes || ''),
            }));

        const snap = state.replayTranscript(normalized);
        renderer.render();
        cleanVisibleChatTags();

        if (
            settings.enabled
            && settings.autoOpenOnDirectorTag
            && !isOpen
            && state.lastCommands.length > 0
        ) {
            isOpen = true;
            hostEl.classList.add('is-open');
            renderer.render();
        }
        return snap;
    };

    // 6) Subscribe to official SillyTavern eventSource events with paired off() cleanup
    const eventSource = ctx.eventSource;
    const ev = ctx.event_types || {};
    const bindStEvent = (eventName, handler) => {
        if (!eventSource || !eventName) return;
        eventSource.on(eventName, handler);
        cleanups.push(() => {
            try { eventSource.removeListener?.(eventName, handler); } catch {}
            try { eventSource.off?.(eventName, handler); } catch {}
        });
    };

    let streamTimer = null;
    const scheduleSync = () => {
        if (!settings.enabled) return;
        requestAnimationFrame(() => {
            replayFromCurrentChat();
            syncDirectorPromptInjection();
        });
    };

    const onStreamToken = (chunk) => {
        if (!settings.enabled || !isOpen) return;
        if (streamTimer) return;
        streamTimer = setTimeout(() => {
            streamTimer = null;
            const curCtx = getStContext() || ctx;
            const chatArr = Array.isArray(curCtx.chat) ? curCtx.chat : [];
            const last = chatArr.length ? chatArr[chatArr.length - 1] : null;
            const rawText = (typeof chunk === 'string' && chunk.length > 0)
                ? chunk
                : String(last?.mes || '');
            if (rawText) {
                state.applyStreamingText(rawText);
                renderer.render();
            }
        }, 120);
    };
    cleanups.push(() => {
        if (streamTimer) {
            clearTimeout(streamTimer);
            streamTimer = null;
        }
    });

    bindStEvent(ev.CHAT_CHANGED, scheduleSync);
    bindStEvent(ev.MESSAGE_RECEIVED, scheduleSync);
    bindStEvent(ev.MESSAGE_EDITED, scheduleSync);
    bindStEvent(ev.MESSAGE_SWIPED, scheduleSync);
    bindStEvent(ev.MESSAGE_DELETED, scheduleSync);
    bindStEvent(ev.GENERATION_ENDED, scheduleSync);
    bindStEvent(ev.STREAM_TOKEN_RECEIVED, onStreamToken);

    // 7) Mount slim 2-item settings entry into SillyTavern Extensions Drawer
    //    (All player-facing settings live inside the Gal Stage's own frosted-glass ⚙ Settings drawer)
    let panelRoot = null;
    const syncSettingsPanel = () => {
        if (!panelRoot) return;
        const enabledInput = panelRoot.querySelector('[data-setting="enabled"]');
        if (enabledInput) enabledInput.checked = Boolean(settings.enabled);
    };

    const settingsHost = document.getElementById('extensions_settings2') || document.getElementById('extensions_settings');
    if (settingsHost) {
        panelRoot = document.createElement('div');
        panelRoot.id = 'dge-extension-settings';
        panelRoot.className = 'inline-drawer';
        panelRoot.innerHTML = `
            <div class="inline-drawer-toggle inline-drawer-header">
                <b>Gal 导演引擎 · 多图包通用版</b>
                <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div class="inline-drawer-content">
                <div class="dge-st-settings">
                    <label class="dge-st-row"><span>启用 Gal 舞台引擎</span><input type="checkbox" data-setting="enabled" /></label>
                    <button type="button" class="menu_button dge-st-open-btn" data-action="open-stage">打开 Gal 舞台</button>
                    <div class="dge-st-hint">主角立绘、换装、多图包、跨时代分组与毛玻璃设置，均已收纳至 Gal 舞台右上角 ⚙ 设置页中。</div>
                </div>
            </div>
        `;
        settingsHost.appendChild(panelRoot);
        syncSettingsPanel();
        cleanups.push(() => panelRoot.remove());

        const onPanelChange = (e) => {
            const el = e.target.closest('[data-setting]');
            if (!el) return;
            const key = el.dataset.setting;
            settings[key] = el.type === 'checkbox' ? el.checked : el.value;
            state.updateSettings(settings);
            syncDirectorPromptInjection();
            saveSettings();
            launcherBtn.style.display = settings.enabled ? 'inline-flex' : 'none';
            renderer.render();
        };
        const onPanelClick = (e) => {
            if (e.target.closest('[data-action="open-stage"]')) setOpen(true);
        };
        panelRoot.addEventListener('change', onPanelChange);
        panelRoot.addEventListener('click', onPanelClick);
        cleanups.push(() => {
            panelRoot.removeEventListener('change', onPanelChange);
            panelRoot.removeEventListener('click', onPanelClick);
        });
    }

    launcherBtn.style.display = settings.enabled ? 'inline-flex' : 'none';

    return {
        extensionId: EXTENSION_ID,
        state,
        matcher,
        renderer,
        open: () => setOpen(true),
        close: () => setOpen(false),
        replay: replayFromCurrentChat,
        dispose() {
            for (let i = cleanups.length - 1; i >= 0; i--) {
                try { cleanups[i](); } catch {}
            }
            cleanups.length = 0;
        },
    };
}
