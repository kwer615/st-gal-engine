import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXT_ROOT = path.resolve(__dirname, '..');
const SOURCE_STAGE_PATH = path.resolve(EXT_ROOT, '../../src/runtime/gal-stage.js');
// This one-time importer still starts from the legacy card. The extension now
// maintains core/stage.js directly. Generate a comparison file, never overwrite it.
const OUT_STAGE_PATH = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gal-legacy-')), 'stage.js');

function mustReplace(src, target, replacement, label) {
    const idx = src.indexOf(target);
    if (idx === -1) {
        throw new Error(`[build-stage-module] Anchor not found for: ${label}`);
    }
    return src.slice(0, idx) + replacement + src.slice(idx + target.length);
}

function main() {
    let src = fs.readFileSync(SOURCE_STAGE_PATH, 'utf8');

    // 1) Convert IIFE header to clean ES module importing stripDirectorTags
    src = mustReplace(
        src,
        "(function initDouluoGalStage(root) {\n    'use strict';",
        "import { stripDirectorTags } from './protocol.js';\n\nconst root = typeof window !== 'undefined' ? window : globalThis;\nlet _injectedAssetsBridge = null;\n\nexport function createGalStageEngine() {",
        'IIFE header'
    );

    // 2) Add wardrobe + settings icons to ICONS
    src = mustReplace(
        src,
        "        close: '<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><line x1=\"18\" y1=\"6\" x2=\"6\" y2=\"18\"/><line x1=\"6\" y1=\"6\" x2=\"18\" y2=\"18\"/></svg>',",
        "        wardrobe: '<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 5a2 2 0 1 1 2 2c0 1.2-2 1.8-2 3\"/><path d=\"M3 16.5L12 10l9 6.5a1.5 1.5 0 0 1-.9 2.7H3.9A1.5 1.5 0 0 1 3 16.5z\"/></svg>',\n        settings: '<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z\"/></svg>',\n        close: '<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><line x1=\"18\" y1=\"6\" x2=\"6\" y2=\"18\"/><line x1=\"6\" y1=\"6\" x2=\"18\" y2=\"18\"/></svg>',",
        'ICONS addition'
    );

    // 3) Route getAssets() to injected deterministic 7D assetsBridge first
    src = mustReplace(
        src,
        "    function getAssets() {\n        const hw = getHostWin();\n        return root.DouluoGalAssets || hw?.DouluoGalAssets || null;\n    }",
        "    function getAssets() {\n        if (_injectedAssetsBridge) return _injectedAssetsBridge;\n        const hw = getHostWin();\n        return root.DouluoGalAssets || hw?.DouluoGalAssets || null;\n    }",
        'getAssets override'
    );

    // 4) Protagonist sprite defaults to OFF
    src = mustReplace(
        src,
        "    function getDefaultUserSpriteConfig() {\n        return {\n            enabled: true,",
        "    function getDefaultUserSpriteConfig() {\n        return {\n            enabled: false,",
        'protagonist default off'
    );
    src = mustReplace(
        src,
        "                enabled: parsed.enabled !== false,",
        "                enabled: parsed.enabled === true,",
        'protagonist read default off'
    );

    // 5) Strip Protocol A director tags inside extractBeats so tags never leak into visible dialogue
    src = mustReplace(
        src,
        "        const rawStr = String(rawText || '');\n        if (isArchivedOpeningStub(rawStr)) {",
        "        const origRawStr = String(rawText || '');\n        if (isArchivedOpeningStub(origRawStr)) {\n            return { isOpening: false, isArchivedOpening: true, openingHtml: '', scene: null, styles: [], choices: [], beats: [] };\n        }\n        if (isLiveOpeningMarker(origRawStr)) {\n            const openingHtml = extractOpeningHtmlFromRaw(origRawStr);\n            return { isOpening: true, openingHtml, scene: null, styles: [], choices: [], beats: [] };\n        }\n        const rawStr = stripDirectorTags(origRawStr, { streaming: Boolean(parseOpts?.streaming) });\n        if (false) {",
        'strip director tags in extractBeats'
    );

    // 6) Enhance toggleBtn CSS for smooth dragging + add mirror, update-dot, wardrobe & settings CSS
    src = mustReplace(
        src,
        "#${TOGGLE_BTN_ID}:hover { transform: translateY(-1px); }\n#${TOGGLE_BTN_ID}.is-hidden { display: none !important; }",
        `#\${TOGGLE_BTN_ID} { touch-action: none; user-select: none; -webkit-user-select: none; cursor: grab; }
#\${TOGGLE_BTN_ID}:hover { transform: translateY(-1px); }
#\${TOGGLE_BTN_ID}.is-dragging { cursor: grabbing !important; transition: none !important; transform: scale(1.03); opacity: 0.94; }
#\${TOGGLE_BTN_ID}.is-hidden { display: none !important; }
#\${ROOT_ID} .dl-gal-actor.is-mirrored img { transform: scaleX(-1); }
#\${ROOT_ID} .dl-gal-icon-btn { position: relative; }
#\${ROOT_ID} .dl-gal-icon-btn.has-update::after {
  content: '';
  position: absolute;
  top: 5px;
  right: 5px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #ef4444;
  box-shadow: 0 0 0 2px rgba(15, 21, 34, 0.85);
}
#\${ROOT_ID} .dl-gal-w-card,
#\${ROOT_ID} .dl-gal-s-section {
  border-radius: 12px;
  border: 1px solid var(--gal-glass-border);
  background: rgba(255, 255, 255, 0.05);
  padding: 11px 12px;
  margin-bottom: 10px;
}
#\${ROOT_ID}[data-theme="light"] .dl-gal-w-card,
#\${ROOT_ID}[data-theme="light"] .dl-gal-s-section {
  background: rgba(15, 23, 42, 0.04);
}
#\${ROOT_ID} .dl-gal-w-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
  font-size: 13px;
  font-weight: 600;
}
#\${ROOT_ID} .dl-gal-w-label {
  font-size: 11.5px;
  opacity: 0.72;
  margin: 6px 0 4px;
}
#\${ROOT_ID} .dl-gal-w-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
#\${ROOT_ID} .dl-gal-w-tag {
  padding: 4px 9px;
  border-radius: 999px;
  border: 1px solid var(--gal-glass-border);
  background: rgba(255, 255, 255, 0.06);
  color: inherit;
  font-size: 11.5px;
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease;
}
#\${ROOT_ID} .dl-gal-w-tag:hover { background: rgba(143, 184, 255, 0.20); }
#\${ROOT_ID} .dl-gal-w-tag.is-active {
  background: rgba(143, 184, 255, 0.28);
  border-color: rgba(143, 184, 255, 0.75);
  font-weight: 600;
}
#\${ROOT_ID} .dl-gal-s-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 0;
  font-size: 12.5px;
}
#\${ROOT_ID} .dl-gal-s-title {
  font-size: 12.5px;
  font-weight: 600;
  margin-bottom: 6px;
}
#\${ROOT_ID} .dl-gal-s-meta {
  font-size: 11.5px;
  opacity: 0.76;
  line-height: 1.5;
}
#\${ROOT_ID} .dl-gal-s-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}
#\${ROOT_ID} .dl-gal-s-btn {
  padding: 6px 11px;
  border-radius: 8px;
  border: 1px solid var(--gal-glass-border);
  background: rgba(255, 255, 255, 0.08);
  color: inherit;
  font-size: 12px;
  cursor: pointer;
}
#\${ROOT_ID} .dl-gal-s-btn:hover { background: rgba(143, 184, 255, 0.22); }
#\${ROOT_ID} .dl-gal-s-btn.is-primary {
  background: rgba(59, 130, 246, 0.34);
  border-color: rgba(147, 197, 253, 0.72);
  font-weight: 600;
}
#\${ROOT_ID} .dl-gal-s-input {
  width: 100%;
  box-sizing: border-box;
  margin-top: 6px;
  padding: 7px 10px;
  border-radius: 8px;
  border: 1px solid var(--gal-glass-border);
  background: rgba(0, 0, 0, 0.22);
  color: inherit;
  font-size: 12px;
}
#\${ROOT_ID}[data-theme="light"] .dl-gal-s-input {
  background: rgba(255, 255, 255, 0.72);
}`,
        'toggleBtn drag and drawer CSS'
    );

    // 7) Remove the 3 optional triggerSlash fallbacks (zero Tavern Helper dependency)
    src = mustReplace(
        src,
        `        // 2) 无 DOM 按钮时的酒馆命令兜底（支持 / 斜杠命令直发或普通消息 /send + /trigger）
        try {
            const slashFn = hWin?.triggerSlash || root?.triggerSlash;
            if (typeof slashFn === 'function') {
                if (clean.startsWith('/')) {
                    slashFn(clean);
                } else if (clean) {
                    slashFn(\`/send \${clean} | /trigger\`);
                } else {
                    slashFn('/trigger');
                }
                return true;
            }
        } catch {}`,
        `        // 2) 原生 SillyTavern.getContext().generate 兜底（零酒馆助手依赖）
        try {
            const ctx = (hWin?.SillyTavern || root?.SillyTavern)?.getContext?.();
            if (!clean && typeof ctx?.generate === 'function') {
                ctx.generate('normal');
                return true;
            }
        } catch {}`,
        'remove sendUserMessage triggerSlash'
    );

    src = mustReplace(
        src,
        `            try {
                const hw = getHostWin() || root;
                if (typeof hw?.triggerSlash === 'function') hw.triggerSlash('/abort');
            } catch {}`,
        `            try {
                const ctx = (getHostWin()?.SillyTavern || root?.SillyTavern)?.getContext?.();
                if (typeof ctx?.stopGeneration === 'function') ctx.stopGeneration();
            } catch {}`,
        'remove stopSillyTavernGeneration triggerSlash'
    );

    src = mustReplace(
        src,
        `            if (!dispatched) {
                try {
                    const hw = getHostWin() || root;
                    if (typeof hw?.triggerSlash === 'function') {
                        hw.triggerSlash('/swipe');
                        dispatched = true;
                    } else if (typeof root?.triggerSlash === 'function') {
                        root.triggerSlash('/swipe');
                        dispatched = true;
                    }
                } catch {}
            }`,
        `            // 已通过原生按钮与 SillyTavern.getContext().regenerate() 处理，无需外部扩展`,
        'remove reroll triggerSlash'
    );

    // 8) Wire options.assetsBridge inside mount() + clean any stale DOM/style before mounting
    src = mustReplace(
        src,
        "    function mount(api, options = {}) {\n        const hostWin = getHostWin();\n        const hostDoc = getHostDoc();\n        const hostStorage = getHostStorage();\n        if (!hostDoc || !hostDoc.body) return null;\n\n        let styleEl = getHostDoc()?.getElementById?.(STYLE_ID);\n        if (!styleEl) {\n            styleEl = getHostDoc().createElement('style');\n            styleEl.id = STYLE_ID;\n            styleEl.textContent = buildStyles();\n            (getHostDoc().head || getHostDoc().documentElement).appendChild(styleEl);\n        }\n\n        let stageEl = getHostDoc()?.getElementById?.(ROOT_ID);",
        "    function mount(api, options = {}) {\n        if (options?.assetsBridge) {\n            _injectedAssetsBridge = options.assetsBridge;\n        }\n        const hostWin = getHostWin();\n        const hostDoc = getHostDoc();\n        const hostStorage = getHostStorage();\n        if (!hostDoc || !hostDoc.body) return null;\n\n        let styleEl = getHostDoc()?.getElementById?.(STYLE_ID);\n        if (!styleEl) {\n            styleEl = getHostDoc().createElement('style');\n            styleEl.id = STYLE_ID;\n            (getHostDoc().head || getHostDoc().documentElement).appendChild(styleEl);\n        }\n        styleEl.textContent = buildStyles();\n\n        const staleStage = getHostDoc()?.getElementById?.(ROOT_ID);\n        if (staleStage) staleStage.remove();\n        const staleToggle = getHostDoc()?.getElementById?.(TOGGLE_BTN_ID);\n        if (staleToggle) staleToggle.remove();\n\n        let stageEl = null;",
        'mount assetsBridge injection'
    );

    src = mustReplace(
        src,
        `                  <button type="button" class="dl-gal-icon-btn" data-gal-user-sprite title="主角立绘设置" aria-label="主角立绘设置">\${ICONS.userSprite}</button>
                  <span class="dl-gal-tools-sep" aria-hidden="true"></span>`,
        `                  <button type="button" class="dl-gal-icon-btn" data-gal-wardrobe title="角色衣橱 / 换装" aria-label="角色衣橱">\${ICONS.wardrobe}</button>
                  <button type="button" class="dl-gal-icon-btn" data-gal-user-sprite title="主角立绘设置" aria-label="主角立绘设置">\${ICONS.userSprite}</button>
                  <span class="dl-gal-tools-sep" aria-hidden="true"></span>
                  <button type="button" class="dl-gal-icon-btn" data-gal-settings title="插件设置与更新" aria-label="设置与更新">\${ICONS.settings}</button>`,
        'topbar wardrobe and settings buttons'
    );

    // 9) Grab new topbar buttons & update state
    src = mustReplace(
        src,
        "        const openingBtn = stageEl.querySelector('[data-gal-opening]');",
        "        const openingBtn = stageEl.querySelector('[data-gal-opening]');\n        const wardrobeBtn = stageEl.querySelector('[data-gal-wardrobe]');\n        const settingsBtn = stageEl.querySelector('[data-gal-settings]');\n        let latestUpdateInfo = null;",
        'grab wardrobe and settings buttons'
    );

    // 10) Update updateBackground to honor directorState background + allowEraDefault so stage is never empty black
    src = mustReplace(
        src,
        `            const bg = assets.resolveBackground({
                era: eff.era,
                location: eff.location,
                timeOfDay: eff.time,
                weather: eff.weather,
            });
            if (bg && bg.url) {
                applyBgUrl(bg.url, bg.fallbacks || []);
            }`,
        `            const dState = options?.directorState;
            const dBg = dState?.background?.match;
            if (dBg && dBg.matched && dBg.urls?.length) {
                const dParts = [dState.background.location, dState.background.time].filter(Boolean);
                if (dParts.length) sceneTextEl.textContent = dParts.join(' · ');
                applyBgUrl(dBg.urls[0], dBg.urls.slice(1));
                return;
            }
            const bg = assets.resolveBackground({
                era: eff.era,
                location: eff.location,
                timeOfDay: eff.time,
                weather: eff.weather,
                allowEraDefault: !bgA.style.backgroundImage && !bgB.style.backgroundImage,
            });
            if (bg && bg.url) {
                applyBgUrl(bg.url, bg.fallbacks || []);
            }`,
        'updateBackground director override and non-empty fallback'
    );

    // 11) Support autoMirror class on actor nodes
    src = mustReplace(
        src,
        `                const shouldDim = focusActor && !item.isFocused;
                rec.el.classList.toggle('is-active', Boolean(item.isFocused));
                rec.el.classList.toggle('is-dimmed', Boolean(shouldDim));`,
        `                const shouldDim = focusActor && !item.isFocused;
                rec.el.classList.toggle('is-active', Boolean(item.isFocused));
                rec.el.classList.toggle('is-dimmed', Boolean(shouldDim));
                rec.el.classList.toggle('is-mirrored', Boolean(item.sprite?.autoMirror));`,
        'actor autoMirror class'
    );

    // 12) Never leave dialogue box empty when !beats.length
    src = mustReplace(
        src,
        `            if (!beats.length) {
                dialogHeadEl.classList.add('is-empty');
                speakerEl.textContent = '';`,
        `            if (!beats.length) {
                dialogHeadEl.classList.add('is-empty');
                speakerEl.textContent = '';
                textEl.innerHTML = '<span style="opacity:0.76">暂无可显示的对话内容。你可以在下方直接输入开始演绎，或点击右上角「开局设置 / 场景 / 衣橱」。</span>';`,
        'non-empty fallback dialogue text'
    );

    // 13) Add renderWardrobeDrawer and renderSettingsDrawer right before toggleDrawer
    src = mustReplace(
        src,
        `        function toggleDrawer(kind) {
            if (activeDrawer === kind) {
                activeDrawer = '';
                drawerEl.classList.remove('is-open');
                return;
            }
            activeDrawer = kind;
            drawerEl.classList.add('is-open');
            if (kind === 'log') renderLogDrawer();
            else if (kind === 'bg') renderBgDrawer('');
            else if (kind === 'user-sprite') renderUserSpriteDrawer();
        }`,
        `        function renderWardrobeDrawer(filterText = '') {
            const dState = options?.directorState;
            const dMatcher = options?.matcher;
            const state = getState(api);
            const era = dState?.era || state?.era || 'D1';
            drawerTitleEl.textContent = '角色衣橱与换装';

            const activeNames = [...actorNodes.keys()];
            if (dState) {
                for (const s of ['left', 'center', 'right']) {
                    const n = dState.slots?.[s]?.name;
                    if (n && !activeNames.includes(n)) activeNames.push(n);
                }
            }

            const q = String(filterText || '').trim().toLowerCase();
            let listNames = activeNames.slice();
            if (q && dMatcher) {
                const allChars = getAssets()?.listSpriteCharacters?.(era) || [];
                for (const c of allChars) {
                    if (c.name.toLowerCase().includes(q) && !listNames.includes(c.name)) {
                        listNames.push(c.name);
                    }
                    if (listNames.length >= 12) break;
                }
            }

            const cardsHtml = listNames.map((name) => {
                const rec = dMatcher?.listCharacterEntries?.(name, era);
                if (!rec) return '';
                const ward = dState?.wardrobe?.get(rec.name) || {};
                const outfits = (rec.availableOutfits || []).map((o) =>
                    \`<button type="button" class="dl-gal-w-tag\${ward.outfit === o ? ' is-active' : ''}" data-w-char="\${escapeHtml(rec.name)}" data-w-outfit="\${escapeHtml(o)}">\${escapeHtml(o)}</button>\`
                ).join('');
                const stages = (rec.availableStages || []).map((st) =>
                    \`<button type="button" class="dl-gal-w-tag\${ward.stage === st ? ' is-active' : ''}" data-w-char="\${escapeHtml(rec.name)}" data-w-stage="\${escapeHtml(st)}">\${escapeHtml(st)}</button>\`
                ).join('');
                const entries = (rec.entries || []).slice(0, 18).map((en) =>
                    \`<button type="button" class="dl-gal-w-tag\${ward.exactFile === en.file ? ' is-active' : ''}" data-w-char="\${escapeHtml(rec.name)}" data-w-file="\${escapeHtml(en.file)}" title="\${escapeHtml(en.desc)}">\${escapeHtml(en.period || en.outfits?.[0] || en.file)} · \${escapeHtml(en.moods?.[0] || '')}</button>\`
                ).join('');
                return \`
                  <div class="dl-gal-w-card">
                    <div class="dl-gal-w-head">
                      <span>\${escapeHtml(rec.name)}（\${rec.entries.length}张）</span>
                      \${ward.lockedByUser ? \`<button type="button" class="dl-gal-w-tag" data-w-clear="\${escapeHtml(rec.name)}">恢复自动</button>\` : ''}
                    </div>
                    <div class="dl-gal-w-label">服装分类</div>
                    <div class="dl-gal-w-tags">\${outfits}</div>
                    <div class="dl-gal-w-label">成长阶段</div>
                    <div class="dl-gal-w-tags">\${stages}</div>
                    <div class="dl-gal-w-label">精细立绘差分</div>
                    <div class="dl-gal-w-tags">\${entries}</div>
                  </div>
                \`;
            }).filter(Boolean).join('');

            drawerBodyEl.innerHTML = \`
              <input type="text" class="dl-gal-bg-search" data-gal-wardrobe-search placeholder="搜索角色名换装（如：小舞、唐三、比比东、霍雨浩）…" value="\${escapeHtml(filterText)}" />
              \${cardsHtml || '<div class="dl-gal-opening-empty">当前场上暂无角色，可在上方搜索任意角色预先锁定服装。</div>'}
            \`;
            const inp = drawerBodyEl.querySelector('[data-gal-wardrobe-search]');
            if (inp) inp.addEventListener('input', (e) => renderWardrobeDrawer(e.target.value));
        }

        function renderSettingsDrawer(statusMessage = '') {
            const bridge = options?.settingsBridge || {};
            const curSettings = bridge.getSettings ? bridge.getSettings() : {};
            const version = bridge.version || '1.2.0';
            const packs = options?.registry?.listPacks?.() || [];
            const activePackId = options?.registry?.activePackId || '';

            drawerTitleEl.textContent = \`设置与更新 (v\${version})\`;

            const updateLine = latestUpdateInfo?.hasUpdate
                ? \`<div class="dl-gal-s-meta" style="color:#f87171;font-weight:600">发现新版本 v\${escapeHtml(latestUpdateInfo.remoteVersion)}（当前 v\${escapeHtml(version)}）</div>\`
                : latestUpdateInfo?.ok
                    ? \`<div class="dl-gal-s-meta">已是最新版本（远端 v\${escapeHtml(latestUpdateInfo.remoteVersion)}）</div>\`
                    : \`<div class="dl-gal-s-meta">当前版本 v\${escapeHtml(version)}\${latestUpdateInfo?.error ? \` · \${escapeHtml(latestUpdateInfo.error)}\` : ''}</div>\`;

            const packsHtml = packs.map((p) => \`
              <div class="dl-gal-s-row">
                <span>\${escapeHtml(p.name)}（\${p.spriteCount}立绘 / \${p.bgCount}背景）</span>
                <div style="display:flex;gap:4px">
                  <button type="button" class="dl-gal-w-tag\${p.id === activePackId ? ' is-active' : ''}" data-s-use-pack="\${escapeHtml(p.id)}">\${p.id === activePackId ? '使用中' : '切换'}</button>
                  \${!p.builtin ? \`<button type="button" class="dl-gal-w-tag" data-s-del-pack="\${escapeHtml(p.id)}">移除</button>\` : ''}
                </div>
              </div>
            \`).join('');

            drawerBodyEl.innerHTML = \`
              <div class="dl-gal-s-section">
                <div class="dl-gal-s-title">版本与 GitHub 一键更新</div>
                \${updateLine}
                \${statusMessage ? \`<div class="dl-gal-s-meta" style="margin-top:4px">\${escapeHtml(statusMessage)}</div>\` : ''}
                <div class="dl-gal-s-actions">
                  <button type="button" class="dl-gal-s-btn" data-s-check-update>检测更新</button>
                  <button type="button" class="dl-gal-s-btn\${latestUpdateInfo?.hasUpdate ? ' is-primary' : ''}" data-s-do-update>一键更新</button>
                </div>
              </div>

              <div class="dl-gal-s-section">
                <div class="dl-gal-s-title">基础控制</div>
                <label class="dl-gal-s-row">
                  <span>显示主角立绘（默认关闭）</span>
                  <input type="checkbox" data-s-toggle-protag \${userSpriteCfg.enabled ? 'checked' : ''} />
                </label>
                <label class="dl-gal-s-row">
                  <span>自动注入导演指令提示词</span>
                  <input type="checkbox" data-s-toggle-prompt \${curSettings.injectDirectorPrompt !== false ? 'checked' : ''} />
                </label>
                <label class="dl-gal-s-row">
                  <span>聊天区隐藏方括号导演标签</span>
                  <input type="checkbox" data-s-toggle-hidetags \${curSettings.hideDirectorTagsInChat !== false ? 'checked' : ''} />
                </label>
                <div class="dl-gal-s-actions">
                  <button type="button" class="dl-gal-s-btn" data-s-reset-btn-pos>重置悬浮按钮位置</button>
                </div>
              </div>

              <div class="dl-gal-s-section">
                <div class="dl-gal-s-title">图包管理（支持任意角色卡）</div>
                \${packsHtml}
                <input type="text" class="dl-gal-s-input" data-s-pack-url placeholder="粘贴外部图包 catalog.json 地址（支持 GitHub Raw）" />
                <div class="dl-gal-s-actions">
                  <button type="button" class="dl-gal-s-btn" data-s-add-pack>加载外部图包</button>
                </div>
                <input type="text" class="dl-gal-s-input" data-s-cdn-url value="\${escapeHtml(curSettings.customBaseUrl || '')}" placeholder="自定义图床 CDN 前缀（留空使用默认）" />
                <div class="dl-gal-s-actions">
                  <button type="button" class="dl-gal-s-btn" data-s-save-cdn>保存图床前缀</button>
                </div>
              </div>
            \`;
        }

        function toggleDrawer(kind) {
            if (activeDrawer === kind) {
                activeDrawer = '';
                drawerEl.classList.remove('is-open');
                return;
            }
            activeDrawer = kind;
            drawerEl.classList.add('is-open');
            if (kind === 'log') renderLogDrawer();
            else if (kind === 'bg') renderBgDrawer('');
            else if (kind === 'user-sprite') renderUserSpriteDrawer();
            else if (kind === 'wardrobe') renderWardrobeDrawer('');
            else if (kind === 'settings') renderSettingsDrawer('');
        }`,
        'wardrobe and settings drawers'
    );

    // 14) Make toggleBtn freely draggable (with localStorage persistence + click threshold) and bind wardrobe/settings events
    src = mustReplace(
        src,
        "        // 事件绑定\n        toggleBtn.addEventListener('click', toggle);",
        `        // 事件绑定：悬浮「Gal 舞台」按钮支持自由拖动 + 位置记忆（6px 阈值防误触）
        const LAUNCHER_POS_KEY = 'dge_launcher_pos_v1';
        const clampLauncherPos = (left, top) => {
            const hw = getHostWin() || root;
            const vw = Number(hw?.innerWidth || 1280);
            const vh = Number(hw?.innerHeight || 720);
            const rect = toggleBtn.getBoundingClientRect();
            const bw = rect.width || 104;
            const bh = rect.height || 36;
            return {
                left: Math.max(8, Math.min(vw - bw - 8, Math.round(left))),
                top: Math.max(8, Math.min(vh - bh - 8, Math.round(top))),
            };
        };
        const applySavedLauncherPos = () => {
            try {
                const raw = getHostStorage()?.getItem?.(LAUNCHER_POS_KEY);
                if (!raw) return;
                const pos = JSON.parse(raw);
                if (Number.isFinite(pos?.left) && Number.isFinite(pos?.top)) {
                    const clamped = clampLauncherPos(pos.left, pos.top);
                    toggleBtn.style.left = clamped.left + 'px';
                    toggleBtn.style.top = clamped.top + 'px';
                    toggleBtn.style.right = 'auto';
                    toggleBtn.style.bottom = 'auto';
                }
            } catch {}
        };
        const resetLauncherPos = () => {
            try { getHostStorage()?.removeItem?.(LAUNCHER_POS_KEY); } catch {}
            toggleBtn.style.left = '';
            toggleBtn.style.top = '';
            toggleBtn.style.right = '';
            toggleBtn.style.bottom = '';
        };
        requestAnimationFrame(applySavedLauncherPos);

        let dragState = null;
        let suppressNextToggleClick = false;
        const onTogglePointerDown = (e) => {
            if (e.button !== undefined && e.button !== 0) return;
            const rect = toggleBtn.getBoundingClientRect();
            dragState = {
                pointerId: e.pointerId,
                startX: e.clientX,
                startY: e.clientY,
                origLeft: rect.left,
                origTop: rect.top,
                moved: false,
            };
            try { toggleBtn.setPointerCapture?.(e.pointerId); } catch {}
        };
        const onTogglePointerMove = (e) => {
            if (!dragState || (dragState.pointerId !== undefined && e.pointerId !== dragState.pointerId)) return;
            const dx = e.clientX - dragState.startX;
            const dy = e.clientY - dragState.startY;
            if (!dragState.moved && Math.hypot(dx, dy) >= 6) {
                dragState.moved = true;
                toggleBtn.classList.add('is-dragging');
            }
            if (!dragState.moved) return;
            const clamped = clampLauncherPos(dragState.origLeft + dx, dragState.origTop + dy);
            toggleBtn.style.left = clamped.left + 'px';
            toggleBtn.style.top = clamped.top + 'px';
            toggleBtn.style.right = 'auto';
            toggleBtn.style.bottom = 'auto';
        };
        const onTogglePointerUp = (e) => {
            if (!dragState) return;
            const wasMoved = dragState.moved;
            try { toggleBtn.releasePointerCapture?.(dragState.pointerId); } catch {}
            toggleBtn.classList.remove('is-dragging');
            if (wasMoved) {
                suppressNextToggleClick = true;
                const rect = toggleBtn.getBoundingClientRect();
                try {
                    getHostStorage()?.setItem?.(LAUNCHER_POS_KEY, JSON.stringify({
                        left: Math.round(rect.left),
                        top: Math.round(rect.top),
                    }));
                } catch {}
                setTimeout(() => { suppressNextToggleClick = false; }, 120);
            }
            dragState = null;
        };
        toggleBtn.addEventListener('pointerdown', onTogglePointerDown);
        toggleBtn.addEventListener('pointermove', onTogglePointerMove);
        toggleBtn.addEventListener('pointerup', onTogglePointerUp);
        toggleBtn.addEventListener('pointercancel', onTogglePointerUp);
        toggleBtn.addEventListener('click', () => {
            if (suppressNextToggleClick) return;
            toggle();
        });
        if (wardrobeBtn) wardrobeBtn.addEventListener('click', () => toggleDrawer('wardrobe'));
        if (settingsBtn) settingsBtn.addEventListener('click', () => toggleDrawer('settings'));`,
        'draggable toggleBtn and wardrobe/settings click wiring'
    );

    // 15) Wire drawerBodyEl click & change handlers for wardrobe + settings drawers
    src = mustReplace(
        src,
        `            const bgItem = e.target.closest?.('[data-bg-url]');
            if (bgItem) {
                manualBgSlug = bgItem.dataset.bgSlug || 'manual';
                applyBgUrl(bgItem.dataset.bgUrl);
                if (bgItem.dataset.bgLabel) sceneTextEl.textContent = bgItem.dataset.bgLabel;
            }
        });`,
        `            const bgItem = e.target.closest?.('[data-bg-url]');
            if (bgItem) {
                manualBgSlug = bgItem.dataset.bgSlug || 'manual';
                applyBgUrl(bgItem.dataset.bgUrl);
                if (bgItem.dataset.bgLabel) sceneTextEl.textContent = bgItem.dataset.bgLabel;
                return;
            }
            // Wardrobe clicks
            const wOutfit = e.target.closest?.('[data-w-outfit]');
            if (wOutfit && options?.directorState) {
                options.directorState.setManualWardrobe(wOutfit.dataset.wChar, { outfit: wOutfit.dataset.wOutfit, exactFile: '', lockedByUser: true });
                clearActors(true);
                if (beats.length > 0) { buildTurnCast(getState(api)); renderBeat(beatIndex, true); }
                renderWardrobeDrawer(drawerBodyEl.querySelector('[data-gal-wardrobe-search]')?.value || '');
                return;
            }
            const wStage = e.target.closest?.('[data-w-stage]');
            if (wStage && options?.directorState) {
                options.directorState.setManualWardrobe(wStage.dataset.wChar, { stage: wStage.dataset.wStage, exactFile: '', lockedByUser: true });
                clearActors(true);
                if (beats.length > 0) { buildTurnCast(getState(api)); renderBeat(beatIndex, true); }
                renderWardrobeDrawer(drawerBodyEl.querySelector('[data-gal-wardrobe-search]')?.value || '');
                return;
            }
            const wFile = e.target.closest?.('[data-w-file]');
            if (wFile && options?.directorState) {
                options.directorState.setManualWardrobe(wFile.dataset.wChar, { exactFile: wFile.dataset.wFile, lockedByUser: true });
                clearActors(true);
                if (beats.length > 0) { buildTurnCast(getState(api)); renderBeat(beatIndex, true); }
                renderWardrobeDrawer(drawerBodyEl.querySelector('[data-gal-wardrobe-search]')?.value || '');
                return;
            }
            const wClear = e.target.closest?.('[data-w-clear]');
            if (wClear && options?.directorState) {
                options.directorState.clearManualWardrobe(wClear.dataset.wClear);
                clearActors(true);
                if (beats.length > 0) { buildTurnCast(getState(api)); renderBeat(beatIndex, true); }
                renderWardrobeDrawer(drawerBodyEl.querySelector('[data-gal-wardrobe-search]')?.value || '');
                return;
            }
            // Settings & updater clicks
            if (e.target.closest?.('[data-s-check-update]') && options?.updater?.checkUpdate) {
                renderSettingsDrawer('正在连接 GitHub 检测更新…');
                Promise.resolve(options.updater.checkUpdate()).then((info) => {
                    latestUpdateInfo = info;
                    if (settingsBtn) settingsBtn.classList.toggle('has-update', Boolean(info?.hasUpdate));
                    renderSettingsDrawer(info?.ok ? (info.hasUpdate ? \`检测到新版本 v\${info.remoteVersion}\` : '当前已是最新版本') : (info?.error || '检测失败'));
                });
                return;
            }
            if (e.target.closest?.('[data-s-do-update]') && options?.updater?.performUpdate) {
                renderSettingsDrawer('正在通过酒馆拉取最新更新…');
                Promise.resolve(options.updater.performUpdate()).then((res) => {
                    renderSettingsDrawer(res?.message || (res?.ok ? '更新完成，即将刷新页面…' : '更新失败'));
                });
                return;
            }
            if (e.target.closest?.('[data-s-reset-btn-pos]')) {
                resetLauncherPos();
                renderSettingsDrawer('悬浮按钮已恢复默认位置');
                return;
            }
            const usePackBtn = e.target.closest?.('[data-s-use-pack]');
            if (usePackBtn && options?.settingsBridge?.usePack) {
                options.settingsBridge.usePack(usePackBtn.dataset.sUsePack);
                clearActors(true);
                lastBgKey = '';
                refresh(false);
                renderSettingsDrawer('已切换激活图包');
                return;
            }
            const delPackBtn = e.target.closest?.('[data-s-del-pack]');
            if (delPackBtn && options?.settingsBridge?.removePack) {
                options.settingsBridge.removePack(delPackBtn.dataset.sDelPack);
                renderSettingsDrawer('已移除外部图包');
                return;
            }
            if (e.target.closest?.('[data-s-add-pack]') && options?.settingsBridge?.addPackUrl) {
                const url = String(drawerBodyEl.querySelector('[data-s-pack-url]')?.value || '').trim();
                if (!url) { renderSettingsDrawer('请先输入有效的图包 JSON 地址'); return; }
                renderSettingsDrawer('正在加载外部图包…');
                Promise.resolve(options.settingsBridge.addPackUrl(url)).then((res) => {
                    renderSettingsDrawer(res?.ok ? \`已加载图包：\${res.name || url}\` : (res?.error || '加载失败'));
                });
                return;
            }
            if (e.target.closest?.('[data-s-save-cdn]') && options?.settingsBridge?.updateSettings) {
                const cdn = String(drawerBodyEl.querySelector('[data-s-cdn-url]')?.value || '').trim();
                options.settingsBridge.updateSettings({ customBaseUrl: cdn });
                lastBgKey = '';
                clearActors(true);
                refresh(false);
                renderSettingsDrawer('图床前缀已保存');
                return;
            }
        });
        drawerBodyEl.addEventListener('change', (e) => {
            if (e.target.matches?.('[data-s-toggle-protag]')) {
                const on = Boolean(e.target.checked);
                userSpriteCfg = writeUserSpriteConfig({ ...userSpriteCfg, enabled: on });
                options?.settingsBridge?.updateSettings?.({ showProtagonistSprite: on });
                clearActors(true);
                if (beats.length > 0) { buildTurnCast(getState(api)); renderBeat(beatIndex, true); }
                return;
            }
            if (e.target.matches?.('[data-s-toggle-prompt]')) {
                options?.settingsBridge?.updateSettings?.({ injectDirectorPrompt: Boolean(e.target.checked) });
                return;
            }
            if (e.target.matches?.('[data-s-toggle-hidetags]')) {
                options?.settingsBridge?.updateSettings?.({ hideDirectorTagsInChat: Boolean(e.target.checked) });
                return;
            }
        });`,
        'drawerBodyEl wardrobe and settings handlers'
    );

    // 16) Re-clamp launcher position on resize + expose setUpdateInfo on instanceApi
    src = mustReplace(
        src,
        "            getTheme: () => currentTheme,",
        `            setUpdateInfo: (info) => {
                latestUpdateInfo = info || null;
                if (settingsBtn) settingsBtn.classList.toggle('has-update', Boolean(info?.hasUpdate));
                if (activeDrawer === 'settings') renderSettingsDrawer('');
            },
            resetLauncherPos,
            getTheme: () => currentTheme,`,
        'instanceApi setUpdateInfo'
    );

    // 17) Convert IIFE footer to ES module export
    src = mustReplace(
        src,
        `    root.DouluoGalStage = stageApi;
    try { if (root.parent && root.parent !== root) root.parent.DouluoGalStage = stageApi; } catch {}
    try { if (root.top && root.top !== root) root.top.DouluoGalStage = stageApi; } catch {}
})(typeof window !== 'undefined' ? window : globalThis);`,
        `    return stageApi;
}

export const DouluoGalStage = createGalStageEngine();
export function mountGalStage(api, options = {}) {
    return DouluoGalStage.mount(api, options);
}`,
        'IIFE footer export'
    );

    src = mustReplace(src,
        '        function open() {\n            isOpen = true;',
        '        function open() {\n            return options.withSceneRead ? options.withSceneRead(openStage) : openStage();\n        }\n\n        function openStage() {\n            if (!isOpen) options?.beforeOpen?.();\n            isOpen = true;',
        'Scope card reads to a single stage open'
    );
    src = mustReplace(src,
        '            syncBodyActiveClass(true);\n            syncMobileLandscape(true);',
        '            syncBodyActiveClass(true);',
        'Avoid repeated viewport measurement'
    );
    src = mustReplace(src,
        '            if (!isOpen) options?.beforeOpen?.();\n            isOpen = true;',
        '            if (!isOpen) options?.beforeOpen?.();\n            syncMobileLandscape(true);\n            isOpen = true;',
        'Measure viewport before opening'
    );

    fs.writeFileSync(OUT_STAGE_PATH, src, 'utf8');
    console.log(`[build-stage-module] Generated ${OUT_STAGE_PATH} (${src.length} chars)`);
}

main();
