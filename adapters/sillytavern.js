/**
 * Gal Director Engine — SillyTavern Thin Adapter
 *
 * Uses ONLY the official `SillyTavern.getContext()` API surface.
 * Zero dependency on third-party helper scripts.
 * Namespaced under `extensionSettings['douluo-gal-engine']`.
 * Every listener, prompt injection & DOM node is paired with `dispose()` cleanup.
 */

import { AssetMatcher } from '../core/matcher.js';
import { GalStageState } from '../core/state.js';
import { stripDirectorTags } from '../core/protocol.js';
import { PackRegistry } from '../core/packs.js';
import { createAssetsBridge } from '../core/assets-bridge.js';
import { mountGalStage } from '../core/stage.js';
import {
    detectExtensionNameFromUrl,
    readLocalManifest,
    checkRemoteUpdate,
    pullVerifiedUpdate,
} from '../core/updater.js';

export const EXTENSION_ID = 'douluo-gal-engine';
const DIRECTOR_PROMPT_KEY = 'douluo-gal-engine-director';

const IDENTITY_MAP_STORAGE_KEY = 'douluo_identity_map_v1';

const DEFAULT_EXT_SETTINGS = {
    enabled: true,
    injectDirectorPrompt: true,
    showProtagonistSprite: false,
    hideDirectorTagsInChat: true,
    era: 'auto',
    artStyle: 'auto',
    customBaseUrl: '',
    externalPackUrls: [],
    activePackId: 'douluo-builtin',
    customAliases: {},
    chatCustomAliases: {},
};

function buildDirectorPromptText() {
    return `<gal_director_protocol>
在每轮正文开头及场景/人物变化处，使用简洁方括号指令控制背景与立绘（竖线 | 与逗号 , 分隔均支持），前端会自动解析并隐藏指令，正文照常流畅书写：

1. 切换背景（场景未变时不要重复输出）：
   [背景:具体地点|时段=清晨/日间/黄昏/夜晚/雨雪/特殊]
2. 人物登场（同屏最多 3 人，位=左/中/右）：
   [登场:角色名|位=左/中/右|情=平静/微笑/开心/害羞/生气/委屈/惊讶/认真/战斗/得意/深情|装=常服/校服/礼服/古风/军装/战斗/神装/正装/暗黑|阶=幼年/少年/青年/成年/巅峰]
   - 只有真正出现在眼前且参与互动的角色才写 [登场]，远处路人或仅被提及者严禁登场。
   - 若为玩家主角本人，请加 |主角=是（前端默认隐藏主角立绘，由玩家手动决定是否显示）。
3. 切换表情（人物已在场时仅换神情）：
   [表情:角色名|情=害羞]
4. 人物换装 / 成长换期（会自动记住并持续生效，直到下次换装）：
   [换装:角色名|装=礼服|阶=青年]
5. 退场与清场：[退场:角色名] / [清场]
6. 镜效（可选）：[镜效:震动] / [镜效:闪白] / [镜效:渐暗] / [镜效:柔光]

【重要篇幅铁律】本导演指令仅负责 Gal 舞台镜头调度，严禁因此压缩或省略 <Thought> 深度思考思维链（必须写足 800~1200 字、硬性下限 ≥ 700 字的完整五步推演，每步 140~240 字）或缩减正文叙事篇幅与文笔细节！导演指令只能出现在正文对应段落前，切勿在 <Thought> 内输出真指令。
</gal_director_protocol>`;
}

function getStContext() {
    return typeof window !== 'undefined' && window.SillyTavern?.getContext
        ? window.SillyTavern.getContext()
        : null;
}

function escapeHtml(s) {
    return String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function liveCardState() {
    try {
        return window.DouluoRuntime?.getState?.() || window.DouluoStateStore?.getState?.()
            || window.DouluoStateStore?.loadChatState?.() || null;
    } catch { return null; }
}

function readEffectiveEra(settings, ctx, readState = liveCardState) {
    if (settings.era && /^D[1-4]$/i.test(settings.era)) return settings.era.toUpperCase();
    try {
        const cardState = readState();
        if (cardState?.era && /^D[1-4]$/i.test(cardState.era)) return cardState.era.toUpperCase();
    } catch {}
    try {
        const chat = Array.isArray(ctx?.chat) ? ctx.chat : [];
        for (let i = chat.length - 1; i >= Math.max(0, chat.length - 12); i--) {
            const text = String(chat[i]?.mes || '');
            const m = text.match(/\[(?:纪元|时代|era)[:：\s]*(D[1-4])\]/i)
                || text.match(/"era"\s*:\s*"(D[1-4])"/i);
            if (m) return m[1].toUpperCase();
        }
    } catch {}
    return 'D1';
}

export async function mountSillyTavernExtension({ baseUrl } = {}) {
    const resolvedBaseUrl = baseUrl || new URL('../', import.meta.url).href;
    const ctx = getStContext();
    if (!ctx) {
        console.warn(`[${EXTENSION_ID}] SillyTavern.getContext() unavailable.`);
        return null;
    }

    const cleanups = [];

    // 1) Load local manifest & built-in structured catalog
    const manifest = (await readLocalManifest(resolvedBaseUrl)) || {
        version: '1.0',
        homePage: 'https://github.com/kwer615/st-gal-engine',
    };
    const extensionName = detectExtensionNameFromUrl(resolvedBaseUrl, 'third-party/st-gal-engine');
    const officialInstall = extensionName === 'third-party/st-gal-engine';

    const catalogUrl = new URL('./data/catalog.json', resolvedBaseUrl).href;
    const res = await fetch(catalogUrl, { cache: 'no-cache' });
    if (!res.ok) {
        throw new Error(`[${EXTENSION_ID}] Failed to load catalog.json (${res.status})`);
    }
    const builtinCatalog = await res.json();

    // 2) Settings namespace
    const extSettings = ctx.extensionSettings || (ctx.extensionSettings = {});
    if (!extSettings[EXTENSION_ID] || typeof extSettings[EXTENSION_ID] !== 'object') {
        extSettings[EXTENSION_ID] = {};
    }
    const settings = Object.assign({}, DEFAULT_EXT_SETTINGS, extSettings[EXTENSION_ID]);
    extSettings[EXTENSION_ID] = settings;
    if (!Array.isArray(settings.externalPackUrls)) settings.externalPackUrls = [];
    if (!settings.customAliases || typeof settings.customAliases !== 'object' || Array.isArray(settings.customAliases)) {
        settings.customAliases = {};
    }
    if (!settings.chatCustomAliases || typeof settings.chatCustomAliases !== 'object' || Array.isArray(settings.chatCustomAliases)) {
        settings.chatCustomAliases = {};
    }

    const saveSettings = () => {
        extSettings[EXTENSION_ID] = settings;
        try { ctx.saveSettingsDebounced?.(); } catch {}
    };

    // The card returns a deep copy. One synchronous pass needs one copy, even
    // when many actors, aliases and beats read it. Never reuse it after a turn.
    let sceneRead;
    const readState = () => sceneRead === undefined ? liveCardState() : sceneRead;
    const withSceneRead = (run) => {
        if (sceneRead !== undefined) return run();
        sceneRead = liveCardState();
        try { return matcher.withSceneState(sceneRead, run); }
        finally { sceneRead = undefined; }
    };

    const resolveCurrentChatKey = () => {
        try {
            const idMap = window.DouluoIdentityMapV3 || window.parent?.DouluoIdentityMapV3;
            if (typeof idMap?.getChatKey === 'function') return idMap.getChatKey();
        } catch {}
        try {
            const cid = String(readState()?.campaignId || '').trim();
            if (cid) return `cid:${cid}`;
        } catch {}
        const curCtx = getStContext() || ctx;
        const chatId = String(curCtx?.chatId || '').trim();
        return chatId ? `chat:${chatId}` : 'chat:default';
    };

    const readSharedIdentityStorage = () => {
        try {
            const raw = window.localStorage?.getItem(IDENTITY_MAP_STORAGE_KEY);
            if (!raw) return { version: 1, global: {}, chats: {} };
            const parsed = JSON.parse(raw);
            return {
                version: 1,
                global: (parsed?.global && typeof parsed.global === 'object' && !Array.isArray(parsed.global)) ? { ...parsed.global } : {},
                chats: (parsed?.chats && typeof parsed.chats === 'object' && !Array.isArray(parsed.chats)) ? { ...parsed.chats } : {},
            };
        } catch {
            return { version: 1, global: {}, chats: {} };
        }
    };

    const writeSharedIdentityStorage = (obj) => {
        try {
            window.localStorage?.setItem(IDENTITY_MAP_STORAGE_KEY, JSON.stringify({
                version: 1,
                global: obj?.global || {},
                chats: obj?.chats || {},
            }));
        } catch {}
    };

    const getEffectiveCustomAliases = () => {
        const chatKey = resolveCurrentChatKey();
        const shared = readSharedIdentityStorage();
        const merged = {
            ...(shared.global || {}),
            ...(settings.customAliases || {}),
            ...(shared.chats?.[chatKey] || {}),
            ...(settings.chatCustomAliases?.[chatKey] || {}),
        };
        try {
            const cardState = readState();
            if (cardState?.characterAliases && typeof cardState.characterAliases === 'object') {
                Object.assign(merged, cardState.characterAliases);
            }
        } catch {}
        return merged;
    };

    // 3) PackRegistry + AssetMatcher + GalStageState + AssetsBridge
    const registry = new PackRegistry(builtinCatalog, {
        id: 'douluo-builtin',
        name: '斗罗纪元图库',
    });

    for (const extUrl of settings.externalPackUrls) {
        try {
            await registry.loadFromUrl(extUrl);
        } catch {}
    }
    if (settings.activePackId) {
        registry.setActivePack(settings.activePackId);
    }

    const getEffectiveGenderbendMap = () => {
        const merged = {};
        const absorb = (obj) => {
            if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return;
            for (const [k, v] of Object.entries(obj)) {
                if (typeof v === 'boolean') merged[k] = v;
                else if (v) merged[k] = true;
            }
        };
        try {
            const raw = window.localStorage?.getItem?.('douluo_genderbend_v1');
            if (raw) absorb(JSON.parse(raw));
        } catch {}
        try {
            const curCtx = getStContext() || ctx;
            absorb(curCtx?.chatMetadata?.variables?.douluo_genderbend);
        } catch {}
        try {
            const cardState = readState();
            absorb(cardState?.genderbends);
            absorb(cardState?.genderbendMap);
            absorb(cardState?.flags?.genderbendMap);
        } catch {}
        try {
            const es = window.DouluoEraSwitch || window.parent?.DouluoEraSwitch;
            if (typeof es?.getGenderbend === 'function') absorb(es.getGenderbend());
        } catch {}
        return merged;
    };

    const matcher = new AssetMatcher(registry.getActiveCatalog(), {
        baseUrl: settings.customBaseUrl || undefined,
        customAliases: getEffectiveCustomAliases(),
        genderbendProvider: getEffectiveGenderbendMap,
    });

    const syncCustomAliasesToMatcher = () => {
        matcher.setCustomAliases(getEffectiveCustomAliases());
    };

    const directorState = new GalStageState(matcher, {
        enabled: settings.enabled,
        era: readEffectiveEra(settings, ctx),
        showProtagonistSprite: Boolean(settings.showProtagonistSprite),
        artStyle: settings.artStyle,
        allowNpcFallback: false,
        hideDirectorTagsInChat: settings.hideDirectorTagsInChat,
        customBaseUrl: settings.customBaseUrl,
    });

    const syncProtagonistNames = () => {
        const curCtx = getStContext() || ctx;
        const names = [];
        if (curCtx.name1) names.push(curCtx.name1);
        try {
            const pName = readState()?.player?.name;
            if (pName) names.push(pName);
        } catch {}
        directorState.setProtagonistNames(names);
    };
    syncProtagonistNames();

    const assetsBridge = createAssetsBridge({ matcher, state: directorState, registry });

    // 4) Director Prompt Injection via official SillyTavern setExtensionPrompt
    const presetAlreadyHasDirectorPrompt = (curCtx) => {
        try {
            const prompts = curCtx?.chatCompletionSettings?.prompts;
            const orders = curCtx?.chatCompletionSettings?.prompt_order;
            if (!Array.isArray(prompts)) return false;
            const entry = prompts.find((p) => p && (p.identifier === 'douluo_gal_director_v3' || String(p.content || '').includes('<gal_director_protocol>')));
            if (!entry) return false;
            if (Array.isArray(orders)) {
                const activeGroup = orders.find((g) => g && g.character_id === 100001) || orders[0];
                const ordItem = activeGroup?.order?.find?.((o) => o?.identifier === entry.identifier);
                if (ordItem) return Boolean(ordItem.enabled);
            }
            return entry.enabled !== false;
        } catch {
            return false;
        }
    };
    const syncDirectorPrompt = () => {
        const curCtx = getStContext() || ctx;
        if (typeof curCtx.setExtensionPrompt !== 'function') return;
        const shouldInject = Boolean(settings.enabled && settings.injectDirectorPrompt && !presetAlreadyHasDirectorPrompt(curCtx));
        const pos = curCtx.extension_prompt_types?.IN_CHAT ?? 1;
        const role = curCtx.extension_prompt_roles?.SYSTEM ?? 0;
        try {
            curCtx.setExtensionPrompt(
                DIRECTOR_PROMPT_KEY,
                shouldInject ? buildDirectorPromptText() : '',
                pos,
                2,
                false,
                role
            );
        } catch {}
    };
    syncDirectorPrompt();
    cleanups.push(() => {
        const curCtx = getStContext() || ctx;
        try { curCtx.setExtensionPrompt?.(DIRECTOR_PROMPT_KEY, '', 1, 2, false, 0); } catch {}
    });

    // 5) GitHub Updater bridge
    let updateInfo = null;
    let stageInst = null;
    let prepareStage = () => {};
    let panelRoot = null;

    const refreshPanelUpdateUi = (statusText = '') => {
        if (!panelRoot) return;
        const badgeEl = panelRoot.querySelector('[data-dge-st-version]');
        const msgEl = panelRoot.querySelector('[data-dge-st-status]');
        const upBtn = panelRoot.querySelector('[data-dge-st-update]');
        if (badgeEl) {
            badgeEl.textContent = updateInfo?.hasUpdate
                ? `v${manifest.version} · 有新提交`
                : `v${manifest.version}`;
            badgeEl.classList.toggle('is-new', Boolean(updateInfo?.hasUpdate));
        }
        if (upBtn) {
            upBtn.classList.toggle('is-primary', Boolean(updateInfo?.hasUpdate));
        }
        if (msgEl && statusText) {
            msgEl.textContent = statusText;
        }
    };

    const updater = {
        checkUpdate: async () => {
            if (!officialInstall) return {ok:false,hasUpdate:false,error:'保留自定义安装目录'};
            const info = await checkRemoteUpdate({
                localVersion: manifest.version,
                getRequestHeaders: (getStContext() || ctx).getRequestHeaders,
            });
            updateInfo = info;
            stageInst?.setUpdateInfo?.(info);
            refreshPanelUpdateUi(
                info.ok
                    ? (info.hasUpdate ? '发现新的 Git 提交' : '已是最新版本')
                    : (info.error || '更新检测失败')
            );
            return info;
        },
        performUpdate: async () => {
            const curCtx = getStContext() || ctx;
            refreshPanelUpdateUi('正在通过酒馆拉取最新更新…');
            const result = await pullVerifiedUpdate(await updater.checkUpdate(),curCtx.getRequestHeaders);
            refreshPanelUpdateUi(result.message);
            if (result.ok && !result.isUpToDate) window.toastr?.info?.('Gal 已更新，刷新一次页面生效。');
            return result;
        },
    };

    // 6) Settings bridge shared between Stage Settings drawer & ST Extensions panel
    const settingsBridge = {
        version: manifest.version,
        getSettings: () => ({ ...settings }),
        updateSettings: (patch = {}) => {
            Object.assign(settings, patch);
            saveSettings();
            if (patch.customBaseUrl !== undefined) {
                matcher.setBaseUrl(settings.customBaseUrl);
                directorState.updateSettings({ customBaseUrl: settings.customBaseUrl });
            }
            if (patch.showProtagonistSprite !== undefined) {
                directorState.updateSettings({ showProtagonistSprite: Boolean(settings.showProtagonistSprite) });
            }
            if (patch.hideDirectorTagsInChat !== undefined) {
                directorState.updateSettings({ hideDirectorTagsInChat: Boolean(settings.hideDirectorTagsInChat) });
                cleanVisibleChatTags();
            }
            if (patch.injectDirectorPrompt !== undefined || patch.enabled !== undefined) {
                syncDirectorPrompt();
            }
            const toggleEl = document.getElementById('douluo-gal-mode-toggle');
            if (toggleEl) {
                toggleEl.style.display = settings.enabled ? '' : 'none';
            }
            if (!settings.enabled && stageInst?.isOpen?.()) {
                stageInst.close();
            }
        },
        usePack: (packId) => {
            if (!registry.setActivePack(packId)) return false;
            settings.activePackId = packId;
            saveSettings();
            matcher.setCatalog(registry.getActiveCatalog());
            return true;
        },
        removePack: (packId) => {
            const target = registry.listPacks().find((p) => p.id === packId);
            if (!registry.removePack(packId)) return false;
            if (target?.url) {
                settings.externalPackUrls = settings.externalPackUrls.filter((u) => u !== target.url);
            }
            settings.activePackId = registry.activePackId;
            saveSettings();
            matcher.setCatalog(registry.getActiveCatalog());
            return true;
        },
        addPackUrl: async (url) => {
            const loaded = await registry.loadFromUrl(url);
            if (!loaded.ok) return loaded;
            if (!settings.externalPackUrls.includes(url)) {
                settings.externalPackUrls.push(url);
            }
            settings.activePackId = loaded.id;
            saveSettings();
            matcher.setCatalog(registry.getActiveCatalog());
            return loaded;
        },
        listCatalogCharacters: () => matcher.listAllCharacterNames(),
        listIdentityMappings: () => {
            const chatKey = resolveCurrentChatKey();
            const shared = readSharedIdentityStorage();
            const chatMap = {
                ...(shared.chats?.[chatKey] || {}),
                ...(settings.chatCustomAliases?.[chatKey] || {}),
            };
            const globalMap = {
                ...(shared.global || {}),
                ...(settings.customAliases || {}),
            };
            try {
                const cardState = readState();
                if (cardState?.characterAliases && typeof cardState.characterAliases === 'object') {
                    Object.assign(chatMap, cardState.characterAliases);
                }
            } catch {}
            const list = [];
            for (const [alias, target] of Object.entries(chatMap)) {
                if (alias && target) list.push({ alias, target, scope: 'chat' });
            }
            for (const [alias, target] of Object.entries(globalMap)) {
                if (alias && target) {
                    list.push({
                        alias,
                        target,
                        scope: 'global',
                        overriddenByChat: Object.prototype.hasOwnProperty.call(chatMap, alias),
                    });
                }
            }
            return list;
        },
        setIdentityMapping: (aliasRaw, targetRaw, scope = 'chat') => {
            const alias = String(aliasRaw || '').trim();
            const target = String(targetRaw || '').trim();
            if (!alias || !target) return { ok: false, error: '请填写完整的原名与目标角色名' };
            const normScope = scope === 'global' ? 'global' : 'chat';
            const chatKey = resolveCurrentChatKey();
            if (normScope === 'global') {
                settings.customAliases[alias] = target;
            } else {
                if (!settings.chatCustomAliases[chatKey] || typeof settings.chatCustomAliases[chatKey] !== 'object') {
                    settings.chatCustomAliases[chatKey] = {};
                }
                settings.chatCustomAliases[chatKey][alias] = target;
            }
            saveSettings();
            // 同步写入共享身份映射总线（气泡 + 状态栏 + Gal 舞台三端共用）
            const idMap = window.DouluoIdentityMapV3 || window.parent?.DouluoIdentityMapV3;
            if (typeof idMap?.set === 'function') {
                idMap.set(alias, target, { scope: normScope, silent: true });
            } else {
                const shared = readSharedIdentityStorage();
                if (normScope === 'global') {
                    shared.global[alias] = target;
                } else {
                    if (!shared.chats[chatKey]) shared.chats[chatKey] = {};
                    shared.chats[chatKey][alias] = target;
                }
                writeSharedIdentityStorage(shared);
            }
            // 若在斗罗角色卡中，同步写入当前存档 state.characterAliases 以支持跨卡续档备份
            if (normScope === 'chat') {
                try {
                    const rt = window.DouluoRuntime;
                    if (typeof rt?.applyManualPatch === 'function') {
                        Promise.resolve(rt.applyManualPatch({ _manualEdit: true, characterAliasesSet: { [alias]: target } })).catch(() => {});
                    }
                } catch {}
            }
            syncCustomAliasesToMatcher();
            try { window.dispatchEvent(new CustomEvent('douluo:identity-map-changed', { detail: { action: 'set', alias, target, scope: normScope, source: 'gal-stage' } })); } catch {}
            try { window.DouluoRuntime?.getBubbles?.()?.refresh?.(); } catch {}
            return { ok: true, alias, target, scope: normScope };
        },
        removeIdentityMapping: (aliasRaw, scope = 'all') => {
            const alias = String(aliasRaw || '').trim();
            if (!alias) return { ok: false };
            const chatKey = resolveCurrentChatKey();
            if (scope === 'all' || scope === 'global') {
                delete settings.customAliases[alias];
            }
            if ((scope === 'all' || scope === 'chat') && settings.chatCustomAliases[chatKey]) {
                delete settings.chatCustomAliases[chatKey][alias];
                if (!Object.keys(settings.chatCustomAliases[chatKey]).length) delete settings.chatCustomAliases[chatKey];
            }
            saveSettings();
            const idMap = window.DouluoIdentityMapV3 || window.parent?.DouluoIdentityMapV3;
            if (typeof idMap?.remove === 'function') {
                idMap.remove(alias, { scope, silent: true });
            } else {
                const shared = readSharedIdentityStorage();
                if (scope === 'all' || scope === 'global') delete shared.global[alias];
                if ((scope === 'all' || scope === 'chat') && shared.chats[chatKey]) {
                    delete shared.chats[chatKey][alias];
                    if (!Object.keys(shared.chats[chatKey]).length) delete shared.chats[chatKey];
                }
                writeSharedIdentityStorage(shared);
            }
            if (scope === 'all' || scope === 'chat') {
                try {
                    const rt = window.DouluoRuntime;
                    if (typeof rt?.applyManualPatch === 'function') {
                        Promise.resolve(rt.applyManualPatch({ _manualEdit: true, characterAliasesRemove: [alias] })).catch(() => {});
                    }
                } catch {}
            }
            syncCustomAliasesToMatcher();
            try { window.dispatchEvent(new CustomEvent('douluo:identity-map-changed', { detail: { action: 'remove', alias, scope, source: 'gal-stage' } })); } catch {}
            try { window.DouluoRuntime?.getBubbles?.()?.refresh?.(); } catch {}
            return { ok: true };
        },
    };

    // 7) Mount the full crystal frosted-glass Gal Stage (ported directly from gal-stage.js)
    const runtimeApi = {
        getState: () => {
            try {
                const s = readState();
                if (s && typeof s === 'object') return s;
            } catch {}
            return { era: directorState.era };
        },
    };

    // Live source of truth for SillyTavern's native Send/Stop button state:
    // public/script.js activateSendButtons / deactivateSendButtons strictly toggle:
    //   1) document.body.dataset.generating = 'true' (deleted on activateSendButtons)
    //   2) #mes_stop style.display = 'flex' / 'none'
    const readHostUiGenerating = () => {
        try {
            if (document?.body?.dataset?.generating === 'true') return true;
            const stopEl = document?.getElementById?.('mes_stop');
            if (stopEl) {
                const inlineDisp = String(stopEl.style?.display || '').trim().toLowerCase();
                if (inlineDisp && inlineDisp !== 'none') return true;
                if (inlineDisp === 'none') return false;
                const cs = window.getComputedStyle?.(stopEl);
                if (cs) return cs.display !== 'none' && cs.visibility !== 'hidden';
            }
        } catch {}
        return false;
    };

    let isCurrentlyGenerating = readHostUiGenerating();

    stageInst = mountGalStage(runtimeApi, {
        assetsBridge,
        directorState,
        matcher,
        registry,
        updater,
        settingsBridge,
        isHostGenerating: () => readHostUiGenerating(),
        withSceneRead,
        beforeOpen: () => prepareStage(),
    });

    if (!settings.enabled) {
        const btn = document.getElementById('douluo-gal-mode-toggle');
        if (btn) btn.style.display = 'none';
    }

    cleanups.push(() => {
        try { stageInst?.destroy?.(); } catch {}
    });

    // 8) Clean visible [背景]/[登场]/[换装]/[镜效] tags in SillyTavern chat log via safe DOM Text-Node walking.
    // CRITICAL: Never overwrite node.innerHTML on .mes_text — doing so destroys DouluoMessageBubbles' live
    // .dl-bubble-view DOM reference and breaks all avatar/choice click handlers!
    const TAG_DETECT_RX = /[\[【]\s*(?:背景|场景|登场|出场|立绘|表情|神情|换装|服装|穿搭|退场|离场|清场|特写|聚焦|镜效|特效|纪元|时代|bg|char|expr|outfit|hide|clear|focus|fx|era)/i;
    const PARTIAL_TAIL_DETECT_RX = /[\[【][^\]]{0,48}$/;
    const cleanVisibleChatTags = (streaming = false, changed = null) => {
        if (!settings.hideDirectorTagsInChat) return;
        const nodes = changed || document.querySelectorAll('#chat .mes_text');
        if (!nodes || !nodes.length) return;
        const startIdx = streaming ? Math.max(0, nodes.length - 1) : 0;
        const targets = [];
        for (let i = startIdx; i < nodes.length; i++) targets.push(nodes[i]);
        targets.forEach((node) => {
            if (!node) return;
            const fullTxt = String(node.textContent || '');
            const hasFull = TAG_DETECT_RX.test(fullTxt);
            const hasPartial = streaming && PARTIAL_TAIL_DETECT_RX.test(fullTxt.trimEnd());
            if (!hasFull && !hasPartial) return;
            try {
                const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, null);
                const textNodes = [];
                let cur;
                while ((cur = walker.nextNode())) {
                    const pTag = cur.parentElement?.tagName;
                    if (pTag === 'STYLE' || pTag === 'SCRIPT' || pTag === 'TEXTAREA') continue;
                    textNodes.push(cur);
                }
                for (let i = 0; i < textNodes.length; i++) {
                    const tn = textNodes[i];
                    const orig = String(tn.nodeValue || '');
                    const isLast = streaming && i === textNodes.length - 1;
                    if (!TAG_DETECT_RX.test(orig) && !(isLast && PARTIAL_TAIL_DETECT_RX.test(orig.trimEnd()))) continue;
                    const cleaned = stripDirectorTags(orig, { streaming: isLast });
                    if (cleaned !== orig) {
                        tn.nodeValue = cleaned;
                        // Collapse empty wrapper <p> left behind when a director tag stood alone on its own line
                        const parentEl = tn.parentElement;
                        if (parentEl && parentEl !== node && (parentEl.tagName === 'P' || parentEl.classList?.contains('dl-narration')) && !parentEl.querySelector('*') && !String(parentEl.textContent || '').trim()) {
                            parentEl.style.display = 'none';
                        }
                    }
                }
            } catch {}
        });
    };

    // 8.5) Hide floor-0 opening HTML from BOTH AI prompt context (is_system = true) and chat view
    // once the player has started the story, so tens of thousands of tokens of opening code are NEVER sent to AI.
    let lastHiddenOpeningChatKey = '';
    const hideCompletedOpeningFloor = () => {
        const curCtx = getStContext() || ctx;
        const chatArr = Array.isArray(curCtx?.chat) ? curCtx.chat : [];
        if (chatArr.length < 2) return;
        const hasLaterTurn = chatArr.slice(1).some((m) => m && !m.is_system && String(m.mes || '').trim());
        if (!hasLaterTurn) return;

        // Also dismiss opening overlay inside Gal stage if it was still open
        if (stageInst?.isOpeningOpen?.()) {
            stageInst.markUserTurnDispatched?.();
        }

        const firstMsg = chatArr[0];
        const rawFirstMes = String(firstMsg?.mes || '');
        const firstMesEl = document.querySelector('#chat .mes[mesid="0"]');
        const hasOpeningDom = Boolean(firstMesEl?.querySelector?.('iframe[srcdoc*="douluo-opening-shell-v1"], .douluo-opening-shell, [data-douluo-opening]'));
        const isOpeningFloor = hasOpeningDom || rawFirstMes.includes('douluo-opening-shell-v1');
        if (!isOpeningFloor) return;

        let changed = false;
        if (firstMsg && !firstMsg.is_system) {
            firstMsg.is_system = true;
            changed = true;
        }
        if (firstMesEl) {
            if (firstMesEl.getAttribute('is_system') !== 'true') {
                firstMesEl.setAttribute('is_system', 'true');
            }
            if (firstMesEl.style.display !== 'none') {
                firstMesEl.style.display = 'none';
            }
        }
        const chatKey = `${curCtx?.chatId || ''}:${rawFirstMes.length}`;
        if (changed && lastHiddenOpeningChatKey !== chatKey) {
            lastHiddenOpeningChatKey = chatKey;
            try {
                if (typeof curCtx?.saveChat === 'function') {
                    Promise.resolve(curCtx.saveChat()).catch(() => {});
                } else if (typeof window.saveChatConditional === 'function') {
                    Promise.resolve(window.saveChatConditional()).catch(() => {});
                }
            } catch {}
        }
    };

    // 9) Sync director state & refresh stage from SillyTavern chat events
    const syncFromChat = (resetIndex = true, loadOpts = {}) => {
        if (!settings.enabled) return;
        if (!loadOpts.opening && !stageInst?.isOpen?.()) {
            // The hidden director has no consumer. Parse only when opened.
            if (!loadOpts.streaming) { hideCompletedOpeningFloor(); cleanVisibleChatTags(false); }
            return;
        }
        return withSceneRead(() => replayAndRefresh(resetIndex, loadOpts));
    };
    const replayAndRefresh = (resetIndex, loadOpts) => {
        const curCtx = getStContext() || ctx;
        syncProtagonistNames();
        syncCustomAliasesToMatcher();
        const era = readEffectiveEra(settings, curCtx, readState);
        if (directorState.era !== era) {
            directorState.updateSettings({ era });
        }

        hideCompletedOpeningFloor();

        const chatArr = Array.isArray(curCtx.chat) ? curCtx.chat : [];
        const normalized = chatArr
            .filter((m) => m && !m.is_system)
            .map((m) => ({
                source: m,
                isUser: Boolean(m.is_user),
                name: m.name || '',
                text: String(m.mes || ''),
            }));

        const liveText = typeof loadOpts?.liveStreamText === 'string' ? loadOpts.liveStreamText : '';
        if (liveText) {
            const lastItem = normalized[normalized.length - 1];
            if (lastItem && !lastItem.isUser) {
                if (liveText.length >= lastItem.text.length) lastItem.text = liveText;
            } else {
                normalized.push({ isUser: false, name: curCtx?.name2 || '', text: liveText });
            }
        }

        directorState.replayTranscript(normalized);
        cleanVisibleChatTags(Boolean(loadOpts?.streaming));

        if (stageInst?.isOpen?.()) {
            stageInst.refresh(resetIndex, loadOpts);
        }
    };

    prepareStage = () => syncFromChat(false,{opening:true});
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
    let latestStreamText = '';
    const onMessageSent = () => {
        if (!settings.enabled) return;
        stageInst?.markUserTurnDispatched?.();
        hideCompletedOpeningFloor();
        requestAnimationFrame(() => {
            hideCompletedOpeningFloor();
            syncFromChat(false, { streaming: false });
        });
    };
    const syncGeneratingFromHostUi = (statusText = 'AI 正在演绎本幕剧情…') => {
        const busy = readHostUiGenerating();
        isCurrentlyGenerating = busy;
        stageInst?.setGenerating?.(busy, busy ? statusText : '');
        return busy;
    };

    const onGenStart = (type, genOpts, dryRun) => {
        if (!settings.enabled) return;
        // CRITICAL: SillyTavern emits GENERATION_STARTED even for dryRun (token counting) and quiet prompts!
        // Those NEVER switch ST's send button to Stop and often never emit GENERATION_ENDED.
        if (dryRun === true) return;
        if (type === 'quiet' || genOpts?.quiet_prompt) return;

        latestStreamText = '';
        const curCtx = getStContext() || ctx;
        const chatArr = Array.isArray(curCtx?.chat) ? curCtx.chat : [];
        if (chatArr.length >= 2) {
            stageInst?.markUserTurnDispatched?.();
        }
        hideCompletedOpeningFloor();

        // Only flip Gal to generating if ST actually enters generating state (survives slash-command abort / disconnected API)
        if (readHostUiGenerating()) {
            isCurrentlyGenerating = true;
            stageInst?.setGenerating?.(true, 'AI 正在演绎本幕剧情…');
        } else {
            // ST calls deactivateSendButtons() asynchronously after GENERATION_STARTED; verify on next ticks
            setTimeout(() => {
                if (!settings.enabled) return;
                syncGeneratingFromHostUi('AI 正在演绎本幕剧情…');
            }, 120);
        }
    };
    const onGenEnd = () => {
        isCurrentlyGenerating = false;
        latestStreamText = '';
        if (streamTimer) { clearTimeout(streamTimer); streamTimer = null; }
        stageInst?.setGenerating?.(false);
        requestAnimationFrame(() => syncFromChat(false, { streaming: false, forceLatest: true }));
    };
    const onStreamToken = (chunkOrText) => {
        if (!settings.enabled) return;
        if (readHostUiGenerating()) {
            isCurrentlyGenerating = true;
        }
        if (typeof chunkOrText === 'string' && chunkOrText.length) {
            latestStreamText = chunkOrText;
        }
        if (streamTimer) return;
        streamTimer = setTimeout(() => {
            streamTimer = null;
            cleanVisibleChatTags(true);
            if (stageInst?.isOpen?.()) {
                syncFromChat(false, { streaming: true, liveStreamText: latestStreamText });
            }
        }, 180);
    };
    cleanups.push(() => {
        if (streamTimer) { clearTimeout(streamTimer); streamTimer = null; }
    });

    // Live observer on SillyTavern's native generating indicators (body[data-generating] & #mes_stop)
    // Guarantees Gal send/stop button mirrors ST's native button 1:1 with zero drift.
    if (typeof MutationObserver === 'function') {
        const genUiObs = new MutationObserver(() => {
            if (!settings.enabled) return;
            const busy = readHostUiGenerating();
            if (busy !== isCurrentlyGenerating) {
                isCurrentlyGenerating = busy;
                stageInst?.setGenerating?.(busy, busy ? 'AI 正在演绎本幕剧情…' : '');
                if (!busy) {
                    requestAnimationFrame(() => syncFromChat(false, { streaming: false, forceLatest: true }));
                }
            }
        });
        if (document.body) {
            genUiObs.observe(document.body, { attributes: true, attributeFilter: ['data-generating'] });
        }
        const stopBtnEl = document.getElementById('mes_stop');
        if (stopBtnEl) {
            genUiObs.observe(stopBtnEl, { attributes: true, attributeFilter: ['style', 'class'] });
        }
        cleanups.push(() => {
            try { genUiObs.disconnect(); } catch {}
        });
    }

    // Lightweight debounced #chat observer (childList only — no per-keystroke characterData storm!):
    // guarantees raw director tags never flash and floor-0 opening stays hidden without causing global lag.
    const chatRootEl = document.getElementById('chat');
    if (chatRootEl && typeof MutationObserver === 'function') {
        let obsTimer = null;
        const changed = new Set();
        const chatObs = new MutationObserver(records => {
            if (!settings.enabled) return;
            for (const mutation of records) {
                const owner = mutation.target.closest?.('.mes_text');
                if (owner) changed.add(owner);
                else for (const added of mutation.addedNodes) {
                    if (added.matches?.('.mes_text')) changed.add(added);
                    for (const node of added.querySelectorAll?.('.mes_text') || []) changed.add(node);
                }
            }
            if (!changed.size || obsTimer) return;
            obsTimer = setTimeout(() => {
                obsTimer = null;
                const pending = [...changed].filter(node => node.isConnected);
                changed.clear();
                if (!settings.enabled) return;
                cleanVisibleChatTags(false, pending);
                hideCompletedOpeningFloor();
            }, 160);
        });
        chatObs.observe(chatRootEl, { childList: true, subtree: true });
        cleanups.push(() => {
            try { chatObs.disconnect(); } catch {}
            if (obsTimer) clearTimeout(obsTimer);
            changed.clear();
        });
    }

    bindStEvent(ev.CHAT_CHANGED, () => requestAnimationFrame(() => {
        isCurrentlyGenerating = false;
        stageInst?.resetChatSession?.();
        syncDirectorPrompt();
        syncFromChat(false);
    }));
    bindStEvent(ev.MESSAGE_SENT, onMessageSent);
    bindStEvent(ev.MESSAGE_RECEIVED, () => requestAnimationFrame(() => syncFromChat(false, { streaming: false, forceLatest: true })));
    bindStEvent(ev.MESSAGE_EDITED, () => requestAnimationFrame(() => syncFromChat(false, { streaming: false, forceLatest: true })));
    bindStEvent(ev.MESSAGE_SWIPED, () => requestAnimationFrame(() => syncFromChat(false, { streaming: false, forceLatest: true })));
    bindStEvent(ev.MESSAGE_DELETED, () => requestAnimationFrame(() => syncFromChat(false, { streaming: false, forceLatest: true })));
    bindStEvent(ev.GENERATION_STARTED, onGenStart);
    bindStEvent(ev.GENERATION_ENDED, onGenEnd);
    bindStEvent(ev.GENERATION_STOPPED, onGenEnd);
    bindStEvent(ev.STREAM_TOKEN_RECEIVED, onStreamToken);

    // 监听来自状态栏 / 对话气泡头像弹窗或外部的映射变更，立即刷新立绘匹配与舞台显示
    const onIdentityMapChanged = () => {
        syncCustomAliasesToMatcher();
        syncFromChat(false, { streaming: false, forceLatest: true, forceRerender: true });
    };
    window.addEventListener('douluo:identity-map-changed', onIdentityMapChanged);
    cleanups.push(() => window.removeEventListener('douluo:identity-map-changed', onIdentityMapChanged));

    // 监听娘化开关或世界书变更，立即重算导演状态与舞台立绘（无需重新生成正文）
    const onGenderbendOrWorldbookChanged = () => {
        syncFromChat(false, { streaming: false, forceLatest: true, forceRerender: true });
    };
    window.addEventListener('douluo:genderbend-change', onGenderbendOrWorldbookChanged);
    cleanups.push(() => window.removeEventListener('douluo:genderbend-change', onGenderbendOrWorldbookChanged));
    if (ev.WORLDINFO_UPDATED) {
        bindStEvent(ev.WORLDINFO_UPDATED, () => {
            if (!stageInst?.isOpen?.()) return;
            try {
                const es = window.DouluoEraSwitch || window.parent?.DouluoEraSwitch;
                if (typeof es?.getEraStatus === 'function') {
                    Promise.resolve(es.getEraStatus()).then(() => {
                        syncFromChat(false, { streaming: false, forceLatest: true, forceRerender: true });
                    }).catch(() => {});
                    return;
                }
            } catch {}
            requestAnimationFrame(() => syncFromChat(false, { streaming: false, forceLatest: true, forceRerender: true }));
        });
    }

    // 10) Mount compact SillyTavern Extensions Panel entry (with Check Update & One-Click Update)
    const stPanelContainer = document.getElementById('extensions_settings2')
        || document.getElementById('extensions_settings');
    if (stPanelContainer) {
        panelRoot = document.createElement('div');
        panelRoot.className = 'dge-st-card';
        panelRoot.innerHTML = `
            <div class="inline-drawer">
                <div class="inline-drawer-toggle inline-drawer-header">
                    <b>Gal 导演引擎</b>
                    <span class="dge-st-badge" data-dge-st-version>v${escapeHtml(manifest.version)}</span>
                    <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
                </div>
                <div class="inline-drawer-content">
                    <div class="dge-st-row">
                        <label class="checkbox_label">
                            <input type="checkbox" data-dge-st-enabled ${settings.enabled ? 'checked' : ''} />
                            <span>启用 Gal 舞台</span>
                        </label>
                    </div>
                    <div class="dge-st-row">
                        <label class="checkbox_label">
                            <input type="checkbox" data-dge-st-prompt ${settings.injectDirectorPrompt ? 'checked' : ''} />
                            <span>自动注入导演指令提示词</span>
                        </label>
                    </div>
                    <div class="dge-st-actions">
                        <button type="button" class="menu_button dge-st-btn" data-dge-st-open>打开 Gal 舞台</button>
                        <button type="button" class="menu_button dge-st-btn" data-dge-st-hotupdate>整卡热更新</button>
                        <button type="button" class="menu_button dge-st-btn" data-dge-st-check>检测扩展更新</button>
                        <button type="button" class="menu_button dge-st-btn" data-dge-st-update>一键更新扩展</button>
                    </div>
                    <div class="dge-st-status" data-dge-st-status>悬浮「Gal 舞台」按钮支持自由拖动，全部换装/图包设置在舞台右上角 ⚙ 面板内。</div>
                </div>
            </div>
        `;
        stPanelContainer.appendChild(panelRoot);
        cleanups.push(() => panelRoot?.remove());

        panelRoot.querySelector('[data-dge-st-enabled]')?.addEventListener('change', (e) => {
            settingsBridge.updateSettings({ enabled: Boolean(e.target.checked) });
        });
        panelRoot.querySelector('[data-dge-st-prompt]')?.addEventListener('change', (e) => {
            settingsBridge.updateSettings({ injectDirectorPrompt: Boolean(e.target.checked) });
        });
        panelRoot.querySelector('[data-dge-st-open]')?.addEventListener('click', () => {
            stageInst?.open?.();
        });
        panelRoot.querySelector('[data-dge-st-hotupdate]')?.addEventListener('click', () => {
            const hu = window.DouluoHotUpdateV3 || window.top?.DouluoHotUpdateV3;
            if (hu && typeof hu.openModal === 'function') {
                hu.openModal();
            } else {
                const stEl = panelRoot.querySelector('[data-dge-st-status]');
                if (stEl) stEl.textContent = '请打开「斗罗纪元·四时长卷 v3.0」并启用酒馆助手。旧卡首次使用需先导入带热更新的新版脚本。';
            }
        });
        panelRoot.querySelector('[data-dge-st-check]')?.addEventListener('click', () => {
            updater.checkUpdate();
        });
        panelRoot.querySelector('[data-dge-st-update]')?.addEventListener('click', () => {
            updater.performUpdate();
        });
    }

    requestAnimationFrame(() => syncFromChat(true));
    let checking=false, disposed=false, installed=false, checked=0;
    const autoUpdate = async () => {
        if (disposed || installed || checking || document.hidden || isCurrentlyGenerating || readHostUiGenerating() ||
            stageInst?.isOpen?.() || Date.now()-checked<300000) return;
        try {
            if (window.DouluoHotUpdateV3?.loadConfig?.().autoCheckOnBoot === false) return;
            checking=true;
            checked=Date.now();
            const info=await updater.checkUpdate();
            if (!info?.hasUpdate || disposed || stageInst?.isOpen?.() || readHostUiGenerating()) return;
            const result=await pullVerifiedUpdate(info,(getStContext() || ctx).getRequestHeaders);
            if (result.ok) {
                installed=true;
                updateInfo={...info,hasUpdate:false};
                stageInst?.setUpdateInfo?.(updateInfo);
                refreshPanelUpdateUi(result.message);
                if (!result.isUpToDate) window.toastr?.info?.('Gal 已更新，刷新一次页面生效。');
            }
        } catch { /* offline or not a Git install */ }
        finally {checking=false;}
    };
    const updateTimer=setTimeout(autoUpdate,12500);
    const periodic=setInterval(autoUpdate,60000);
    document.addEventListener('visibilitychange',autoUpdate);
    cleanups.push(()=>{disposed=true;clearTimeout(updateTimer);clearInterval(periodic);document.removeEventListener('visibilitychange',autoUpdate);});

    return {
        version: manifest.version,
        stage: stageInst,
        directorState,
        matcher,
        registry,
        updater,
        open: () => stageInst?.open?.(),
        close: () => stageInst?.close?.(),
        dispose: () => {
            while (cleanups.length) {
                const fn = cleanups.pop();
                try { fn(); } catch {}
            }
        },
    };
}

export const mountSillyTavernAdapter = mountSillyTavernExtension;
