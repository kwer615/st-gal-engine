/**
 * 斗罗纪元 v3.0 — Galgame 全屏视觉舞台（清透毛玻璃 · 图标工具栏 · 样式美化适配 · 内置开局前端）
 * 独立于 v2.8.1，在 v2.8.1 运行时之上增强：
 * 1. 右上角精简纯图标毛玻璃工具栏（消除文字堆砌与重复按钮）
 * 2. 清透毛玻璃对话框（克制通透、亮/暗双主题自动同步 2.8.1 HUD 与字号）
 * 3. 完整适配 2.8.1 样式美化（<style> 注入、安全行内 HTML/SVG、data-tip 浮窗、内心独白、平行世界、选项胶囊）
 * 4. 精准地点/人物立绘匹配、按半身/七分身/全身景别锚定站位、持久 DOM 复用与无卡顿渲染
 * 5. 将开局前端无缝嵌入 Gal 舞台内部，提交后自动衔接到首章剧情
 */
import { stripDirectorTags, stripNonProseBlocks, isCodeOrCssNoise, parseDirectorTag } from './protocol.js';
import { bindSearch, wardrobeNames, spriteEditorHtml, bindSpriteEditor } from './drawers.js';
import { normalizeTime } from './matcher.js';
import { stageViewport } from './viewport.js';

const root = typeof window !== 'undefined' ? window : globalThis;
let _injectedAssetsBridge = null;

export function createGalStageEngine() {

    const STYLE_ID = 'douluo-gal-stage-styles-v3';
    const ROOT_ID = 'douluo-gal-stage-root';
    const TOGGLE_BTN_ID = 'douluo-gal-mode-toggle';
    const MODE_STORAGE_KEY = 'douluo_gal_mode_v3';
    const PROGRESS_STORAGE_KEY = 'dge_reading_progress_v1';
    const THEME_STORAGE_KEY = 'douluo_hud_theme_v28';
    const FONT_SCALE_KEY = 'douluo_hud_font_scale_v1';
    const USER_SPRITE_STORAGE_KEY = 'douluo_gal_user_sprite_v3';
    const USER_SPRITE_DB_NAME = 'douluo_gal_user_sprites_v3';
    const USER_SPRITE_DB_STORE = 'images';

    function resolveHostWindow() {
        const candidates = [];
        try { if (root?.parent && root.parent !== root) candidates.push(root.parent); } catch {}
        try { if (root?.top && root.top !== root && !candidates.includes(root.top)) candidates.push(root.top); } catch {}
        candidates.push(root);
        for (const w of candidates) {
            try {
                const d = w?.document;
                if (!d) continue;
                if (d.getElementById('chat') || d.getElementById('send_textarea') || w.SillyTavern) return w;
            } catch {}
        }
        for (const w of candidates) {
            try { if (w?.document?.body) return w; } catch {}
        }
        return root;
    }

    function getHostWin() {
        return resolveHostWindow();
    }

    function getHostDoc() {
        const hw = getHostWin();
        return hw?.document || (typeof document !== 'undefined' ? document : null);
    }

    function getHostStorage() {
        const hw = getHostWin();
        try { if (hw?.localStorage) return hw.localStorage; } catch {}
        try { if (typeof localStorage !== 'undefined') return localStorage; } catch {}
        return null;
    }

    const ICONS = {
        stage: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="4" width="19" height="14" rx="2.5"/><path d="M8 21h8M12 18v3"/><path d="M9.5 9.5l5 2.5-5 2.5v-5z" fill="currentColor" stroke="none"/></svg>',
        prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>',
        skip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 6 13 12 5 18 5 6"/><line x1="17" y1="6" x2="17" y2="18"/></svg>',
        play: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="7 5 19 12 7 19 7 5"/></svg>',
        pause: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
        log: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="20" y2="6"/><line x1="8" y1="12" x2="20" y2="12"/><line x1="8" y1="18" x2="20" y2="18"/><circle cx="4" cy="6" r="1" fill="currentColor"/><circle cx="4" cy="12" r="1" fill="currentColor"/><circle cx="4" cy="18" r="1" fill="currentColor"/></svg>',
        bg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-6 6-2.5-2.5L3 19"/></svg>',
        opening: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polygon points="15.8 8.2 13.4 13.4 8.2 15.8 10.6 10.6 15.8 8.2"/></svg>',
        sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/></svg>',
        moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a6.8 6.8 0 0 0 11 11z"/></svg>',
        eyeOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"/><path d="M10.6 10.6a2.5 2.5 0 0 0 2.8 2.8"/><path d="M9.9 5.1A10.7 10.7 0 0 1 12 5c5.2 0 9.1 3.7 10 7-.4 1.4-1.3 2.8-2.6 4"/><path d="M6.6 6.6C4.4 8 2.8 10 2 12c.9 3.3 4.8 7 10 7 1.4 0 2.8-.3 4-.8"/></svg>',
        eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>',
        userSprite: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>',
        exit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',
        reroll: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>',
        send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>',
        stop: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><rect x="6" y="6" width="12" height="12" rx="2.5"/></svg>',
        wardrobe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5a2 2 0 1 1 2 2c0 1.2-2 1.8-2 3"/><path d="M3 16.5L12 10l9 6.5a1.5 1.5 0 0 1-.9 2.7H3.9A1.5 1.5 0 0 1 3 16.5z"/></svg>',
        settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
        close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
    };

    function escapeHtml(s) {
        return String(s ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function stripHtmlToPlain(html) {
        return String(html || '')
            .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
            .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/<\/(?:p|div|li|tr)>/gi, '\n')
            .replace(/<[^>]+>/g, '')
            .replace(/&nbsp;/g, ' ')
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'")
            .replace(/[ \t]+/g, ' ')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
    }

    function sanitizeMessageCss(cssText) {
        let out = String(cssText || '')
            .replace(/<\/?style[^>]*>/gi, '')
            .replace(/@import\s+url\(\s*["']?https?:\/\/(?!fonts\.googleapis\.com|fonts\.gstatic\.com|fonts\.loli\.net|gstatic\.loli\.net)[^)"']+["']?\s*\)\s*;?/gi, '')
            .replace(/@import\s+(?!url\(\s*["']?https?:\/\/(?:fonts\.googleapis\.com|fonts\.gstatic\.com|fonts\.loli\.net|gstatic\.loli\.net))[^;]*;?/gi, '')
            .replace(/expression\s*\([^)]*\)/gi, '')
            .replace(/javascript\s*:/gi, '')
            .replace(/position\s*:\s*fixed/gi, 'position: relative')
            .replace(/url\s*\(\s*(['"]?)\s*(?:https?:(?!(?:\/\/fonts\.googleapis\.com|\/\/fonts\.gstatic\.com|\/\/fonts\.loli\.net|\/\/gstatic\.loli\.net))|\/\/|data:(?!image\/svg\+xml))[^)]*\)/gi, 'none');
        out = out.replace(
            /@import\s+url\(\s*(["']?)https:\/\/fonts\.googleapis\.com\/([^)"']+)\1\s*\)\s*;?/gi,
            (_m, _q, rest) => out.includes(`fonts.loli.net/${rest}`)
                ? `@import url('https://fonts.googleapis.com/${rest}');`
                : `@import url('https://fonts.googleapis.com/${rest}');\n@import url('https://fonts.loli.net/${rest}');`
        );
        return out.trim();
    }

    function getAssets() {
        if (_injectedAssetsBridge) return _injectedAssetsBridge;
        const hw = getHostWin();
        return root.DouluoGalAssets || hw?.DouluoGalAssets || null;
    }

    function getBubbles() {
        const hw = getHostWin();
        return root.DouluoMessageBubbles || hw?.DouluoMessageBubbles || null;
    }

    function getState(api) {
        try {
            if (api && typeof api.getState === 'function') return api.getState() || {};
            if (root.DouluoStateStore && typeof root.DouluoStateStore.getState === 'function') {
                return root.DouluoStateStore.getState() || {};
            }
        } catch {}
        return {};
    }

    function readTheme() {
        try {
            const stored = getHostStorage()?.getItem?.(THEME_STORAGE_KEY);
            if (stored === 'light' || stored === 'dark') return stored;
            const hudRoot = getHostDoc() ? getHostDoc().getElementById('douluo-floating-hud-root') : null;
            const hudTheme = hudRoot?.getAttribute?.('data-theme');
            if (hudTheme === 'light' || hudTheme === 'dark') return hudTheme;
        } catch {}
        return 'dark';
    }

    function writeTheme(nextTheme) {
        const val = nextTheme === 'light' ? 'light' : 'dark';
        try { getHostStorage()?.setItem?.(THEME_STORAGE_KEY, val); } catch {}
        try {
            const hudApi = getHostWin()?.DouluoRuntime?.getHud?.() || root.DouluoRuntime?.getHud?.();
            if (hudApi && typeof hudApi.setTheme === 'function') {
                hudApi.setTheme(val, { silent: true });
            } else {
                const hudRoot = getHostDoc() ? getHostDoc().getElementById('douluo-floating-hud-root') : null;
                if (hudRoot) hudRoot.setAttribute('data-theme', val);
            }
        } catch {}
        return val;
    }

    function readFontScale() {
        try {
            const raw = Number(getHostStorage()?.getItem?.(FONT_SCALE_KEY));
            if (Number.isFinite(raw) && raw >= 0.8 && raw <= 1.5) return raw;
        } catch {}
        return 1;
    }

    function getDefaultUserSpriteConfig() {
        return {
            enabled: false,
            mode: 'auto', // 'auto' | 'proxy' | 'custom'
            proxyCharacter: '',
            framing: '七分身',
            ageSprites: { child: '', youth: '', prime: '' },
            customSprites: { neutral: '', happy: '', serious: '', surprised: '', shy: '', sad: '' },
        };
    }

    function readUserSpriteConfig() {
        const def = getDefaultUserSpriteConfig();
        try {
            const raw = getHostStorage()?.getItem?.(USER_SPRITE_STORAGE_KEY);
            if (!raw) return def;
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return def;
            return {
                enabled: parsed.enabled === true,
                mode: ['auto', 'proxy', 'custom'].includes(parsed.mode) ? parsed.mode : 'auto',
                proxyCharacter: String(parsed.proxyCharacter || ''),
                framing: String(parsed.framing || '七分身'),
                ageSprites: Object.assign({}, def.ageSprites, parsed.ageSprites || {}),
                customSprites: Object.assign({}, def.customSprites, parsed.customSprites || {}),
            };
        } catch {}
        return def;
    }

    function writeUserSpriteConfig(cfg) {
        const next = Object.assign(getDefaultUserSpriteConfig(), cfg || {});
        try {
            getHostStorage()?.setItem?.(USER_SPRITE_STORAGE_KEY, JSON.stringify(next));
        } catch {}
        return next;
    }

    function openUserSpriteDb() {
        const hw = getHostWin();
        const idb = hw?.indexedDB || (typeof indexedDB !== 'undefined' ? indexedDB : null);
        if (!idb) return Promise.resolve(null);
        return new Promise((resolve) => {
            try {
                const req = idb.open(USER_SPRITE_DB_NAME, 1);
                req.onupgradeneeded = () => {
                    const db = req.result;
                    if (!db.objectStoreNames.contains(USER_SPRITE_DB_STORE)) {
                        db.createObjectStore(USER_SPRITE_DB_STORE);
                    }
                };
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => resolve(null);
            } catch {
                resolve(null);
            }
        });
    }

    async function saveUserSpriteBlob(slotKey, blob) {
        const db = await openUserSpriteDb();
        if (!db) return false;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(USER_SPRITE_DB_STORE, 'readwrite');
                tx.objectStore(USER_SPRITE_DB_STORE).put(blob, slotKey);
                tx.oncomplete = () => resolve(true);
                tx.onabort = tx.onerror = () => resolve(false);
            } catch {
                resolve(false);
            } finally { db.close(); }
        });
    }

    async function deleteUserSpriteBlob(slotKey) {
        const db = await openUserSpriteDb();
        if (!db) return false;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(USER_SPRITE_DB_STORE, 'readwrite');
                tx.objectStore(USER_SPRITE_DB_STORE).delete(slotKey);
                tx.oncomplete = () => resolve(true);
                tx.onabort = tx.onerror = () => resolve(false);
            } catch {
                resolve(false);
            } finally { db.close(); }
        });
    }

    async function loadAllUserSpriteBlobs() {
        const db = await openUserSpriteDb();
        if (!db) return {};
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(USER_SPRITE_DB_STORE, 'readonly');
                const store = tx.objectStore(USER_SPRITE_DB_STORE);
                const out = {};
                const req = store.openCursor();
                req.onsuccess = (ev) => {
                    const cursor = ev.target.result;
                    if (cursor) {
                        out[String(cursor.key)] = cursor.value;
                        cursor.continue();
                    } else {
                        resolve(out);
                    }
                };
                tx.onabort = req.onerror = () => resolve({});
            } catch {
                resolve({});
            } finally { db.close(); }
        });
    }

    /**
     * 按景别与同屏人数计算自然站位（半身/七分身/全身分别锚定高度与底部偏移，防止过大、浮空或被缩放覆写）。
     */
    function computeSlotLayout(count, framings) {
        const n = Math.max(1, Math.min(4, Number(count) || 1));
        const basePresets = {
            1: [{ left: 50, scale: 1.00, facingHint: 'center' }],
            2: [
                { left: 26, scale: 0.94, facingHint: 'right' },
                { left: 74, scale: 0.94, facingHint: 'left' },
            ],
            3: [
                { left: 17, scale: 0.86, facingHint: 'right' },
                { left: 50, scale: 0.90, facingHint: 'center' },
                { left: 83, scale: 0.86, facingHint: 'left' },
            ],
            4: [
                { left: 13, scale: 0.78, facingHint: 'right' },
                { left: 37, scale: 0.84, facingHint: 'right' },
                { left: 63, scale: 0.84, facingHint: 'left' },
                { left: 87, scale: 0.78, facingHint: 'left' },
            ],
        };
        const preset = basePresets[n] || basePresets[1];
        const frameArr = Array.isArray(framings) ? framings : [];
        return preset.map((slot, idx) => {
            const fr = String(frameArr[idx] || '');
            let bottomVh = 1.5;
            let heightCss = 'clamp(350px, 78vh, 760px)';
            if (fr.includes('半身')) {
                // 半身立绘底边下沉至 1.5vh，与七分身保持一致的头部/肩线视觉比例，配合长行程羽化溶图彻底消除半空横切与忽大忽小感
                bottomVh = 1.5;
                heightCss = 'clamp(300px, 64vh, 610px)';
            } else if (fr.includes('全身')) {
                bottomVh = 0;
                heightCss = 'clamp(360px, 84vh, 820px)';
            }
            return {
                left: slot.left,
                scale: slot.scale,
                facingHint: slot.facingHint,
                bottomVh,
                heightCss,
            };
        });
    }

    const SAFE_HTML_TAGS = new Set([
        'span', 'b', 'strong', 'i', 'em', 'u', 's', 'del', 'sub', 'sup', 'mark', 'small', 'code', 'kbd', 'br', 'hr',
        'h1', 'h2', 'h3', 'h4', 'ruby', 'rt', 'rp', 'div', 'p', 'section', 'header', 'footer', 'aside', 'details', 'summary', 'blockquote',
        'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
        'svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'text', 'tspan',
        'defs', 'lineargradient', 'radialgradient', 'stop', 'clippath', 'mask', 'pattern', 'use', 'symbol',
        'filter', 'fegaussianblur', 'fedropshadow', 'fecolormatrix', 'femerge', 'femergenode', 'animate', 'animatetransform',
    ]);
    const CANON_SVG_TAGS = {
        lineargradient: 'linearGradient', radialgradient: 'radialGradient', clippath: 'clipPath',
        fegaussianblur: 'feGaussianBlur', fedropshadow: 'feDropShadow', fecolormatrix: 'feColorMatrix',
        femerge: 'feMerge', femergenode: 'feMergeNode', animatetransform: 'animateTransform',
    };
    const CANON_SVG_ATTRS = {
        viewbox: 'viewBox', preserveaspectratio: 'preserveAspectRatio',
        gradientunits: 'gradientUnits', gradienttransform: 'gradientTransform',
        spreadmethod: 'spreadMethod', stddeviation: 'stdDeviation',
        repeatcount: 'repeatCount', attributename: 'attributeName',
        keytimes: 'keyTimes', calcmode: 'calcMode',
    };
    const SAFE_ATTR_RE = /\b(class|style|tabindex|aria-hidden|role|title|xmlns|data-tip|data-label|data-tooltip|data-ring-kind|viewbox|preserveaspectratio|fill|fill-opacity|stroke|stroke-width|stroke-dasharray|stroke-dashoffset|stroke-linecap|stroke-linejoin|stroke-opacity|cx|cy|r|rx|ry|fx|fy|d|x|y|x1|y1|x2|y2|dx|dy|width|height|points|offset|stop-color|stop-opacity|id|transform|opacity|font-size|font-family|font-weight|font-style|text-anchor|dominant-baseline|letter-spacing|gradientunits|gradienttransform|spreadmethod|clip-path|mask|filter|stddeviation|in|result|values|type|dur|repeatcount|from|to|attributename|keytimes|calcmode|color)\s*=\s*(?:"([^"<>]{0,600})"|'([^'<>]{0,600})')/gi;

    function sanitizeInlineStyleAttr(val) {
        return String(val || '')
            .replace(/expression\s*\([^)]*\)/gi, '')
            .replace(/javascript\s*:/gi, '')
            .replace(/position\s*:\s*fixed/gi, 'position:relative')
            .replace(/url\s*\(\s*(['"]?)\s*(?:https?:|\/\/|data:(?!image\/svg\+xml))[^)]*\)/gi, 'none');
    }

    /**
     * 安全渲染 2.8.2 样式美化生成的行内 HTML / SVG / data-tip，同时彻底阻断 XSS（script / on 事件 / javascript:）。
     */
    function renderSafeInlineHtml(rawText) {
        const raw = String(rawText || '');
        if (!raw) return '';
        const cleaned = raw
            .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
            .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, '');
        if (!/[<>]/.test(cleaned)) {
            return escapeHtml(cleaned).replace(/\n/g, '<br>');
        }
        const tagRe = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)(\s[^>]*?)?(\/?)>/g;
        let out = '';
        let lastIdx = 0;
        let m;
        while ((m = tagRe.exec(cleaned)) !== null) {
            if (m.index > lastIdx) {
                out += escapeHtml(cleaned.slice(lastIdx, m.index)).replace(/\n/g, '<br>');
            }
            const closing = m[1] === '/';
            const tagName = m[2];
            const lower = tagName.toLowerCase();
            const canonTag = CANON_SVG_TAGS[lower] || lower;
            const attrStr = m[3] || '';
            const selfClosing = m[4] === '/';
            if (SAFE_HTML_TAGS.has(lower)) {
                if (closing) {
                    out += `</${canonTag}>`;
                } else {
                    let safeAttrs = '';
                    SAFE_ATTR_RE.lastIndex = 0;
                    let am;
                    while ((am = SAFE_ATTR_RE.exec(attrStr)) !== null) {
                        const rawAttr = am[1];
                        const lowerAttr = rawAttr.toLowerCase();
                        const canonAttr = CANON_SVG_ATTRS[lowerAttr] || lowerAttr;
                        let aVal = am[2] !== undefined ? am[2] : (am[3] || '');
                        if (lowerAttr === 'style') aVal = sanitizeInlineStyleAttr(aVal);
                        safeAttrs += ` ${canonAttr}="${escapeHtml(aVal)}"`;
                    }
                    out += `<${canonTag}${safeAttrs}${selfClosing ? ' /' : ''}>`;
                }
            } else {
                out += escapeHtml(m[0]);
            }
            lastIdx = tagRe.lastIndex;
        }
        if (lastIdx < cleaned.length) {
            out += escapeHtml(cleaned.slice(lastIdx)).replace(/\n/g, '<br>');
        }
        return out;
    }

    function renderBeatSafeHtml(part) {
        return renderSafeInlineHtml(part?.text || '');
    }

    /**
     * 将过长的旁白段落仅按完整句末（句号/问号/叹号/省略号）轻盈切分为适合 Galgame 对话框单屏阅读的完整句子，
     * 严禁在逗号、顿号、分号处截断半句话，同时严守 HTML / SVG 标签配对闭合边界。
     */
    function splitGalNarrationChunks(rawText, maxChars = 88) {
        const src = String(rawText || '').trim();
        if (!src) return [];
        const plainLen = stripHtmlToPlain(src).length;
        if (plainLen <= maxChars + 18) return [src];

        // 先按显式换行分段
        const lines = src.split(/\n+/).map((s) => s.trim()).filter(Boolean);
        if (lines.length > 1) {
            const out = [];
            for (const ln of lines) {
                const sub = splitGalNarrationChunks(ln, maxChars);
                for (const item of sub) out.push(item);
            }
            return out;
        }

        const chunks = [];
        let tagDepth = 0;
        let quoteDepth = 0;
        let visibleCount = 0;
        let chunkStart = 0;
        let lastSafeBreak = -1;

        const VOID_TAGS = new Set(['br', 'hr', 'img', 'input', 'meta', 'link']);
        const isClosingBracketOrQuote = (c) => c === '”' || c === '」' || c === '』' || c === '）' || c === ')';

        for (let i = 0; i < src.length; i++) {
            const ch = src[i];
            if (ch === '<') {
                const gt = src.indexOf('>', i + 1);
                if (gt !== -1) {
                    const tagBody = src.slice(i + 1, gt).trim();
                    if (tagBody && !tagBody.startsWith('!')) {
                        const isClose = tagBody.startsWith('/');
                        const isSelfClose = tagBody.endsWith('/');
                        const nameMatch = tagBody.replace(/^\//, '').match(/^([a-zA-Z][a-zA-Z0-9-]*)/);
                        const tName = nameMatch ? nameMatch[1].toLowerCase() : '';
                        if (isClose) {
                            tagDepth = Math.max(0, tagDepth - 1);
                        } else if (!isSelfClose && tName && !VOID_TAGS.has(tName)) {
                            tagDepth++;
                        }
                    }
                    i = gt;
                    continue;
                }
            }

            visibleCount++;
            if (ch === '“' || ch === '「' || ch === '『') quoteDepth++;
            else if ((ch === '”' || ch === '」' || ch === '』') && quoteDepth > 0) quoteDepth--;

            if (tagDepth === 0 && quoteDepth === 0) {
                const nextCh = src[i + 1] || '';
                if (/[。！？!?…]/.test(ch)) {
                    // 连续省略号/感叹号合并到末尾再断
                    if (nextCh === '…' || nextCh === '！' || nextCh === '？' || nextCh === '!' || nextCh === '?') {
                        continue;
                    }
                    // 若句末标点后紧跟闭引号/闭括号，将切分点推进到闭引号之后，确保不断在引号里面
                    let endIdx = i + 1;
                    while (endIdx < src.length && isClosingBracketOrQuote(src[endIdx])) {
                        endIdx++;
                        i++;
                    }
                    lastSafeBreak = endIdx;
                    if (visibleCount >= 44) {
                        const piece = src.slice(chunkStart, endIdx).trim();
                        if (piece) chunks.push(piece);
                        chunkStart = endIdx;
                        visibleCount = 0;
                        lastSafeBreak = -1;
                        continue;
                    }
                }
            }

            if (visibleCount >= maxChars && tagDepth === 0 && quoteDepth === 0 && lastSafeBreak > chunkStart) {
                const cutAt = lastSafeBreak;
                const piece = src.slice(chunkStart, cutAt).trim();
                if (piece) chunks.push(piece);
                const remSlice = src.slice(cutAt, i + 1);
                visibleCount = stripHtmlToPlain(remSlice).length;
                chunkStart = cutAt;
                lastSafeBreak = -1;
            }
        }

        const tail = src.slice(chunkStart).trim();
        if (tail) {
            if (chunks.length > 0 && stripHtmlToPlain(tail).length < 18) {
                chunks[chunks.length - 1] += tail;
            } else {
                chunks.push(tail);
            }
        }
        return chunks.length ? chunks : [src];
    }

    function isArchivedOpeningStub(rawText) {
        return String(rawText || '').includes('douluo-opening-shell-v1:archived');
    }

    function isLiveOpeningMarker(rawText) {
        const s = String(rawText || '');
        return s.includes('douluo-opening-shell-v1') && !s.includes('douluo-opening-shell-v1:archived');
    }

    /**
     * 流式分块安全净化：剥离尚未闭合的 <style> / <Thought> / <douluo_scene> / <douluo_state> / <douluo_choices> / <svg>
     * 以及尾部半截 HTML 标签、未封口对白【人物名】{... 与心理独白【人物名】（...，彻底杜绝流式输出时裸露原始代码符号。
     */
    function sanitizeStreamingRawText(rawText) {
        let s = stripDirectorTags(stripNonProseBlocks(String(rawText || ""), { streaming: true }), { streaming: true });
        if (!s) return "";

        const BLOCK_TAGS = [
            "style",
            "script",
            "thought",
            "think",
            "thinking",
            "cot",
            "kcat",
            "kcat_think",
            "kcat_thought",
            "think_nya",
            "report_nya",
            "douluo_state",
            "douluo_choices",
            "action_choices",
            "selection",
            "selections",
            "options",
            "parallel_world",
            "math",
            "dl_start",
            "realiez",
            "wf",
            "svg",
        ];

        for (const tag of BLOCK_TAGS) {
            const openRe = new RegExp(`<${tag}\b[^>]*>`, "gi");
            let lastOpenIdx = -1;
            let om;
            while ((om = openRe.exec(s)) !== null) {
                lastOpenIdx = om.index;
            }
            if (lastOpenIdx >= 0) {
                const tailAfter = s.slice(lastOpenIdx);
                const closeRe = new RegExp(`<\/${tag}\s*>`, "i");
                if (!closeRe.test(tailAfter)) {
                    s = s.slice(0, lastOpenIdx);
                }
            }
        }

        // 剥离尾部尚未闭合的 HTML 注释 <!-- ...
        const lastCommentOpen = s.lastIndexOf("<!--");
        if (lastCommentOpen >= 0 && s.indexOf("-->", lastCommentOpen + 4) === -1) {
            s = s.slice(0, lastCommentOpen);
        }

        // 剥离尾部尚未闭合的尖括号标签（例如 `<douluo_scene time="黄昏"` 或 `<span class="skill"` 或 `</span`）
        const lastLt = s.lastIndexOf("<");
        if (lastLt >= 0 && s.indexOf(">", lastLt) === -1) {
            const afterLt = s.slice(lastLt + 1);
            if (!afterLt || /^[a-zA-Z/!?\u4e00-\u9fa5]/.test(afterLt)) {
                s = s.slice(0, lastLt);
            }
        }

        // 尾行支持行首存在 <style>...</style> 或 <douluo_scene ... /> 前缀的情况，自动临时补齐右括号与行内标签闭合
        const lastNl = s.lastIndexOf("\n");
        const lastLineStart = lastNl + 1;
        const lastLine = s.slice(lastLineStart);

        const trailingSpeakerStub = /([【\[［][^】\]］\n]{0,40}|[【\[［][^】\]］\n]{1,40}[】\]］]\s*[:：]?)$/.exec(lastLine);
        if (trailingSpeakerStub && !/[{}｛｝（）()]/.test(trailingSpeakerStub[1])) {
            const beforeStub = lastLine.slice(0, trailingSpeakerStub.index);
            if (!beforeStub.trim() || /(?:<\/style\s*>|\/>)\s*$/i.test(beforeStub)) {
                s = s.slice(0, lastLineStart) + beforeStub;
            }
        } else {
            const halfTalk = /([【\[［][^】\]］\n]{1,40}[】\]］]\s*[:：]?\s*)([\{｛])([^\}｝]*)$/.exec(lastLine);
            if (halfTalk) {
                const closeBrace = halfTalk[2] === "{" ? "}" : "｝";
                const prefix = lastLine.slice(0, halfTalk.index);
                const sep = prefix.trim() ? "\n" : "";
                const innerBalanced = autoCloseInlineTags(halfTalk[3]);
                s = s.slice(0, lastLineStart) + prefix + sep + halfTalk[1] + halfTalk[2] + innerBalanced + closeBrace;
                return s;
            }
            const halfPsych = /(【[^】\n]{1,40}】\s*)([（(])([^）)]*)$/.exec(lastLine);
            if (halfPsych) {
                const closeParen = halfPsych[2] === "（" ? "）" : ")";
                const prefix = lastLine.slice(0, halfPsych.index);
                const sep = prefix.trim() ? "\n" : "";
                const innerBalanced = autoCloseInlineTags(halfPsych[3]);
                s = s.slice(0, lastLineStart) + prefix + sep + halfPsych[1] + halfPsych[2] + innerBalanced + closeParen;
                return s;
            }
        }

        return autoCloseInlineTags(s);
    }

    function autoCloseInlineTags(str) {
        let s = String(str || "");
        if (!s || s.indexOf("<") === -1) return s;
        const INLINE_PAIR_TAGS = ["span", "strong", "em", "b", "i", "u", "mark", "small", "ruby", "rt"];
        const openStack = [];
        const pairScanRe = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*?(\/?)>/g;
        let pm;
        while ((pm = pairScanRe.exec(s)) !== null) {
            const isClose = pm[1] === "/";
            const isSelf = pm[3] === "/";
            const tName = pm[2].toLowerCase();
            if (!INLINE_PAIR_TAGS.includes(tName) || isSelf) continue;
            if (!isClose) {
                openStack.push(tName);
            } else {
                const lastIdx = openStack.lastIndexOf(tName);
                if (lastIdx >= 0) openStack.splice(lastIdx, 1);
            }
        }
        if (openStack.length > 0) {
            for (let k = openStack.length - 1; k >= 0; k--) {
                s += `</${openStack[k]}>`;
            }
        }
        return s;
    }

    function isLikelyCompleteTurnText(rawText) {
        const s = String(rawText || "").trim();
        if (!s) return false;
        return /<\/douluo_state\s*>\s*$/i.test(s)
            || /<\/(?:douluo_choices|action_choices|selection|selections|options)\s*>\s*$/i.test(s);
    }

    /**
     * 解析中段显式/叙事场景与时间跳跃标记，驱动长跨度单楼层逐拍切换背景、时间、年龄段与在场人物
     */
    const INLINE_BRACKET_SCENE_RE = /^[【\[［]\s*(?:时间|日期|场景|地点)\s*[：:]\s*([^】\]］\n]+)[】\]］]\s*$/;
    const TIME_SKIP_RE = /(?:(?:[一二三四五六七八九十百半数几\d]+)\s*(?:年|个月|月|周|旬|日|天|个?时辰)(?:之?后|过?去|流逝|眨眼间|转眼间|悄然过去|一晃而过)|转眼(?:间|便|已)?(?:过去|到了|来到|已是)?|时光荏苒|岁月如梭|日月如梭|春去秋来|寒来暑往|次日(?:清晨|一早|正午|傍晚|清晨)?|翌日(?:清晨|一早|破晓)?|第二天(?:清晨|一早|上午|中午|下午|傍晚|夜晚)?|当晚|是夜|入夜(?:后|时分)?|夜幕降临|天色渐暗|暮色四合|黄昏时分|夕阳西下|正午时分|日上三竿|破晓时分|黎明时分|(?:六|七|八|九|十|十一|十二|十三|十四|十五|十六|十七|十八|十九|二十|\d{1,2})岁(?:那年|这年|生日|觉醒日))/;
    const TIME_OF_DAY_EXTRACT_RE = /(清晨|破晓|黎明|晨光|早晨|上午|正午|晌午|午后|下午|黄昏|傍晚|夕阳|暮色|入夜|夜晚|深夜|子夜|午夜|月夜)/;
    const AGE_HINT_EXTRACT_RE = /((?:六|七|八|九|十|十一|十二|十三|十四|十五|十六|十七|十八|十九|二十|\d{1,2})岁(?:那年|这年)?|幼年|少年|青年|成年)/;
    const NARRATIVE_LOC_SHIFT_RE = /(?:来到|回到|抵达|踏入|步入|走进|走入|进入|转入|前往|赶到|身处|置身于|站在|立于|穿过[^，。！？!?；;\n]{0,8}(?:来到|进入|踏入))\s*(?:了\s*)?([\u4e00-\u9fa5]{2,18}(?:学院|学园|城|村|镇|宗|门|殿|堂|阁|楼|院|室|房|屋|厅|馆|铺|坊|场|台|山|林|森|谷|湖|海|岛|岸|崖|洞|窟|街|巷|市|集|营|帐|军团|联邦|帝国|神界|考场|宿舍|食堂|办公室|锻造室|觉醒室|斗魂场|拍卖场|酒馆|客栈|后山|广场|操场|工坊))/;
    const INLINE_SPEECH_PREFIX_RE = /(?:^|[，,；;]\s*)([\u4e00-\u9fa5·]{2,10}?)(?:缓步|快步|转身|抬头|垂眸|抬眸|微微|轻轻|冷冷|淡淡|柔声|轻声|低声|沉声|冷声|寒声|淡声|厉声|怒声|高声|大声|笑着|微笑着|冷笑着|蹙眉|皱眉|挑眉|叹气|叹息|走上前|凑近|开口)?(?:说道|问道|答道|回道|喝道|喊道|叫道|低语道|轻声道|冷声道|沉声道|柔声道|笑道|冷笑道|微笑道|叹道|提醒道|吩咐道|解释道|追问道|反问道|喃喃道|道)\s*[：:]?\s*[“「『]([^”」』\n]{1,220})[”」』]\s*$/;
    const INLINE_SPEECH_SUFFIX_RE = /^[“「『]([^”」』\n]{1,220})[”」』]\s*([\u4e00-\u9fa5·]{2,10}?)(?:缓步|快步|转身|抬头|垂眸|抬眸|微微|轻轻|冷冷|淡淡|柔声|轻声|低声|沉声|冷声|寒声|淡声|厉声|怒声|笑着|微笑着|冷笑着|蹙眉|皱眉|挑眉|叹息|开口)?(?:说道|问道|答道|回道|喝道|喊道|叫道|低语道|轻声道|冷声道|沉声道|柔声道|笑道|冷笑道|微笑道|叹道|提醒道|吩咐道|解释道|追问道|反问道|喃喃道)[。！？!?]?$/;

    function parseBracketSceneLine(lineText, prevScene) {
        const s = String(lineText || '').trim();
        if (!s) return null;
        // 兼容形如 【时间：清晨｜地点：东海学院·操场｜天气：晴】 或 [场景：史莱克城·海神湖畔]
        const m = s.match(/^[【\[［]\s*([^】\]］\n]{4,120})\s*[】\]］]$/);
        if (!m) return null;
        const inner = m[1];
        if (!/(?:时间|日期|地点|场景|位置|天气)/.test(inner)) return null;
        const next = Object.assign({ time: '', location: '', weather: '', stage: '', ageHint: '' }, prevScene || {});
        let matchedAny = false;
        const segs = inner.split(/[｜|丨／/;；]+/);
        for (const seg of segs) {
            const kv = seg.match(/^\s*(时间|日期|地点|场景|位置|天气|阶段)\s*[：:]\s*(.+?)\s*$/);
            if (!kv) continue;
            matchedAny = true;
            const k = kv[1];
            const v = kv[2].trim();
            if (k === '时间' || k === '日期') next.time = v;
            else if (k === '地点' || k === '场景' || k === '位置') next.location = v;
            else if (k === '天气') next.weather = v;
            else if (k === '阶段') next.stage = v;
        }
        if (!matchedAny) return null;
        const ageM = `${next.time} ${next.stage}`.match(AGE_HINT_EXTRACT_RE);
        if (ageM) next.ageHint = ageM[1];
        return next;
    }

    function detectNarrativeSceneShift(plainText, prevScene) {
        const s = String(plainText || '').trim();
        if (!s) return null;
        // 忽略纯回忆/假设句中的地点词
        if (/(?:想起|回忆起|记得当年|如果去|打算明天去|听说在)/.test(s.slice(0, 18))) return null;

        let changed = false;
        let hardTransition = false;
        const next = Object.assign({ time: '', location: '', weather: '', stage: '', ageHint: '' }, prevScene || {});

        const timeSkipM = s.match(TIME_SKIP_RE);
        if (timeSkipM) {
            const skipToken = timeSkipM[0];
            if (/(?:年|个月|月|周|旬|岁|时光荏苒|岁月如梭|春去秋来|寒来暑往|次日|翌日|第二天)/.test(skipToken)) {
                hardTransition = true;
            }
            const todM = s.match(TIME_OF_DAY_EXTRACT_RE);
            if (todM) {
                if (next.time !== todM[1]) {
                    next.time = todM[1];
                    changed = true;
                }
            } else if (hardTransition && next.time !== skipToken) {
                next.time = skipToken;
                changed = true;
            }
        } else {
            const todOnly = s.slice(0, 28).match(/^(?:到了|待到|及至|已是|此刻已是)?(清晨|破晓|黎明|正午|午后|黄昏|傍晚|暮色|入夜|深夜|子夜|月夜)/);
            if (todOnly && next.time !== todOnly[1]) {
                next.time = todOnly[1];
                changed = true;
            }
        }

        const ageM = s.match(AGE_HINT_EXTRACT_RE);
        if (ageM && next.ageHint !== ageM[1]) {
            next.ageHint = ageM[1];
            changed = true;
            if (/岁/.test(ageM[1])) hardTransition = true;
        }

        const locM = s.match(NARRATIVE_LOC_SHIFT_RE);
        if (locM && locM[1]) {
            const candidateLoc = locM[1].replace(/^(?:了|的|那座|这座|一间|一家|一片)/, '').trim();
            if (candidateLoc.length >= 2 && candidateLoc !== next.location && !String(next.location || '').endsWith(candidateLoc)) {
                next.location = candidateLoc;
                changed = true;
                hardTransition = true;
            }
        }

        if (!changed) return null;
        return { scene: next, hardTransition };
    }

    /**
     * 解析原始消息文本 -> { isOpening, isArchivedOpening, openingHtml, scene, styles, choices, beats }
     * 优先复用 v2.8.2 DouluoMessageBubbles.parseMessage，完整兼容样式美化（<style> + 行内 HTML/SVG + 内心独白 + 选项），
     * 并为每一拍标记渐进式 scene / sceneId，支持单楼长跨度与多地点无缝转场。
     */
    function extractBeats(rawText, state, parseOpts = {}) {
        const isStreaming = Boolean(parseOpts && parseOpts.streaming);
        const origRawStr = String(rawText || '');
        if (isArchivedOpeningStub(origRawStr)) {
            return { isOpening: false, isArchivedOpening: true, openingHtml: '', scene: null, styles: [], choices: [], beats: [] };
        }
        if (isLiveOpeningMarker(origRawStr)) {
            const openingHtml = extractOpeningHtmlFromRaw(origRawStr);
            return { isOpening: true, openingHtml, scene: null, styles: [], choices: [], beats: [] };
        }
        const styles = [];
        // 1) 必须先剥离思维链(<Thought>等)与系统元标签，再抽离正文中的 <style>...</style>！
        //    否则思维链里只要提到一次 `<style>` 就会跨过 `</Thought>` 吞掉闭合标签，导致整楼正文被误判为未闭合思维链清空！
        const cotStrippedKeepStyle = stripNonProseBlocks(origRawStr, {
            streaming: isStreaming,
            keepStyleTag: true,
            keepChoices: true,
        });
        // 2) 从已去除思维链的正文中抽离合法 <style>...</style> 并净化进 styles[]，避免丢失花字美化且杜绝裸 CSS 泄漏
        const nonProseStripped = cotStrippedKeepStyle.replace(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi, (_, css) => {
            const c = sanitizeMessageCss(css);
            if (c) styles.push(c);
            return '';
        });
        let sceneAnchorSeq = 0;
        let dirAnchorSeq = 0;
        let hasDirectorBgTags = false;
        const stagedScenes = new Map();
        const stagedDirectorCmds = new Map();
        // 使用数学方括号 ⟦DLDIR:N⟧ 作为绝对无冲突内部锚点（绝不会被 stripDirectorTags 或气泡解析器误删！）
        const ALL_DIRECTOR_TAG_RX = /[\[【]\s*(?:背景|场景|BG|登场|立绘|出场|人物|角色|CHAR|表情|神情|EXPR|换装|服装|穿搭|OUTFIT|退场|离场|HIDE|清场|CLEAR|特写|聚焦|FOCUS|镜效|镜头|特效|FX|纪元|时代|ERA)(?:\s*[:：]\s*[^\]】\r\n]*)?\s*[\]】]/gi;
        const dirAnchoredRaw = nonProseStripped.replace(ALL_DIRECTOR_TAG_RX, (full) => {
            const parsedTag = parseDirectorTag(full);
            if (!parsedTag) return '';
            dirAnchorSeq++;
            if (parsedTag.type === 'bg') hasDirectorBgTags = true;
            stagedDirectorCmds.set(dirAnchorSeq, parsedTag);
            return `\n⟦DLDIR:${dirAnchorSeq}⟧\n`;
        });
        const rawStr = stripDirectorTags(dirAnchoredRaw, { streaming: isStreaming });
        if (isLiveOpeningMarker(rawStr)) {
            const openingHtml = extractOpeningHtmlFromRaw(rawStr);
            return { isOpening: true, openingHtml, scene: null, styles: [], choices: [], beats: [] };
        }
        // 将多处 <douluo_scene .../> 同步转换为无冲突锚点 ⟦DLSCENE:N⟧，保留其在正文中的确切位置
        const preprocessedRaw = (isStreaming ? sanitizeStreamingRawText(rawStr) : rawStr).replace(
            /<douluo_scene\b([^>]*?)\/?>/gi,
            (full, attrs) => {
                const pick = (k) => {
                    const m = String(attrs || '').match(new RegExp(k + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')', 'i'));
                    return m ? (m[1] || m[2] || '').trim() : '';
                };
                const sc = { time: pick('time'), location: pick('location'), weather: pick('weather'), stage: pick('stage'), ageHint: '', fromDirectorBg: false };
                const ageM = `${sc.time} ${sc.stage}`.match(AGE_HINT_EXTRACT_RE);
                if (ageM) sc.ageHint = ageM[1];
                sceneAnchorSeq++;
                stagedScenes.set(sceneAnchorSeq, sc);
                return `\n⟦DLSCENE:${sceneAnchorSeq}⟧\n`;
            }
        );
        const text = preprocessedRaw;

        let scene = null;
        let currentScene = null;
        let currentSceneId = 0;
        let pendingSceneBreak = false;
        let pendingFx = '';
        const pendingDirCmds = [];
        const choices = [];
        const beats = [];
        const era = state?.era || 'D1';
        const assets = getAssets();
        const ANCHOR_SPLIT_RX = /(⟦DL(?:DIR|SCENE):\d+⟧)/g;
        const ANCHOR_STRIP_RX = /⟦DL(?:DIR|SCENE):\d+⟧/g;

        const applySceneTransition = (nextSc, hardBreak = true) => {
            if (!nextSc) return;
            // Only prefer a specific director location over a summary on the same beat.
            if (!nextSc.fromDirectorBg && pendingDirCmds.some(cmd => cmd.type === 'bg')) {
                currentScene = {
                    ...currentScene,
                    weather: currentScene.weather || nextSc.weather || '',
                    stage: currentScene.stage || nextSc.stage || '',
                    ageHint: currentScene.ageHint || nextSc.ageHint || '',
                };
                return;
            }
            const prevLoc = currentScene?.location || '';
            const prevTime = currentScene?.time || '';
            const prevAge = currentScene?.ageHint || '';
            currentScene = {
                time: nextSc.time || currentScene?.time || '',
                location: nextSc.location || currentScene?.location || '',
                view: nextSc.view || '',
                weather: nextSc.weather || currentScene?.weather || '',
                stage: nextSc.stage || currentScene?.stage || '',
                ageHint: nextSc.ageHint || currentScene?.ageHint || '',
                era: nextSc.era || currentScene?.era || '',
                filter: nextSc.filter || '',
                fromDirectorBg: Boolean(nextSc.fromDirectorBg),
            };
            if (!scene || (nextSc.fromDirectorBg && beats.length === 0)) {
                scene = Object.assign({}, currentScene);
            }
            if (hardBreak && (beats.length > 0) && (currentScene.location !== prevLoc || currentScene.ageHint !== prevAge || currentScene.time !== prevTime)) {
                currentSceneId++;
                pendingSceneBreak = true;
            }
        };

        const consumeAnchorToken = (tok) => {
            const trimmed = String(tok || '').trim();
            const mDir = trimmed.match(/^⟦DLDIR:(\d+)⟧$/);
            if (mDir) {
                const cmd = stagedDirectorCmds.get(Number(mDir[1]));
                if (cmd) {
                    pendingDirCmds.push(cmd);
                    if (cmd.type === 'bg') {
                        applySceneTransition({
                            time: cmd.time || '',
                            location: cmd.location || '',
                            view: cmd.view || '',
                            weather: '',
                            stage: '',
                            ageHint: '',
                            era: cmd.era || '',
                            filter: cmd.filter || '',
                            fromDirectorBg: true,
                        }, true);
                    } else if (cmd.type === 'fx') {
                        pendingFx = cmd.effect || '震动';
                    }
                }
                return true;
            }
            const mSc = trimmed.match(/^⟦DLSCENE:(\d+)⟧$/);
            if (mSc) {
                const sc = stagedScenes.get(Number(mSc[1]));
                if (sc) applySceneTransition(sc, true);
                return true;
            }
            return false;
        };

        const pushBeatWithScene = (beatObj) => {
            const cleanPlain = String(beatObj?.text || '')
                .replace(ANCHOR_STRIP_RX, '')
                .trim();
            if (!cleanPlain || isCodeOrCssNoise(cleanPlain)) return;
            const cleanHtml = String(beatObj?.html || '')
                .replace(ANCHOR_STRIP_RX, '');
            const snapScene = currentScene ? Object.assign({}, currentScene) : null;
            const fxForBeat = pendingFx || '';
            const dirCmdsForBeat = pendingDirCmds.length > 0 ? pendingDirCmds.slice() : [];
            pendingFx = '';
            pendingDirCmds.length = 0;
            beats.push(Object.assign({}, beatObj, {
                text: cleanPlain,
                html: cleanHtml || escapeHtml(cleanPlain),
                scene: snapScene,
                sceneId: currentSceneId,
                sceneBreak: pendingSceneBreak,
                fx: fxForBeat,
                directorCommands: dirCmdsForBeat,
            }));
            pendingSceneBreak = false;
        };

        const flushTrailingDirectorCommands = () => {
            if ((pendingDirCmds.length > 0 || pendingFx) && beats.length > 0) {
                const lastB = beats[beats.length - 1];
                // A trailing exit/cut affects the next turn, never the line still being read.
                pendingDirCmds.length = 0;
                if (pendingFx && !lastB.fx) {
                    lastB.fx = pendingFx;
                    pendingFx = '';
                }
            }
        };

        const tryResolveInlineNarrativeSpeech = (chunkRaw, bubblesRef) => {
            const plainChunk = stripHtmlToPlain(chunkRaw) || String(chunkRaw || '').trim();
            if (!plainChunk) return null;
            const m = INLINE_SPEECH_PREFIX_RE.exec(plainChunk) || INLINE_SPEECH_SUFFIX_RE.exec(plainChunk);
            if (!m) return null;
            const isPrefix = INLINE_SPEECH_PREFIX_RE.test(plainChunk);
            const rawSpCandidate = (isPrefix ? m[1] : m[2]).trim();
            if (!rawSpCandidate || /^(?:他|她|它|我|你|众人|少女|少年|青年|男子|女子|老者|中年人|老师|院长|那人|对方|声音)$/.test(rawSpCandidate)) {
                return null;
            }
            // 仅当说话人是已知原作/AI立绘角色或当前关系表角色时才升级为 talk 拍，避免把修饰短语误判为人名！
            let matchedCanon = '';
            if (assets && typeof assets.findMentionedCharacters === 'function') {
                const hits = assets.findMentionedCharacters(rawSpCandidate, era);
                if (hits.length > 0) {
                    const lastHit = hits[hits.length - 1];
                    const tailDist = rawSpCandidate.length - (lastHit.pos + lastHit.matchedToken.length);
                    if (tailDist <= 8) matchedCanon = lastHit.name;
                }
            }
            if (!matchedCanon && Array.isArray(state?.relationships)) {
                const relHit = state.relationships.find((r) => r?.name && rawSpCandidate.endsWith(r.name));
                if (relHit) matchedCanon = relHit.name;
            }
            if (!matchedCanon) return null;
            const spObj = (bubblesRef && typeof bubblesRef.resolveSpeaker === 'function')
                ? bubblesRef.resolveSpeaker(matchedCanon, state || {})
                : { name: matchedCanon, isUser: false };
            const isUserBeat = Boolean(spObj?.isUser);
            const spName = isUserBeat ? sanitizeUserSpeakerName(spObj?.name || matchedCanon, matchedCanon, state) : (spObj?.name || matchedCanon);
            const html = renderBeatSafeHtml({ type: 'narration', text: chunkRaw }, state);
            return {
                kind: 'talk',
                speaker: spName,
                isUser: isUserBeat,
                speakerMeta: spObj ? { ...spObj, name: spName, displayName: spName, isUser: isUserBeat } : { name: spName, isUser: isUserBeat },
                text: plainChunk,
                html,
            };
        };

        const bubbles = getBubbles();
        if (bubbles && typeof bubbles.parseMessage === 'function') {
            let parts = [];
            try { parts = bubbles.parseMessage(text, state || {}) || []; } catch { parts = []; }
            for (const part of parts) {
                if (!part) continue;
                if (part.type === 'style' && part.css) {
                    const cleanCss = sanitizeMessageCss(part.css);
                    if (cleanCss) styles.push(cleanCss);
                    continue;
                }
                if (part.type === 'scene_header') {
                    const locStr = String(part.location || '').trim();
                    if (consumeAnchorToken(locStr)) continue;
                    const ageM = `${part.time || ''} ${part.stage || ''}`.match(AGE_HINT_EXTRACT_RE);
                    applySceneTransition({
                        time: part.time || '',
                        location: part.location || '',
                        weather: part.weather || '',
                        stage: part.stage || '',
                        ageHint: ageM ? ageM[1] : '',
                        fromDirectorBg: false,
                    }, true);
                    continue;
                }
                if (part.type === 'choices' && Array.isArray(part.items)) {
                    for (const item of part.items) {
                        if (item && item.text) choices.push(item);
                    }
                    continue;
                }
                if (part.type === 'cot') continue;

                if (part.type === 'talk') {
                    const rawSp = part.name || (typeof part.speaker === 'string' ? part.speaker : (part.speaker?.name || part.rawSpeaker || ''));
                    const spObj = (typeof bubbles.resolveSpeaker === 'function' && rawSp)
                        ? bubbles.resolveSpeaker(rawSp, state || {})
                        : (typeof part.speaker === 'object' && part.speaker ? part.speaker : { name: rawSp, isUser: !!part.isUser });
                    const isUserBeat = Boolean(part.isUser || spObj?.isUser || PLACEHOLDER_SPEAKER_NAMES.has(String(rawSp || '').trim()));
                    const rawSpName = String(spObj?.name || rawSp || '').trim();
                    const spName = isUserBeat ? sanitizeUserSpeakerName(rawSpName, rawSp, state) : rawSpName;
                    const rawContent = String(part.text || '').trim();
                    if (!rawContent) continue;
                    const html = renderBeatSafeHtml({ type: 'talk', text: rawContent }, state);
                    const plain = stripHtmlToPlain(html) || rawContent;
                    pushBeatWithScene({
                        kind: 'talk',
                        speaker: spName,
                        isUser: isUserBeat,
                        speakerMeta: spObj ? { ...spObj, name: spName, displayName: spName, isUser: isUserBeat } : { name: spName, isUser: isUserBeat },
                        text: plain,
                        html,
                    });
                    continue;
                }

                if (part.type === 'psych') {
                    const rawSp = part.name || (typeof part.speaker === 'string' ? part.speaker : (part.speaker?.name || part.rawSpeaker || ''));
                    const spObj = (typeof bubbles.resolveSpeaker === 'function' && rawSp)
                        ? bubbles.resolveSpeaker(rawSp, state || {})
                        : (typeof part.speaker === 'object' && part.speaker ? part.speaker : { name: rawSp, isUser: !!part.isUser });
                    const isUserBeat = Boolean(part.isUser || spObj?.isUser || PLACEHOLDER_SPEAKER_NAMES.has(String(rawSp || '').trim()));
                    const rawSpName = String(spObj?.name || rawSp || '').trim();
                    const spName = isUserBeat ? sanitizeUserSpeakerName(rawSpName, rawSp, state) : rawSpName;
                    const rawContent = String(part.thought || part.text || '').trim();
                    if (!rawContent) continue;
                    const html = renderBeatSafeHtml({ type: 'narration', text: rawContent }, state);
                    const plain = stripHtmlToPlain(html) || rawContent;
                    pushBeatWithScene({
                        kind: 'psych',
                        speaker: spName,
                        isUser: isUserBeat,
                        speakerMeta: spObj ? { ...spObj, name: spName, displayName: spName, isUser: isUserBeat } : { name: spName, isUser: isUserBeat },
                        text: plain,
                        html,
                    });
                    continue;
                }

                if (part.type === 'parallel_world') {
                    const rawContent = String(part.text || '').trim();
                    if (!rawContent) continue;
                    const html = renderBeatSafeHtml({ type: 'parallel_world', text: rawContent }, state);
                    const plain = stripHtmlToPlain(html) || rawContent;
                    pushBeatWithScene({
                        kind: 'parallel_world',
                        speaker: '',
                        isUser: false,
                        text: plain,
                        html,
                    });
                    continue;
                }

                if (part.type === 'html_block') {
                    const rawContent = String(part.text || '').trim();
                    if (!rawContent) continue;
                    const html = renderBeatSafeHtml({ type: 'html_block', text: rawContent }, state);
                    const plain = stripHtmlToPlain(html);
                    if (!html.trim()) continue;
                    pushBeatWithScene({
                        kind: 'html_block',
                        speaker: '',
                        isUser: false,
                        text: plain,
                        html,
                    });
                    continue;
                }

                if (part.type === 'narration') {
                    const rawContent = String(part.text || '').trim();
                    if (!rawContent) continue;
                    // 按 ⟦DLDIR:N⟧ / ⟦DLSCENE:N⟧ 锚点切分旁白，保证导演指令精准落在其后的那一拍，绝不提前也不丢失！
                    const segments = rawContent.split(ANCHOR_SPLIT_RX);
                    for (const rawSeg of segments) {
                        const seg = String(rawSeg || '').trim();
                        if (!seg) continue;
                        if (consumeAnchorToken(seg)) continue;
                        const bracketSc = parseBracketSceneLine(stripHtmlToPlain(seg) || seg, currentScene);
                        if (bracketSc) {
                            applySceneTransition(bracketSc, true);
                            continue;
                        }
                        // 兼容模型偶发输出【角色名】“对白”/【角色名】：「对白」而未写花括号的情况，确保说话人与立绘照常精准触发！
                        const quoteTalkM = /^[【\[［]([^】\]］\n]{1,24})[】\]］]\s*[:：]?\s*(?:[“「『"]([\s\S]+?)[”」』"]|[:：]\s*([\s\S]+))$/.exec(seg);
                        if (quoteTalkM && !/^(?:时间|日期|地点|场景|天气|状态|系统|提示|旁白|行动选项|可选行动)$/.test(quoteTalkM[1].trim())) {
                            const rawSp = quoteTalkM[1].trim();
                            const spokenRaw = (quoteTalkM[2] || quoteTalkM[3] || '').trim();
                            if (spokenRaw) {
                                const spObj = (typeof bubbles.resolveSpeaker === 'function')
                                    ? bubbles.resolveSpeaker(rawSp, state || {})
                                    : { name: rawSp, isUser: false };
                                const isUserBeat = Boolean(spObj?.isUser || PLACEHOLDER_SPEAKER_NAMES.has(rawSp));
                                const rawSpName = String(spObj?.name || rawSp).trim();
                                const spName = isUserBeat ? sanitizeUserSpeakerName(rawSpName, rawSp, state) : rawSpName;
                                const html = renderBeatSafeHtml({ type: 'talk', text: spokenRaw }, state);
                                const plain = stripHtmlToPlain(html) || spokenRaw;
                                pushBeatWithScene({
                                    kind: 'talk',
                                    speaker: spName,
                                    isUser: isUserBeat,
                                    speakerMeta: spObj ? { ...spObj, name: spName, displayName: spName, isUser: isUserBeat } : { name: spName, isUser: isUserBeat },
                                    text: plain,
                                    html,
                                });
                                continue;
                            }
                        }
                        const narChunks = splitGalNarrationChunks(seg, 88);
                        for (const chunkRaw of narChunks) {
                            if (consumeAnchorToken(chunkRaw)) continue;
                            const html = renderBeatSafeHtml({ type: 'narration', text: chunkRaw }, state);
                            const plain = stripHtmlToPlain(html) || chunkRaw;
                            if (!plain) continue;
                            const subBracketSc = parseBracketSceneLine(plain, currentScene);
                            if (subBracketSc) {
                                applySceneTransition(subBracketSc, true);
                                continue;
                            }
                            // 当本楼包含显式 [背景:...] 导演指令时，禁用旁白正则猜地名，杜绝误把描写句子当转场！
                            if (!hasDirectorBgTags) {
                                const shifted = detectNarrativeSceneShift(plain, currentScene);
                                if (shifted) {
                                    applySceneTransition(shifted.scene, shifted.hardTransition);
                                }
                            }
                            const inlineTalk = tryResolveInlineNarrativeSpeech(chunkRaw, bubbles);
                            if (inlineTalk) {
                                pushBeatWithScene(inlineTalk);
                                continue;
                            }
                            pushBeatWithScene({
                                kind: 'narration',
                                speaker: '',
                                isUser: false,
                                text: plain,
                                html,
                            });
                        }
                    }
                    continue;
                }
            }
            flushTrailingDirectorCommands();
            if (beats.length > 0 || choices.length > 0) {
                return { isOpening: false, openingHtml: '', scene: beats[0]?.scene || scene || currentScene, styles, choices, beats, hasDirectorCommands: dirAnchorSeq > 0 };
            }
            // 若气泡解析器异常返回 0 拍但剥离后仍有正文，继续落入下方兜底轻量解析，绝不误报“内容为空”
        }

        // 兜底轻量解析（无 DouluoMessageBubbles 时）
        let cleaned = text
            .replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (_, css) => {
                const c = sanitizeMessageCss(css);
                if (c) styles.push(c);
                return '';
            })
            .replace(/<douluo_scene\b([^>]*?)\/?>/gi, (_, attrs) => {
                const pick = (k) => {
                    const m = attrs.match(new RegExp(k + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')', 'i'));
                    return m ? (m[1] || m[2] || '').trim() : '';
                };
                scene = { time: pick('time'), location: pick('location'), weather: pick('weather'), stage: pick('stage') };
                return '';
            })
            .replace(/<Thought>[\s\S]*?<\/Thought>/gi, '')
            .replace(/<UpdateVariable>[\s\S]*?<\/UpdateVariable>/gi, '')
            .replace(/<douluo_choices>([\s\S]*?)<\/douluo_choices>/gi, (_, body) => {
                for (const line of body.split(/\r?\n/)) {
                    const m = line.trim().match(/^(?:\d+[.、)）]|[-*•])\s*(.+)$/);
                    if (m && m[1]) choices.push({ text: m[1].trim() });
                }
                return '';
            });

        for (const rawLine of cleaned.split(/\r?\n/)) {
            const segments = String(rawLine || '').split(ANCHOR_SPLIT_RX);
            for (const rawSeg of segments) {
                const line = String(rawSeg || '').trim();
                if (!line) continue;
                if (consumeAnchorToken(line)) continue;
                const bracketSc = parseBracketSceneLine(line, currentScene);
                if (bracketSc) {
                    applySceneTransition(bracketSc, true);
                    continue;
                }
                const talkMatch = line.match(/^【([^】]{1,24})】\s*(?:[{｛]([\s\S]+?)[}｝]|[：:]\s*([\s\S]+))$/);
                if (talkMatch) {
                    const sp = talkMatch[1].trim();
                    const content = (talkMatch[2] || talkMatch[3] || '').trim();
                    if (content) {
                        pushBeatWithScene({
                            kind: 'talk',
                            speaker: sp,
                            isUser: false,
                            text: stripHtmlToPlain(content) || content,
                            html: renderSafeInlineHtml(content),
                        });
                    }
                    continue;
                }
                const psychMatch = line.match(/^【([^】]{1,24})】\s*[（(]([\s\S]+?)[）)]$/);
                if (psychMatch) {
                    const sp = psychMatch[1].trim();
                    const content = psychMatch[2].trim();
                    if (content) {
                        pushBeatWithScene({
                            kind: 'psych',
                            speaker: sp,
                            isUser: false,
                            text: stripHtmlToPlain(content) || content,
                            html: renderSafeInlineHtml(content),
                        });
                    }
                    continue;
                }
                for (const narChunk of splitGalNarrationChunks(line, 88)) {
                    if (consumeAnchorToken(narChunk)) continue;
                    const plain = stripHtmlToPlain(narChunk) || narChunk;
                    if (!hasDirectorBgTags) {
                        const shifted = detectNarrativeSceneShift(plain, currentScene);
                        if (shifted) {
                            applySceneTransition(shifted.scene, shifted.hardTransition);
                        }
                    }
                    const inlineTalk = tryResolveInlineNarrativeSpeech(narChunk, null);
                    if (inlineTalk) {
                        pushBeatWithScene(inlineTalk);
                        continue;
                    }
                    pushBeatWithScene({
                        kind: 'narration',
                        speaker: '',
                        isUser: false,
                        text: plain,
                        html: renderSafeInlineHtml(narChunk),
                    });
                }
            }
        }
        flushTrailingDirectorCommands();
        return { isOpening: false, openingHtml: '', scene: beats[0]?.scene || scene || currentScene, styles, choices, beats, hasDirectorCommands: dirAnchorSeq > 0 };
    }

    function buildStyles() {
        return `
#${TOGGLE_BTN_ID} {
  position: fixed;
  top: 12px;
  right: 14px;
  z-index: 9998;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 36px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.24);
  background: rgba(15, 21, 34, 0.56);
  color: #f1f5f9;
  font: 600 12.5px/1 "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
  cursor: pointer;
  backdrop-filter: blur(12px) saturate(130%);
  -webkit-backdrop-filter: blur(12px) saturate(130%);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.24);
  transition: transform 0.16s ease, background 0.16s ease, opacity 0.16s ease;
}
#${TOGGLE_BTN_ID}[data-theme="light"] {
  background: rgba(255, 255, 255, 0.76);
  color: #0f172a;
  border-color: rgba(15, 23, 42, 0.14);
  box-shadow: 0 6px 20px rgba(15, 23, 42, 0.10);
}
#${TOGGLE_BTN_ID} svg { width: 15px; height: 15px; flex: none; }
#${TOGGLE_BTN_ID} { touch-action: none; user-select: none; -webkit-user-select: none; cursor: grab; }
#${TOGGLE_BTN_ID}:hover { transform: translateY(-1px); }
#${TOGGLE_BTN_ID}.is-dragging { cursor: grabbing !important; transition: none !important; transform: scale(1.03); opacity: 0.94; }
#${TOGGLE_BTN_ID}.is-hidden { display: none !important; }
#${ROOT_ID} .dl-gal-actor.is-mirrored img { transform: scaleX(-1); }
#${ROOT_ID} .dl-gal-icon-btn { position: relative; }
#${ROOT_ID} .dl-gal-icon-btn.has-update::after {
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
#${ROOT_ID} .dl-gal-w-card,
#${ROOT_ID} .dl-gal-s-section {
  border-radius: 12px;
  border: 1px solid var(--gal-glass-border);
  background: rgba(255, 255, 255, 0.05);
  padding: 11px 12px;
  margin-bottom: 10px;
}
#${ROOT_ID}[data-theme="light"] .dl-gal-w-card,
#${ROOT_ID}[data-theme="light"] .dl-gal-s-section {
  background: rgba(15, 23, 42, 0.04);
}
#${ROOT_ID} .dl-gal-w-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
  font-size: 13px;
  font-weight: 600;
}
#${ROOT_ID} .dl-gal-w-label {
  font-size: 11.5px;
  opacity: 0.72;
  margin: 6px 0 4px;
}
#${ROOT_ID} .dl-gal-w-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
#${ROOT_ID} .dl-gal-w-tag {
  padding: 4px 9px;
  border-radius: 999px;
  border: 1px solid var(--gal-glass-border);
  background: rgba(255, 255, 255, 0.06);
  color: inherit;
  font-size: 11.5px;
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease;
}
#${ROOT_ID} .dl-gal-w-tag:hover { background: rgba(143, 184, 255, 0.20); }
#${ROOT_ID} .dl-gal-w-tag.is-active {
  background: rgba(143, 184, 255, 0.28);
  border-color: rgba(143, 184, 255, 0.75);
  font-weight: 600;
}
#${ROOT_ID} .dl-gal-s-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 0;
  font-size: 12.5px;
}
#${ROOT_ID} .dl-gal-s-title {
  font-size: 12.5px;
  font-weight: 600;
  margin-bottom: 6px;
}
#${ROOT_ID} .dl-gal-s-meta {
  font-size: 11.5px;
  opacity: 0.76;
  line-height: 1.5;
}
#${ROOT_ID} .dl-gal-s-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}
#${ROOT_ID} .dl-gal-s-btn {
  padding: 6px 11px;
  border-radius: 8px;
  border: 1px solid var(--gal-glass-border);
  background: rgba(255, 255, 255, 0.08);
  color: inherit;
  font-size: 12px;
  cursor: pointer;
}
#${ROOT_ID} .dl-gal-s-btn:hover { background: rgba(143, 184, 255, 0.22); }
#${ROOT_ID} .dl-gal-s-btn.is-primary {
  background: rgba(59, 130, 246, 0.34);
  border-color: rgba(147, 197, 253, 0.72);
  font-weight: 600;
}
#${ROOT_ID} .dl-gal-s-input {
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
#${ROOT_ID}[data-theme="light"] .dl-gal-s-input {
  background: rgba(255, 255, 255, 0.72);
}

#${ROOT_ID} {
  --gal-font-scale: 1;
  --gal-glass-bg: linear-gradient(155deg, rgba(24, 30, 44, 0.56) 0%, rgba(15, 20, 32, 0.44) 55%, rgba(18, 24, 38, 0.52) 100%);
  --gal-glass-bg-strong: rgba(18, 23, 35, 0.72);
  --gal-glass-border: rgba(255, 255, 255, 0.22);
  --gal-glass-highlight: rgba(255, 255, 255, 0.30);
  --gal-glass-inner-rim: rgba(255, 255, 255, 0.10);
  --gal-glass-shadow: 0 20px 48px rgba(4, 8, 18, 0.34), 0 4px 14px rgba(4, 8, 18, 0.20);
  --gal-glass-blur: blur(26px) saturate(170%);
  --gal-ink: #f4f7fb;
  --gal-ink-soft: rgba(232, 238, 248, 0.88);
  --gal-ink-muted: rgba(208, 218, 232, 0.72);
  --gal-accent: #e6c88a;
  --gal-chip-bg: rgba(255, 255, 255, 0.10);
  --gal-chip-hover: rgba(255, 255, 255, 0.19);
  --gal-text-shadow: 0 1px 2px rgba(0, 0, 0, 0.44);
  --gal-sheen: linear-gradient(125deg, rgba(255, 255, 255, 0.16) 0%, rgba(255, 255, 255, 0.04) 34%, transparent 62%);

  position: fixed;
  inset: 0;
  width: 100vw;
  height: 100vh;
  height: 100dvh;
  z-index: 9990;
  display: none;
  flex-direction: column;
  background: #12151e;
  color: var(--gal-ink);
  font-family: "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif;
  overflow: hidden;
  user-select: none;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  contain: layout style;
}
#${ROOT_ID} *, #${ROOT_ID} *::before, #${ROOT_ID} *::after {
  -webkit-tap-highlight-color: transparent;
}
#${ROOT_ID} .dl-gal-topbar,
#${ROOT_ID} .dl-gal-inputbar,
#${ROOT_ID} .dl-gal-choices,
#${ROOT_ID} .dl-gal-drawer,
#${ROOT_ID} .dl-gal-opening-layer {
  cursor: default;
}
#${ROOT_ID}[data-theme="light"] {
  /* 冰晶晨雾液态毛玻璃模式（Crystal Liquid Frosted Light）：低透明雾白折射底 + 高饱和毛玻璃 + 高光折射边，与暗色模式一眼区分且完美托起样式美化流光花字 */
  --gal-glass-bg: linear-gradient(155deg, rgba(255, 255, 255, 0.56) 0%, rgba(236, 243, 252, 0.44) 54%, rgba(244, 248, 255, 0.52) 100%);
  --gal-glass-bg-strong: rgba(244, 248, 254, 0.72);
  --gal-glass-border: rgba(255, 255, 255, 0.68);
  --gal-glass-highlight: rgba(255, 255, 255, 0.94);
  --gal-glass-inner-rim: rgba(30, 41, 59, 0.10);
  --gal-glass-shadow: 0 20px 48px rgba(15, 23, 42, 0.16), 0 4px 12px rgba(15, 23, 42, 0.08);
  --gal-glass-blur: blur(28px) saturate(180%);
  --gal-ink: #0f172a;
  --gal-ink-soft: #263449;
  --gal-ink-muted: #475569;
  --gal-accent: #1d4ed8;
  --gal-chip-bg: rgba(255, 255, 255, 0.46);
  --gal-chip-hover: rgba(37, 99, 235, 0.15);
  --gal-text-shadow: 0 1px 1px rgba(255, 255, 255, 0.65);
  --gal-sheen: linear-gradient(125deg, rgba(255, 255, 255, 0.52) 0%, rgba(255, 255, 255, 0.14) 38%, rgba(255, 255, 255, 0.02) 68%);
  background: #e9eef5;
}
#${ROOT_ID}.is-open { display: flex; }

/* Gal 舞台开启时暂停酒馆底层 #chat 的无谓重排与绘制，根治流式输出期间双重排版引起的掉帧卡顿 */
body.dl-gal-stage-active #chat {
  visibility: hidden !important;
  pointer-events: none !important;
  contain: strict;
}

/* 双层背景淡入淡出（避免切景闪烁） */
#${ROOT_ID} .dl-gal-bg-layer {
  position: absolute;
  inset: 0;
  background-size: cover;
  background-position: center;
  background-repeat: no-repeat;
  opacity: 0;
  transition: opacity .26s ease;
  will-change: opacity;
  transform: translateZ(0);
}
#${ROOT_ID} .dl-gal-bg-layer.is-visible { opacity: 1; }
#${ROOT_ID} .dl-gal-bg-layer::after { content:""; position:absolute; inset:0; pointer-events:none; transition:background-color .24s ease; }
#${ROOT_ID} .dl-gal-bg-layer[data-light="夜晚"]::after { background-color:rgba(7,17,58,.48); }
#${ROOT_ID} .dl-gal-bg-layer[data-light="黄昏"]::after { background-color:rgba(179,70,31,.23); }
#${ROOT_ID} .dl-gal-bg-layer[data-light="清晨"]::after { background-color:rgba(230,242,255,.18); }
#${ROOT_ID} .dl-gal-vignette {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    linear-gradient(180deg, rgba(10, 14, 24, 0.24) 0%, transparent 18%, transparent 64%, rgba(10, 14, 24, 0.42) 100%);
}
#${ROOT_ID}[data-theme="light"] .dl-gal-vignette {
  background:
    linear-gradient(180deg, rgba(20, 26, 38, 0.14) 0%, rgba(246, 243, 237, 0.04) 22%, transparent 66%, rgba(20, 26, 38, 0.22) 100%);
}

/* 顶部信息与纯图标工具栏 */
#${ROOT_ID} .dl-gal-topbar {
  position: relative;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: max(10px, env(safe-area-inset-top)) 14px 10px;
  pointer-events: none;
}
#${ROOT_ID} .dl-gal-scene-pill {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: min(56vw, 480px);
  padding: 7px 14px;
  border-radius: 999px;
  background: var(--gal-glass-bg);
  border: 1px solid var(--gal-glass-border);
  box-shadow: inset 0 1px 0 var(--gal-glass-highlight), 0 8px 24px rgba(4, 8, 18, 0.16);
  backdrop-filter: var(--gal-glass-blur);
  -webkit-backdrop-filter: var(--gal-glass-blur);
  color: var(--gal-ink);
  font-size: 12.5px;
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
#${ROOT_ID} .dl-gal-scene-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--gal-accent);
  flex: none;
}
#${ROOT_ID} .dl-gal-tools {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px;
  border-radius: 14px;
  background: var(--gal-glass-bg);
  border: 1px solid var(--gal-glass-border);
  box-shadow: inset 0 1px 0 var(--gal-glass-highlight), 0 8px 24px rgba(4, 8, 18, 0.16);
  backdrop-filter: var(--gal-glass-blur);
  -webkit-backdrop-filter: var(--gal-glass-blur);
}
#${ROOT_ID} .dl-gal-icon-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--gal-ink);
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease, transform 0.12s ease;
}
#${ROOT_ID} .dl-gal-icon-btn svg {
  width: 17px;
  height: 17px;
  pointer-events: none;
}
#${ROOT_ID} .dl-gal-icon-btn:hover {
  background: var(--gal-chip-hover);
}
#${ROOT_ID} .dl-gal-icon-btn:active {
  transform: scale(0.94);
}
#${ROOT_ID} .dl-gal-icon-btn.is-active {
  background: color-mix(in srgb, var(--gal-accent) 26%, transparent);
  color: var(--gal-accent);
}
#${ROOT_ID} .dl-gal-tools-sep {
  width: 1px;
  height: 18px;
  margin: 0 2px;
  background: var(--gal-glass-border);
}

/* 立绘舞台层：持久节点 + 锁死底边高度防跳动 + 双缓冲交叉淡入（零重排、零闪烁） */
#${ROOT_ID} .dl-gal-actors {
  position: absolute;
  inset: 0;
  z-index: 12;
  pointer-events: none;
  overflow: hidden;
  contain: layout style;
}
#${ROOT_ID} .dl-gal-actor {
  position: absolute;
  left: var(--gal-left, 50%);
  bottom: var(--gal-bottom, 1.5vh);
  height: var(--gal-height, clamp(350px, 78vh, 760px));
  width: min(44vw, 520px);
  z-index: 16;
  transform-origin: center bottom;
  transform: translateX(-50%) translateY(14px) scale(calc(var(--gal-scale, 1) * 0.97));
  opacity: 0;
  transition: left .24s ease-out, opacity .2s ease-out, transform .24s ease-out;
}
#${ROOT_ID} .dl-gal-actor.is-entered {
  opacity: 1;
  transform: translateX(-50%) translateY(0) scale(var(--gal-scale, 1));
}
#${ROOT_ID} .dl-gal-actor.is-active {
  z-index: 30;
}
#${ROOT_ID} .dl-gal-actor.is-entered.is-active {
  opacity: 1;
  transform: translateX(-50%) translateY(-4px) scale(calc(var(--gal-scale, 1) * 1.04));
}
#${ROOT_ID} .dl-gal-actor.is-dimmed {
  z-index: 10;
}
#${ROOT_ID} .dl-gal-actor.is-entered.is-dimmed {
  opacity: 0.86;
  transform: translateX(-50%) translateY(4px) scale(calc(var(--gal-scale, 1) * 0.94));
}
#${ROOT_ID} .dl-gal-actor.is-exiting {
  z-index: 8;
  opacity: 0 !important;
  pointer-events: none;
  transition: opacity .18s ease, transform .2s ease;
  transform: translateX(-50%) translateY(12px) scale(calc(var(--gal-scale, 1) * 0.96)) !important;
}
#${ROOT_ID} .dl-gal-actor img {
  position: absolute;
  left: 50%;
  bottom: 0;
  transform: translateX(-50%);
  display: block;
  max-height: 100%;
  max-width: 100%;
  width: auto;
  height: 100%;
  object-fit: contain;
  object-position: center bottom;
  pointer-events: none;
  image-rendering: auto;
  opacity: 0;
  filter: brightness(0.96) saturate(1);
  transition: opacity .2s ease-out;
}
#${ROOT_ID} .dl-gal-actor.is-active img.is-shown {
  filter: brightness(1.05) saturate(1.04);
}
#${ROOT_ID} .dl-gal-actor.is-dimmed img.is-shown {
  filter: brightness(0.42) saturate(0.68) contrast(0.92);
}
#${ROOT_ID} .dl-gal-actor img.is-shown {
  opacity: 1;
}
/* 半身立绘长行程丝滑 S 曲线溶图：从 60% 处开始多阶渐隐羽化，彻底消除透明液态玻璃框背后的生硬横切线 */
#${ROOT_ID} .dl-gal-actor img.is-half-body,
#${ROOT_ID} .dl-gal-actor.is-half-body img {
  -webkit-mask-image: linear-gradient(to bottom, #000 0%, #000 60%, rgba(0, 0, 0, 0.88) 70%, rgba(0, 0, 0, 0.58) 80%, rgba(0, 0, 0, 0.24) 90%, rgba(0, 0, 0, 0.06) 96%, transparent 100%);
  mask-image: linear-gradient(to bottom, #000 0%, #000 60%, rgba(0, 0, 0, 0.88) 70%, rgba(0, 0, 0, 0.58) 80%, rgba(0, 0, 0, 0.24) 90%, rgba(0, 0, 0, 0.06) 96%, transparent 100%);
}
/* 七分身立绘柔光羽化：从 74% 起柔和融入舞台底部，消除大腿/裙摆截断感 */
#${ROOT_ID} .dl-gal-actor img.is-three-quarter,
#${ROOT_ID} .dl-gal-actor.is-three-quarter img {
  -webkit-mask-image: linear-gradient(to bottom, #000 0%, #000 74%, rgba(0, 0, 0, 0.86) 83%, rgba(0, 0, 0, 0.48) 91%, rgba(0, 0, 0, 0.14) 96.5%, transparent 100%);
  mask-image: linear-gradient(to bottom, #000 0%, #000 74%, rgba(0, 0, 0, 0.86) 83%, rgba(0, 0, 0, 0.48) 91%, rgba(0, 0, 0, 0.14) 96.5%, transparent 100%);
}
/* 全身立绘极轻底边柔化：消除鞋底贴边生硬锯齿 */
#${ROOT_ID} .dl-gal-actor img.is-full-body,
#${ROOT_ID} .dl-gal-actor.is-full-body img {
  -webkit-mask-image: linear-gradient(to bottom, #000 0%, #000 90%, rgba(0, 0, 0, 0.62) 96.5%, transparent 100%);
  mask-image: linear-gradient(to bottom, #000 0%, #000 90%, rgba(0, 0, 0, 0.62) 96.5%, transparent 100%);
}

/* 底部清透毛玻璃对话区 */
#${ROOT_ID} .dl-gal-bottom {
  position: relative;
  z-index: 30;
  margin-top: auto;
  padding: 0 24px 18px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  transition: opacity 0.22s ease, transform 0.22s ease;
}
#${ROOT_ID}.is-ui-hidden .dl-gal-bottom,
#${ROOT_ID}.is-ui-hidden .dl-gal-scene-pill,
#${ROOT_ID}.is-ui-hidden .dl-gal-topbar,
#${ROOT_ID}.is-ui-hidden .dl-gal-drawer {
  opacity: 0 !important;
  pointer-events: none !important;
}
#${ROOT_ID}.is-ui-hidden .dl-gal-bottom {
  transform: translateY(14px);
}
#${ROOT_ID}.is-ui-hidden .dl-gal-topbar {
  transform: translateY(-14px);
}
body.dl-gal-ui-hidden #douluo-floating-hud-root,
body.dl-gal-ui-hidden #douluo-floating-hud-root .dl-mascot-wrap {
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
}
#${ROOT_ID} .dl-gal-ui-hidden-hint {
  position: fixed;
  bottom: 16px;
  left: 50%;
  transform: translateX(-50%) translateY(8px);
  z-index: 60;
  padding: 6px 14px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.22);
  background: rgba(15, 21, 34, 0.62);
  color: rgba(241, 245, 249, 0.9);
  font-size: 12px;
  letter-spacing: 0.04em;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.28s ease, transform 0.28s ease;
}
#${ROOT_ID} .dl-gal-ui-hidden-hint.is-shown {
  opacity: 0.9;
  transform: translateX(-50%) translateY(0);
}
/* 镜效层与 GPU 动画（震动 / 微震 / 闪白 / 闪红 / 渐暗 / 柔光 / 呼吸） */
#${ROOT_ID} .dl-gal-fx-overlay {
  position: absolute;
  inset: 0;
  z-index: 25;
  pointer-events: none;
  opacity: 0;
  background: transparent;
  transition: opacity 0.35s ease, background 0.35s ease;
}
@keyframes dlGalFxShake {
  0%, 100% { transform: translate3d(0, 0, 0); }
  12% { transform: translate3d(-11px, 5px, 0); }
  25% { transform: translate3d(10px, -6px, 0); }
  38% { transform: translate3d(-9px, -4px, 0); }
  52% { transform: translate3d(8px, 5px, 0); }
  68% { transform: translate3d(-5px, -3px, 0); }
  84% { transform: translate3d(4px, 2px, 0); }
}
@keyframes dlGalFxMicroShake {
  0%, 100% { transform: translate3d(0, 0, 0); }
  25% { transform: translate3d(-4px, 2px, 0); }
  55% { transform: translate3d(4px, -2px, 0); }
  80% { transform: translate3d(-2px, 1px, 0); }
}
@keyframes dlGalFxFlash {
  0% { opacity: 0.92; background: #ffffff; }
  35% { opacity: 0.65; background: #ffffff; }
  100% { opacity: 0; background: #ffffff; }
}
@keyframes dlGalFxCrimson {
  0% { opacity: 0.72; background: radial-gradient(circle at center, rgba(220, 38, 38, 0.14) 28%, rgba(185, 28, 28, 0.78) 100%); }
  100% { opacity: 0; background: radial-gradient(circle at center, rgba(220, 38, 38, 0) 40%, rgba(185, 28, 28, 0) 100%); }
}
@keyframes dlGalFxBreathe {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.032); }
}
#${ROOT_ID}.dl-gal-fx-shake .dl-gal-bg-layer,
#${ROOT_ID}.dl-gal-fx-shake .dl-gal-actors {
  animation: dlGalFxShake 0.44s cubic-bezier(0.36, 0.07, 0.19, 0.97) both;
}
#${ROOT_ID}.dl-gal-fx-microshake .dl-gal-bg-layer,
#${ROOT_ID}.dl-gal-fx-microshake .dl-gal-actors {
  animation: dlGalFxMicroShake 0.30s ease-out both;
}
#${ROOT_ID}.dl-gal-fx-breathe .dl-gal-bg-layer {
  animation: dlGalFxBreathe 1.6s ease-in-out both;
}
#${ROOT_ID}.dl-gal-fx-flash .dl-gal-fx-overlay {
  animation: dlGalFxFlash 0.56s ease-out both;
}
#${ROOT_ID}.dl-gal-fx-crimson .dl-gal-fx-overlay {
  animation: dlGalFxCrimson 0.65s ease-out both;
}
#${ROOT_ID}.dl-gal-fx-dim .dl-gal-fx-overlay {
  opacity: 1;
  background: rgba(6, 10, 20, 0.46);
}
#${ROOT_ID}.dl-gal-fx-glow .dl-gal-fx-overlay {
  opacity: 1;
  background: radial-gradient(circle at 50% 34%, rgba(255, 240, 205, 0.24) 0%, rgba(255, 215, 150, 0.08) 48%, transparent 78%);
}
/* 融合设置抽屉分段标签 */
#${ROOT_ID} .dl-gal-s-tabs {
  display: grid;
  grid-template-columns: repeat(3,minmax(0,1fr));
  gap: 6px;
  padding: 4px;
  border-radius: 12px;
  border: 1px solid var(--gal-glass-border);
  background: rgba(128, 138, 160, 0.10);
  margin-bottom: 10px;
}
#${ROOT_ID} .dl-gal-s-tab {
  padding: 7px 4px;
  border: 1px solid transparent;
  border-radius: 9px;
  background: transparent;
  color: var(--gal-ink-soft);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}
#${ROOT_ID} .dl-gal-s-tab.is-active {
  background: color-mix(in srgb, var(--gal-accent) 22%, var(--gal-chip-bg));
  border-color: color-mix(in srgb, var(--gal-accent) 55%, transparent);
  color: var(--gal-ink);
}
#${ROOT_ID}.is-opening-mode .dl-gal-bottom {
  opacity: 0;
  pointer-events: none;
  display: none !important;
}

/* 剧情选项胶囊 */
#${ROOT_ID} .dl-gal-choices {
  width: min(920px, 94vw);
  display: none;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}
#${ROOT_ID} .dl-gal-choices.is-visible { display: flex; }
#${ROOT_ID} .dl-gal-choice-card {
  display: inline-flex;
  align-items: stretch;
  border-radius: 999px;
  border: 1px solid var(--gal-glass-border);
  background: var(--gal-glass-bg-strong);
  backdrop-filter: blur(14px) saturate(135%);
  -webkit-backdrop-filter: blur(14px) saturate(135%);
  box-shadow: inset 0 1px 0 var(--gal-glass-highlight), 0 6px 18px rgba(0, 0, 0, 0.18);
  overflow: hidden;
  transition: transform 0.14s ease, background 0.14s ease, border-color 0.14s ease;
}
#${ROOT_ID} .dl-gal-choice-card:hover {
  transform: translateY(-1px);
  border-color: var(--gal-accent);
  background: color-mix(in srgb, var(--gal-accent) 16%, var(--gal-glass-bg-strong));
}
#${ROOT_ID} .dl-gal-choice-btn {
  padding: 8px 13px 8px 15px;
  border: none;
  background: transparent;
  color: var(--gal-ink);
  font-size: calc(13.5px * var(--gal-font-scale));
  cursor: pointer;
  text-align: left;
}
#${ROOT_ID} .dl-gal-choice-send {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 12px 0 10px;
  border: none;
  border-left: 1px solid var(--gal-glass-border);
  background: transparent;
  color: var(--gal-accent);
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease;
}
#${ROOT_ID} .dl-gal-choice-send:hover {
  background: color-mix(in srgb, var(--gal-accent) 24%, transparent);
  color: #fff;
}
#${ROOT_ID} .dl-gal-choice-send svg { width: 14px; height: 14px; }

/* 正文样式美化魂环（与状态栏 .dl-ring-totem 100% 同款星盘 SVG，移除常驻无限旋转/阴影动画避免拖慢毛玻璃帧率） */
#${ROOT_ID} .dl-gal-text .dl-ring-totem {
  display: inline-grid;
  width: 1.6em;
  height: 1.6em;
  place-items: center;
  vertical-align: -0.34em;
  margin-right: 0.24em;
  border-radius: 50%;
  color: var(--ring-ink, #f3d459);
  background: radial-gradient(ellipse, color-mix(in srgb, var(--ring-ink, #f3d459) 14%, transparent) 0%, color-mix(in srgb, var(--ring-ink, #f3d459) 6%, transparent) 52%, transparent 72%);
}
#${ROOT_ID} .dl-gal-text .dl-ring-totem svg {
  width: 100%;
  height: 100%;
  overflow: visible;
  stroke: currentColor;
}
#${ROOT_ID} .dl-gal-text .dl-ring-halo { stroke-width: 5; opacity: 0.22; }
#${ROOT_ID} .dl-gal-text .dl-ring-orbit { transform-origin: 32px 32px; }
#${ROOT_ID} .dl-gal-text .dl-ring-orbit-inner { stroke: var(--ring-inner, #ffffff); opacity: 0.85; }
#${ROOT_ID} .dl-gal-text .dl-ring-star { fill: var(--ring-ink, #f3d459); stroke: var(--ring-inner, #ffffff); stroke-width: 0.5; }
#${ROOT_ID} .dl-gal-text .dl-ring-totem[data-ring-kind="white"] { background: radial-gradient(ellipse, rgba(24,28,40,0.55) 34%, rgba(232,238,248,0.26) 58%, transparent 74%); }
#${ROOT_ID} .dl-gal-text .dl-ring-totem[data-ring-kind="abyss"] { background: radial-gradient(ellipse, #080a12 38%, color-mix(in srgb, var(--ring-ink, #b8a67d) 36%, #191326) 58%, transparent 74%); }
#${ROOT_ID} .dl-gal-text .dl-ring-totem[data-ring-kind="rainbow"] { background: conic-gradient(from 30deg, #ec749555, #e7c45c66, #64d4b566, #7ca6ef66, #ca8dec66, #ec749555); box-shadow: inset 0 0 9px #fff6; }
#${ROOT_ID} .dl-gal-text .dl-ring-totem[data-ring-kind="aurora"] { background: conic-gradient(from 15deg, #ff6ec466, #7873f566, #4adede66, #68f09c66, #ffe16966, #ff6ec466); box-shadow: inset 0 0 10px #b9f6ff88; }

/* 液态毛玻璃对话框（5层光学质感：高饱和模糊折射 + 低透明渐变底 + 镜面高光边 + 斜向光晕层，锁稳紧凑框高） */
#${ROOT_ID} .dl-gal-dialog {
  position: relative;
  width: min(920px, 94vw);
  min-height: 132px;
  max-height: min(27vh, 232px);
  padding: 15px 24px 16px;
  border-radius: 20px;
  background: var(--gal-glass-bg);
  border: 1px solid var(--gal-glass-border);
  box-shadow:
    var(--gal-glass-shadow),
    inset 1px 1px 0 var(--gal-glass-highlight),
    inset 0 0 0 1px var(--gal-glass-inner-rim);
  backdrop-filter: var(--gal-glass-blur);
  -webkit-backdrop-filter: var(--gal-glass-blur);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 6px;
  overflow: hidden;
  isolation: isolate;
  will-change: transform;
  transform: translateZ(0);
  outline: none;
}
#${ROOT_ID} .dl-gal-dialog::before {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: var(--gal-sheen);
  pointer-events: none;
  z-index: 0;
}
#${ROOT_ID} .dl-gal-dialog > * {
  position: relative;
  z-index: 1;
}
#${ROOT_ID} .dl-gal-dialog-head {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 24px;
}
#${ROOT_ID} .dl-gal-dialog-head.is-empty { display: none; }
#${ROOT_ID} .dl-gal-speaker {
  font-size: calc(15px * var(--gal-font-scale));
  font-weight: 700;
  letter-spacing: 0.4px;
  color: var(--gal-speaker-accent, var(--gal-accent));
  text-shadow: var(--gal-text-shadow);
}
#${ROOT_ID}[data-theme="light"] .dl-gal-speaker {
  color: color-mix(in srgb, var(--gal-speaker-accent, var(--gal-accent)) 68%, #0f172a);
}
#${ROOT_ID} .dl-gal-speaker-tag {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  color: var(--gal-ink-soft);
  background: var(--gal-chip-bg);
  border: 1px solid var(--gal-glass-border);
}
#${ROOT_ID} .dl-gal-text {
  font-size: calc(16px * var(--gal-font-scale));
  line-height: 1.78;
  color: var(--gal-ink);
  text-shadow: var(--gal-text-shadow);
  white-space: pre-wrap;
  word-break: break-word;
  overflow-y: auto;
  max-height: min(15.5vh, 134px);
  user-select: text;
}
/* 暗色下保持柔和字影；亮色液态毛玻璃下绝不触碰 background-color（保护 -webkit-background-clip:text 渐变剪裁！），改用 filter: drop-shadow 给样式美化的浅金/白光渐变字加上深墨玉光学柔边，100%还原渐变流光且清晰锐利 */
#${ROOT_ID}:not([data-theme="light"]) .dl-gal-text strong,
#${ROOT_ID}:not([data-theme="light"]) .dl-gal-text em,
#${ROOT_ID}:not([data-theme="light"]) .dl-gal-text b {
  text-shadow: 0 1px 2px rgba(8, 12, 22, 0.42);
}
#${ROOT_ID}[data-theme="light"] .dl-gal-text strong,
#${ROOT_ID}[data-theme="light"] .dl-gal-text b {
  color: #0f172a;
  text-shadow: 0 1px 0 rgba(255, 255, 255, 0.6);
}
#${ROOT_ID}[data-theme="light"] .dl-gal-text em {
  color: #1e293b;
}
#${ROOT_ID}[data-theme="light"] .dl-gal-text span[class]:not(.dl-ring-totem),
#${ROOT_ID}[data-theme="light"] .dl-gal-text span[style*="-webkit-background-clip:text"],
#${ROOT_ID}[data-theme="light"] .dl-gal-text span[style*="background-clip:text"],
#${ROOT_ID}[data-theme="light"] .dl-gal-text span[style*="-webkit-background-clip: text"],
#${ROOT_ID}[data-theme="light"] .dl-gal-text span[style*="background-clip: text"],
#${ROOT_ID}[data-theme="light"] .dl-gal-text span[style*="color:#f" i],
#${ROOT_ID}[data-theme="light"] .dl-gal-text span[style*="color: #f" i],
#${ROOT_ID}[data-theme="light"] .dl-gal-text span[style*="color:#e" i],
#${ROOT_ID}[data-theme="light"] .dl-gal-text span[style*="color: #e" i],
#${ROOT_ID}[data-theme="light"] .dl-gal-text span[style*="color:#fff" i],
#${ROOT_ID}[data-theme="light"] .dl-gal-text span[style*="color: #fff" i],
#${ROOT_ID}[data-theme="light"] .dl-gal-text span[style*="color:white" i] {
  filter: drop-shadow(0 1px 1.5px rgba(15, 23, 42, 0.88)) drop-shadow(0 0 4px rgba(15, 23, 42, 0.56));
}
#${ROOT_ID}[data-theme="light"] .dl-gal-text .dl-ring-totem {
  background-color: rgba(22, 30, 46, 0.82);
  padding: 0;
  border-radius: 50%;
}
#${ROOT_ID} .dl-gal-text.is-psych {
  font-style: italic;
  color: var(--gal-ink-soft);
}
#${ROOT_ID} .dl-gal-text [data-tip] {
  border-bottom: 1px dotted var(--gal-accent);
  cursor: help;
}
#${ROOT_ID} .dl-gal-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: auto;
  padding-top: 4px;
  font-size: 11.5px;
  color: var(--gal-ink-muted);
}
#${ROOT_ID} .dl-gal-next-dot {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--gal-accent);
  font-weight: 600;
}

/* 底部输入条（液态毛玻璃高对比清晰输入，强制覆盖酒馆全局暗色 input 样式） */
#${ROOT_ID} .dl-gal-inputbar {
  width: min(920px, 94vw);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px 7px 16px;
  border-radius: 16px;
  background: rgba(24, 28, 38, 0.68) !important;
  border: 1px solid rgba(255, 255, 255, 0.24) !important;
  box-shadow: inset 1px 1px 0 rgba(255, 255, 255, 0.22), 0 12px 30px rgba(4, 8, 18, 0.28) !important;
  backdrop-filter: var(--gal-glass-blur);
  -webkit-backdrop-filter: var(--gal-glass-blur);
}
#${ROOT_ID}[data-theme="light"] .dl-gal-inputbar {
  background: rgba(255, 255, 255, 0.62) !important;
  border: 1px solid rgba(255, 255, 255, 0.78) !important;
  box-shadow: inset 1px 1px 0 rgba(255, 255, 255, 0.96), 0 10px 28px rgba(15, 23, 42, 0.14) !important;
}
#${ROOT_ID}.is-hud-dragging .dl-gal-opening-frame {
  pointer-events: none !important;
}
#${ROOT_ID} .dl-gal-inputbar input,
#${ROOT_ID} .dl-gal-inputbar textarea {
  flex: 1;
  min-width: 0;
  background: transparent !important;
  background-color: transparent !important;
  border: 0 !important;
  box-shadow: none !important;
  outline: none !important;
  resize: none !important;
  overflow-y: auto;
  min-height: 24px;
  max-height: 112px;
  color: #FFFFFF !important;
  -webkit-text-fill-color: #FFFFFF !important;
  caret-color: #93C5FD !important;
  font-family: var(--gal-font-ui);
  font-size: 14.5px !important;
  font-weight: 500;
  line-height: 1.5;
  padding: 6px 0 !important;
}
#${ROOT_ID}[data-theme="light"] .dl-gal-inputbar input,
#${ROOT_ID}[data-theme="light"] .dl-gal-inputbar textarea {
  color: #0F172A !important;
  -webkit-text-fill-color: #0F172A !important;
  caret-color: #2563EB !important;
}
#${ROOT_ID} .dl-gal-inputbar input::placeholder,
#${ROOT_ID} .dl-gal-inputbar textarea::placeholder {
  color: rgba(241, 245, 249, 0.78) !important;
  -webkit-text-fill-color: rgba(241, 245, 249, 0.78) !important;
  opacity: 1 !important;
}
#${ROOT_ID}[data-theme="light"] .dl-gal-inputbar input::placeholder,
#${ROOT_ID}[data-theme="light"] .dl-gal-inputbar textarea::placeholder {
  color: rgba(71, 85, 105, 0.76) !important;
  -webkit-text-fill-color: rgba(71, 85, 105, 0.76) !important;
  opacity: 1 !important;
}
#${ROOT_ID} .dl-gal-reroll-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 34px;
  flex: none;
  border-radius: 10px;
  border: 1px solid var(--gal-glass-border) !important;
  background: var(--gal-chip-bg) !important;
  color: var(--gal-ink) !important;
  cursor: pointer;
  transition: background 0.15s ease, transform 0.12s ease, border-color 0.15s ease;
}
#${ROOT_ID} .dl-gal-reroll-btn svg { width: 16px; height: 16px; }
#${ROOT_ID} .dl-gal-reroll-btn:hover:not(:disabled) {
  background: var(--gal-chip-hover) !important;
  border-color: var(--gal-accent) !important;
  transform: translateY(-1px);
}
#${ROOT_ID} .dl-gal-reroll-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
#${ROOT_ID} .dl-gal-send-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 34px;
  flex: none;
  border-radius: 10px;
  border: 1px solid rgba(147, 197, 253, 0.55) !important;
  background: rgba(37, 99, 235, 0.9) !important;
  color: #FFFFFF !important;
  cursor: pointer;
  transition: background 0.15s ease, transform 0.12s ease;
}
#${ROOT_ID} .dl-gal-send-btn svg { width: 16px; height: 16px; }
#${ROOT_ID} .dl-gal-send-btn:hover { background: #1D4ED8 !important; transform: translateY(-1px); }
#${ROOT_ID} .dl-gal-send-btn.is-generating {
  background: rgba(220, 38, 38, 0.92) !important;
  border-color: rgba(252, 165, 165, 0.72) !important;
}
#${ROOT_ID} .dl-gal-send-btn.is-generating:hover {
  background: #B91C1C !important;
}

/* 内置完整开局前端层（全屏无遮罩直透高清 Gal 舞台背景，零断层、零功能删减） */
#${ROOT_ID} .dl-gal-opening-layer {
  position: absolute;
  inset: max(54px, calc(env(safe-area-inset-top) + 46px)) 0 0 0;
  z-index: 38;
  display: none;
  flex-direction: column;
  border-radius: 0;
  overflow-x: hidden;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  background: transparent !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  border: 0;
  box-shadow: none;
  pointer-events: auto;
}
#${ROOT_ID}[data-theme="light"] .dl-gal-opening-layer {
  background: transparent !important;
}
#${ROOT_ID}.is-opening-mode .dl-gal-opening-layer { display: flex; }
#${ROOT_ID}.is-hud-dragging .dl-gal-opening-frame { pointer-events: none !important; }
#${ROOT_ID} .dl-gal-opening-frame {
  width: 100% !important;
  height: 100% !important;
  min-height: 0 !important;
  max-height: 100% !important;
  flex: 1 1 auto;
  border: 0;
  background: transparent !important;
  color-scheme: normal;
  display: block;
  pointer-events: auto;
}
#${ROOT_ID} .dl-gal-opening-empty {
  margin: auto;
  padding: 24px;
  text-align: center;
  color: var(--gal-ink-soft);
  font-size: 14px;
  line-height: 1.7;
}

/* 回顾与换景抽屉（清透毛玻璃） */
#${ROOT_ID} .dl-gal-drawer {
  position: absolute;
  top: 60px;
  right: 16px;
  bottom: 18px;
  width: min(420px, 92vw);
  z-index: 45;
  display: none;
  flex-direction: column;
  border-radius: 18px;
  background: var(--gal-glass-bg-strong);
  border: 1px solid var(--gal-glass-border);
  box-shadow: var(--gal-glass-shadow);
  backdrop-filter: blur(16px) saturate(140%);
  -webkit-backdrop-filter: blur(16px) saturate(140%);
  overflow: hidden;
}
#${ROOT_ID} .dl-gal-drawer.is-open { display: flex; }
#${ROOT_ID} .dl-gal-drawer.is-open { animation:dl-gal-drawer-in .15s ease-out; }
@keyframes dl-gal-drawer-in { from {opacity:0;transform:translateX(8px)} }
#${ROOT_ID} .dl-gal-drawer-body { overscroll-behavior:contain; scrollbar-gutter:stable; }
#${ROOT_ID} .dl-gal-drawer-body > * { flex-shrink:0; min-width:0; }
#${ROOT_ID} .dl-gal-result-list { display:grid; gap:8px; grid-template-columns:minmax(0,1fr); }
#${ROOT_ID} .dl-gal-bg-search { position:sticky; top:0; z-index:2; box-sizing:border-box; min-height:40px; font-size:15px; background:color-mix(in srgb,var(--gal-ink) 7%,var(--gal-glass-bg-strong)); }
#${ROOT_ID} :is(button, input, select, textarea, [data-log-idx]) { touch-action:manipulation; }
#${ROOT_ID} :is(input, button, select, textarea):focus-visible { outline:2px solid var(--gal-accent); outline-offset:1px; }
#${ROOT_ID} button:active:not(:disabled) { opacity:.74; }
#${ROOT_ID} .dl-gal-drawer .dl-gal-w-tag { min-height:32px; font-size:13px; }
#${ROOT_ID} .dl-portrait { display:grid; gap:13px; font-size:13px; line-height:1.4; }
#${ROOT_ID} .dl-portrait :is(label,button,section,input,select,div) { min-width:0; box-sizing:border-box; }
#${ROOT_ID} .dl-portrait [hidden] { display:none !important; }
#${ROOT_ID} .dl-portrait-top, #${ROOT_ID} .dl-portrait-actions { display:flex; align-items:center; justify-content:space-between; gap:8px; }
#${ROOT_ID} .dl-portrait-top strong { font-size:16px; overflow-wrap:anywhere; }
#${ROOT_ID} .dl-portrait-top label { display:flex; align-items:center; gap:7px; flex-shrink:0; cursor:pointer; min-height:36px; }
#${ROOT_ID} .dl-portrait input[type=checkbox] { width:18px; height:18px; margin:0; accent-color:var(--gal-accent); }
#${ROOT_ID} .dl-portrait-layout { display:grid; grid-template-columns:minmax(0,1fr) minmax(153px,45%); gap:14px; }
#${ROOT_ID} .dl-portrait-preview { position:relative; display:grid; place-items:center; overflow:hidden; border:1px solid var(--gal-glass-border); border-radius:14px; background:radial-gradient(ellipse at 50% 37%,rgba(144,177,218,.28),transparent 78%),var(--gal-chip-bg); }
#${ROOT_ID} .dl-portrait-preview img { position:absolute; top:0; left:0; width:100%; height:calc(100% - 30px); object-fit:contain; }
#${ROOT_ID} .dl-portrait-preview small { position:absolute; bottom:0; width:100%; text-align:center; padding:8px 0; color:var(--gal-accent); background:var(--gal-chip-bg); font-size:12px; }
#${ROOT_ID} .dl-portrait-preview span { opacity:.75; padding:6px; text-align:center; }
#${ROOT_ID} .dl-portrait-groups, #${ROOT_ID} .dl-portrait-tools { display:grid; gap:10px; }
#${ROOT_ID} .dl-portrait-groups strong { font-weight:500; opacity:.8; font-size:12px; }
#${ROOT_ID} .dl-portrait-choices { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:4px; margin-top:4px; }
#${ROOT_ID} .dl-portrait-choices :only-child { grid-column:1/-1; }
#${ROOT_ID} .dl-portrait .dl-gal-us-mini-btn, #${ROOT_ID} .dl-portrait .dl-gal-us-select, #${ROOT_ID} .dl-portrait .dl-gal-us-input { min-height:35px; padding:6px 8px; font-size:13px; margin:0; }
#${ROOT_ID} .dl-portrait .dl-portrait-choices button.dl-gal-us-mini-btn { padding-inline:2px; }
#${ROOT_ID} .dl-portrait :is(button[aria-pressed=true],[data-us-upload]) { background:color-mix(in srgb,var(--gal-accent) 18%,transparent); border-color:var(--gal-accent); color:var(--gal-accent); }
#${ROOT_ID} .dl-portrait .has-image::after { content:""; display:inline-block; width:5px; height:5px; border-radius:50%; margin:0 0 2px 4px; background:currentColor; }
#${ROOT_ID} .dl-portrait button:disabled { opacity:.4; cursor:default; }
#${ROOT_ID} .dl-portrait-actions strong { flex:1; font-size:14px; }
#${ROOT_ID} .dl-portrait-actions label, #${ROOT_ID} .dl-portrait-actions input { flex:1; }
#${ROOT_ID} .dl-portrait label select { display:block; width:100%; margin-top:4px !important; }
#${ROOT_ID} .dl-portrait-tools { padding:10px; border-radius:12px; background:var(--gal-chip-bg); }
#${ROOT_ID} .dl-portrait [role=status] { color:var(--gal-accent); overflow-wrap:anywhere; }
#${ROOT_ID} .dl-portrait [role=status]:empty { display:none; }
@media(min-width:780px) { #${ROOT_ID} .dl-gal-drawer:has(.dl-portrait) { width:min(508px,92vw); } }
@media(pointer:coarse) {
  #${ROOT_ID} .dl-gal-drawer :is(.dl-gal-w-tag,.dl-gal-us-mini-btn,.dl-gal-s-tab,.dl-gal-bg-item,.dl-gal-us-select) { min-height:40px; }
  #${ROOT_ID} .dl-gal-drawer :is(.dl-gal-bg-search,.dl-gal-us-input) { font-size:16px; }
}
@media(prefers-reduced-motion:reduce) {
  #${ROOT_ID} *, #${ROOT_ID} *::before, #${ROOT_ID} *::after { animation:none !important; transition-duration:0s !important; }
}
#${ROOT_ID} .dl-gal-drawer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px;
  border-bottom: 1px solid var(--gal-glass-border);
  font-size: 13.5px;
  font-weight: 700;
  color: var(--gal-ink);
}
#${ROOT_ID} .dl-gal-drawer-body {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
#${ROOT_ID} .dl-gal-log-item {
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--gal-chip-bg);
  border: 1px solid var(--gal-glass-border);
  cursor: pointer;
  font-size: 13px;
  line-height: 1.65;
  color: var(--gal-ink);
}
#${ROOT_ID} .dl-gal-log-item.is-current {
  border-color: var(--gal-accent);
  background: color-mix(in srgb, var(--gal-accent) 14%, var(--gal-chip-bg));
}
#${ROOT_ID} .dl-gal-log-sp {
  font-weight: 700;
  color: var(--gal-accent);
  margin-right: 6px;
}
#${ROOT_ID} .dl-gal-bg-search {
  width: 100%;
  padding: 8px 11px;
  border-radius: 10px;
  border: 1px solid var(--gal-glass-border);
  background: var(--gal-chip-bg);
  color: var(--gal-ink);
  font-size: 12.5px;
  outline: none;
  margin-bottom: 6px;
}
#${ROOT_ID} .dl-gal-bg-item {
  padding: 8px 11px;
  border-radius: 10px;
  border: 1px solid var(--gal-glass-border);
  background: var(--gal-chip-bg);
  color: var(--gal-ink);
  font-size: 12.5px;
  cursor: pointer;
  text-align: left;
  transition: background 0.14s ease, border-color 0.14s ease;
}
#${ROOT_ID} .dl-gal-bg-item:hover {
  border-color: var(--gal-accent);
  background: var(--gal-chip-hover);
}
#${ROOT_ID} .dl-gal-us-card {
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--gal-glass-border);
  background: var(--gal-chip-bg);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
#${ROOT_ID} .dl-gal-us-title {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--gal-accent);
}
#${ROOT_ID} .dl-gal-us-hint {
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--gal-ink-soft);
}
#${ROOT_ID} .dl-gal-us-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12.5px;
  color: var(--gal-ink);
}
#${ROOT_ID} .dl-gal-us-select,
#${ROOT_ID} .dl-gal-us-input {
  width: 100%;
  padding: 7px 10px;
  border-radius: 9px;
  border: 1px solid var(--gal-glass-border);
  background: var(--gal-chip-bg);
  color: var(--gal-ink);
  font-size: 12px;
  outline: none;
}
#${ROOT_ID} .dl-gal-us-slot {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 8px 9px;
  border-radius: 10px;
  border: 1px solid var(--gal-glass-border);
  background: rgba(128, 138, 160, 0.06);
}
#${ROOT_ID} .dl-gal-us-slot-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 12px;
  color: var(--gal-ink);
}
#${ROOT_ID} .dl-gal-us-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}
#${ROOT_ID} .dl-gal-us-mini-btn {
  padding: 4px 8px;
  border-radius: 7px;
  border: 1px solid var(--gal-glass-border);
  background: var(--gal-chip-bg);
  color: var(--gal-ink);
  font-size: 11px;
  cursor: pointer;
  white-space: nowrap;
}
#${ROOT_ID} .dl-gal-us-mini-btn:hover {
  border-color: var(--gal-accent);
  background: var(--gal-chip-hover);
}
#${ROOT_ID} .dl-gal-us-thumb {
  width: 34px;
  height: 34px;
  border-radius: 7px;
  object-fit: cover;
  object-position: top center;
  border: 1px solid var(--gal-glass-border);
  background: rgba(0, 0, 0, 0.12);
}

/* data-tip 悬浮提示 */
#${ROOT_ID} .dl-gal-tip-pop {
  position: fixed;
  z-index: 10020;
  max-width: 280px;
  padding: 7px 11px;
  border-radius: 10px;
  background: var(--gal-glass-bg-strong);
  border: 1px solid var(--gal-glass-border);
  color: var(--gal-ink);
  font-size: 12px;
  line-height: 1.5;
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);
  pointer-events: none;
  display: none;
}

/* v3.0 兼顾 2.8.1 悬浮状态栏暗色模式高对比度兜底（不改 2.8.1 源码，彻底解决暗色下深色字看不清） */
#douluo-floating-hud-root[data-theme="dark"] {
  --dl-ink-1: #F8FAFC !important;
  --dl-ink-2: #E2E8F0 !important;
  --dl-ink-3: #CBD5E1 !important;
  --dl-input-bg: #1E293B !important;
  --dl-input-border: rgba(203, 213, 225, 0.45) !important;
}
#douluo-floating-hud-root[data-theme="dark"] .dl-panel,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel p,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel li,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel div,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel td,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel th,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel label,
#douluo-floating-hud-root[data-theme="dark"] .dl-modal-card:not(.dl-music-modal) {
  color: #F1F5F9 !important;
}
#douluo-floating-hud-root[data-theme="dark"] .dl-panel strong,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel b,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel h1,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel h2,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel h3,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel h4,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel .dl-kv-v,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel .dl-stat-val,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel .dl-item-title,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel .dl-card-title {
  color: #FFFFFF !important;
}
#douluo-floating-hud-root[data-theme="dark"] .dl-panel small,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel .dl-muted,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel .dl-sub,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel .dl-meta,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel .dl-desc,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel .dl-note,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel .dl-kv-k,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel .dl-hint {
  color: #CBD5E1 !important;
}
#douluo-floating-hud-root[data-theme="dark"] .dl-panel a,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel .dl-accent,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel .dl-link {
  color: #93C5FD !important;
}
#douluo-floating-hud-root[data-theme="dark"] .dl-panel .dl-tag,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel .dl-chip,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel .dl-badge,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel .dl-pill {
  color: #F1F5F9 !important;
  background: rgba(148, 163, 184, 0.2) !important;
  border-color: rgba(148, 163, 184, 0.36) !important;
}
#douluo-floating-hud-root[data-theme="dark"] .dl-panel .dl-pill.is-active,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel .dl-tab.is-active {
  background: #2563EB !important;
  color: #FFFFFF !important;
  border-color: #60A5FA !important;
}
#douluo-floating-hud-root[data-theme="dark"] .dl-panel input,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel select,
#douluo-floating-hud-root[data-theme="dark"] .dl-panel textarea {
  background: #1E293B !important;
  color: #FFFFFF !important;
  -webkit-text-fill-color: #FFFFFF !important;
  border-color: rgba(203, 213, 225, 0.45) !important;
}
#douluo-floating-hud-root[data-theme="dark"] .dl-panel button:not(.is-active):not(.dl-btn-primary) {
  color: #F8FAFC !important;
}
#douluo-floating-hud-root[data-theme="dark"] [style*="color:#090F1C"],
#douluo-floating-hud-root[data-theme="dark"] [style*="color: #090F1C"],
#douluo-floating-hud-root[data-theme="dark"] [style*="color:#0F172A"],
#douluo-floating-hud-root[data-theme="dark"] [style*="color: #0F172A"],
#douluo-floating-hud-root[data-theme="dark"] [style*="color:#1E293B"],
#douluo-floating-hud-root[data-theme="dark"] [style*="color: #1E293B"],
#douluo-floating-hud-root[data-theme="dark"] [style*="color:#0B1220"],
#douluo-floating-hud-root[data-theme="dark"] [style*="color: #0B1220"] {
  color: #F8FAFC !important;
}
#douluo-floating-hud-root[data-theme="dark"] [style*="color:#334155"],
#douluo-floating-hud-root[data-theme="dark"] [style*="color: #334155"],
#douluo-floating-hud-root[data-theme="dark"] [style*="color:#475569"],
#douluo-floating-hud-root[data-theme="dark"] [style*="color: #475569"],
#douluo-floating-hud-root[data-theme="dark"] [style*="color:#64748B"],
#douluo-floating-hud-root[data-theme="dark"] [style*="color: #64748B"] {
  color: #CBD5E1 !important;
}
#douluo-floating-hud-root[data-theme="dark"] [style*="color:#1E40AF"],
#douluo-floating-hud-root[data-theme="dark"] [style*="color: #1E40AF"] {
  color: #93C5FD !important;
}
#douluo-floating-hud-root[data-theme="dark"] [style*="color:#166534"],
#douluo-floating-hud-root[data-theme="dark"] [style*="color: #166534"] {
  color: #86EFAC !important;
}

@media (max-width: 720px) {
  #${ROOT_ID} .dl-gal-topbar { padding: max(8px, env(safe-area-inset-top)) 10px 8px; gap: 6px; }
  #${ROOT_ID} .dl-gal-scene-pill { max-width: 38vw; padding: 6px 10px; font-size: 11.5px; }
  #${ROOT_ID} .dl-gal-tools { max-width: 58vw; overflow-x: auto; scrollbar-width: none; -webkit-overflow-scrolling: touch; gap: 2px; padding: 3px; }
  #${ROOT_ID} .dl-gal-tools::-webkit-scrollbar { display: none; }
  #${ROOT_ID} .dl-gal-icon-btn { width: 30px; height: 30px; flex: none; }
  #${ROOT_ID} .dl-gal-icon-btn svg { width: 15px; height: 15px; }
  #${ROOT_ID} .dl-gal-actors { bottom: 0; }
  #${ROOT_ID} .dl-gal-actor { height: min(56vh, 460px) !important; max-width: 82vw; }
  #${ROOT_ID} .dl-gal-bottom { padding: 0 8px max(10px, env(safe-area-inset-bottom)); gap: 7px; }
  #${ROOT_ID} .dl-gal-dialog { width: 96vw; min-height: 118px; padding: 12px 14px 13px; border-radius: 15px; }
  #${ROOT_ID} .dl-gal-dialog-text { max-height: 24vh; }
  #${ROOT_ID} .dl-gal-inputbar { width: 96vw; padding: 6px 8px; }
  #${ROOT_ID} .dl-gal-inputbar input, #${ROOT_ID} .dl-gal-inputbar textarea { font-size: 16px !important; }
  #${ROOT_ID} .dl-gal-opening-layer { inset: max(50px, calc(env(safe-area-inset-top) + 42px)) 0 0 0; border-radius: 0; }
  #${ROOT_ID} .dl-gal-drawer { top: 54px; right: 8px; left: 8px; width: auto; bottom: 10px; }
}

/* Only the stage changes direction. Background layers remain full bleed. */
body.dl-gal-stage-active :is(#top-bar,#top-settings-holder,#form_sheld,#send_form) {
  visibility: hidden !important;
  pointer-events: none !important;
}
#${ROOT_ID} .dl-gal-direction { margin: 8px 0; gap: 3px; }
#${ROOT_ID} .dl-gal-direction button { min-width:0; min-height:38px; padding:5px 1px; font-size:12px; }
#${ROOT_ID} .dl-gal-direction button[aria-pressed=true] {
  color:var(--gal-ink);
  background:color-mix(in srgb,var(--gal-accent) 22%,var(--gal-chip-bg));
  border-color:color-mix(in srgb,var(--gal-accent) 55%,transparent);
}
#${ROOT_ID} .dl-gal-screen-title { display:flex; justify-content:space-between; gap:6px; align-items:center; }
#${ROOT_ID} [data-gal-fullscreen][hidden] { display:none !important; }
#${ROOT_ID} [data-s-screen] { min-height:32px; padding:4px 10px; }
#${ROOT_ID} [data-gal-screen-note] { line-height:1.5; }
#${ROOT_ID} [data-gal-fullscreen] svg { fill:none; stroke:currentColor; stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round; }
#${ROOT_ID} [data-gal-fullscreen][aria-pressed=true] .gal-expand,
#${ROOT_ID} [data-gal-fullscreen][aria-pressed=false] .gal-fold { display:none; }

#${ROOT_ID}.is-mobile-portrait,
#${ROOT_ID}.is-mobile-native-landscape {
  --edge-t: env(safe-area-inset-top,0px);
  --edge-r: env(safe-area-inset-right,0px);
  --edge-b: env(safe-area-inset-bottom,0px);
  --edge-l: env(safe-area-inset-left,0px);
  --gt:var(--edge-t); --gr:var(--edge-r); --gb:var(--edge-b); --gl:var(--edge-l);
  --gw:var(--gal-view-w); --gh:var(--gal-view-h);
  --bar:calc(50px + var(--gt));
  --read-size:clamp(13px,calc(var(--gw) * .037),15px);
  --ctrl:clamp(34px,calc(var(--gw) * .096),40px);
  position:fixed !important;
  inset:var(--gal-view-y) auto auto var(--gal-view-x) !important;
  width:var(--gw) !important; height:var(--gh) !important;
  max-width:none !important; max-height:none !important;
  margin:0 !important; padding:0 !important; border:0 !important;
  z-index:2147483000 !important;
  overflow:hidden !important; border-radius:0 !important;
  transform-origin:0 0; transform:none;
  overscroll-behavior:contain;
  -webkit-text-size-adjust:100%; text-size-adjust:100%;
}
#${ROOT_ID}.is-mobile-native-landscape {
  --bar:calc(46px + var(--gt));
  --read-size:clamp(12.5px,calc(10px + var(--gh) * .009),14px);
  --ctrl:clamp(33px,calc(var(--gh) * .094),38px);
}
#${ROOT_ID}[data-gal-rotation="90"] {
  transform:translateX(var(--gh)) rotate(90deg) !important;
  --gt:var(--edge-r); --gr:var(--edge-b); --gb:var(--edge-l); --gl:var(--edge-t);
}
#${ROOT_ID}[data-gal-rotation="-90"] {
  transform:translateY(var(--gw)) rotate(-90deg) !important;
  --gt:var(--edge-l); --gr:var(--edge-t); --gb:var(--edge-r); --gl:var(--edge-b);
}
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) :is(.dl-gal-topbar,.dl-gal-bottom,.dl-gal-choices,.dl-gal-dialog,.dl-gal-inputbar,.dl-gal-tools,.dl-gal-icon-btn,.dl-gal-drawer,.dl-gal-scene-pill) {
  box-sizing:border-box; min-width:0;
}
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-topbar {
  flex:0 0 auto; gap:5px;
  padding:calc(var(--gt) + 5px) calc(var(--gr) + 8px) 3px calc(var(--gl) + 8px);
}
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-scene-pill { max-width:34%; padding:5px 8px; font-size:11px; gap:5px; }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-scene-pill [data-gal-scene-text] { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-tools {
  flex:0 1 auto; max-width:68%; gap:1px; padding:2px; border-radius:12px;
  overflow-x:auto; scrollbar-width:none; overscroll-behavior-x:contain; touch-action:pan-x;
}
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-tools::-webkit-scrollbar { display:none; }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-icon-btn { height:var(--ctrl); width:var(--ctrl); flex:none; padding:0; }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-icon-btn svg { width:16px; height:16px; }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) [data-gal-exit] { order:-4; }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) [data-gal-settings] { order:-3; }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-tools [data-gal-fullscreen] { order:-2; }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-bottom {
  gap:5px; min-height:0;
  padding:0 calc(var(--gr) + 8px) calc(var(--gb) + 7px) calc(var(--gl) + 8px);
}
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) :is(.dl-gal-dialog,.dl-gal-inputbar,.dl-gal-choices) {
  width:100%; max-width:760px; min-width:0;
}
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-dialog {
  min-height:min(106px,calc(var(--gh) * .20)); max-height:calc(var(--gh) * .32);
  padding:10px 12px; gap:4px; border-radius:15px;
}
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-dialog-head { margin:0; gap:6px; min-height:0; }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-speaker { font-size:calc((var(--read-size) + 1px) * var(--gal-font-scale)); overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-text {
  font-size:max(12px,calc(var(--read-size) * var(--gal-font-scale))); line-height:1.63;
  max-height:none; min-height:0; overflow:auto; overscroll-behavior:contain;
}
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-footer { font-size:10px; margin:0; line-height:1.25; }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-choices { gap:5px; max-height:clamp(36px,calc(var(--gh) * .25),154px); overflow:auto; overscroll-behavior:contain; }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-choice-card { max-width:100%; min-width:0; flex-shrink:0; border-radius:16px; }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-choice-btn { font-size:calc(12.5px * var(--gal-font-scale)); padding:6px 10px; min-height:34px; min-width:0; white-space:normal; overflow-wrap:anywhere; }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-choice-send { min-width:36px; flex:none; padding:0 8px; }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-inputbar { flex:none; padding:4px 7px; gap:5px; border-radius:13px; }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-inputbar textarea {
  font-size:14px !important; line-height:1.4; padding:3px 4px !important; min-height:24px;
  max-height:clamp(36px,calc(var(--gh) * .16),90px); box-sizing:border-box;
}
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) :is(.dl-gal-send-btn,.dl-gal-reroll-btn) { width:var(--ctrl); height:var(--ctrl); min-width:0; padding:0; flex:none; }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-actors { inset:var(--gt) var(--gr) 0 var(--gl); }
#${ROOT_ID}.is-mobile-portrait .dl-gal-actors { top:var(--bar); bottom:calc(var(--gh) * .16); }
#${ROOT_ID}.is-mobile-portrait .dl-gal-actor {
  height:min(calc(var(--gh) * .64),520px) !important; max-height:100%;
  width:min(90%,440px); max-width:90%; bottom:0 !important;
}
#${ROOT_ID}.is-mobile-portrait .dl-gal-actor.is-half-body { height:min(calc(var(--gh) * .58),460px) !important; }
#${ROOT_ID}.is-mobile-native-landscape .dl-gal-actor {
  height:86% !important; max-height:88%; width:44%; max-width:44%; bottom:0 !important;
}
#${ROOT_ID}.is-mobile-native-landscape .dl-gal-actor.is-half-body { height:78% !important; bottom:4% !important; }
#${ROOT_ID}.is-mobile-native-landscape .dl-gal-bottom { gap:4px; padding-bottom:calc(var(--gb) + 5px); }
#${ROOT_ID}.is-mobile-native-landscape .dl-gal-dialog {
  padding:7px 12px; gap:3px; border-radius:12px; min-height:min(86px,calc(var(--gh) * .24)); max-height:calc(var(--gh) * .35);
}
#${ROOT_ID}.is-mobile-native-landscape .dl-gal-text { line-height:1.5; }
#${ROOT_ID}.is-mobile-native-landscape .dl-gal-inputbar { padding:3px 6px; border-radius:11px; }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-drawer {
  inset:calc(var(--bar) + 6px) calc(var(--gr) + 8px) calc(var(--gb) + 7px) calc(var(--gl) + 8px);
  width:auto; max-width:none; border-radius:14px;
}
#${ROOT_ID}.is-mobile-native-landscape .dl-gal-drawer {
  left:auto; width:min(420px,calc(var(--gw) - var(--gl) - var(--gr) - 16px),max(320px,calc(var(--gw) * .55)));
}
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-drawer-head { padding:4px 10px; font-size:13px; }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-drawer-body { padding:8px; min-height:0; font-size:13px; scrollbar-gutter:auto; overflow-anchor:none; }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-s-tabs { gap:2px; padding:3px; margin-bottom:7px; }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-s-tab { font-size:12px; min-height:36px; padding:4px 1px; }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-s-section { padding:8px; margin-bottom:7px; }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-s-row { font-size:12px; }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-opening-layer { inset:calc(var(--bar) + 4px) var(--gr) var(--gb) var(--gl); }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) .dl-gal-tip-pop { max-width:calc(var(--gw) - var(--gr) - var(--gl) - 20px); }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape).is-gal-compact .dl-gal-footer { display:none; }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape).is-gal-compact .dl-gal-dialog { padding:4px 9px; min-height:0; max-height:calc(var(--gh) * .4); }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape).is-gal-compact:has(.dl-gal-inputbar:focus-within) :is(.dl-gal-topbar,.dl-gal-choices) { display:none; }
#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape).is-gal-compact .dl-gal-drawer { top:calc(var(--gt) + 4px); }
@supports (-webkit-touch-callout:none) {
  #${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape) :is(.dl-gal-inputbar textarea,.dl-gal-drawer input,.dl-gal-drawer select) { font-size:16px !important; }
}
@media (prefers-reduced-motion: reduce) {
  #${ROOT_ID} .dl-gal-actor,
  #${ROOT_ID} .dl-gal-bg-layer,
  #${ROOT_ID} .dl-gal-bottom { transition: none !important; }
  #${ROOT_ID} .dl-gal-next-dot { animation: none !important; }
}
`;
    }

    function isBrokenOrEmptyAssistantText(rawText) {
        const s = String(rawText || '').trim();
        if (!s) return true;
        if (isArchivedOpeningStub(s)) return true;
        if (isLiveOpeningMarker(s)) return false;
        // 剥离样式、代码块、导演标签、空标签、场景/状态空壳与思维链残片后检查是否有实质正文内容
        const stripped = stripDirectorTags(
            stripNonProseBlocks(s, { streaming: false, keepStyleTag: false }),
            { streaming: false }
        )
            .replace(/<douluo_scene\b[^>]*\/?>/gi, '')
            .trim();
        if (!stripped || stripped === '...' || stripped === '…' || stripped === '……') return true;
        if (isCodeOrCssNoise(stripped)) return true;
        // 识别常见上游报错 / 酒馆生成中断残文（单行简短报错）
        if (stripped.length <= 240 && /^(?:\[?(?:Error|API\s*Error|Generation\s*failed|Network\s*Error|FetchError|TypeError|SyntaxError|Timeout|Aborted)\]?|⚠️?\s*(?:生成失败|请求失败|上游报错|网络异常|连接超时)|HTTP\s*[45]\d\d\b|\{"error"\s*:)/i.test(stripped)) {
            return true;
        }
        return false;
    }

    function readLatestAssistantMessage(readOpts = {}) {
        const allowOpeningFloor = readOpts?.allowOpeningFloor !== false;
        const shouldSkipFloorZeroOpening = (txt, idx) => !allowOpeningFloor && idx === 0 && isLiveOpeningMarker(txt);
        try {
            if ((getHostWin()?.SillyTavern || root.SillyTavern)?.getContext) {
                const ctx = (getHostWin()?.SillyTavern || root.SillyTavern).getContext();
                const chat = Array.isArray(ctx?.chat) ? ctx.chat : [];
                for (let i = chat.length - 1; i >= 0; i--) {
                    const m = chat[i];
                    if (!m || m.is_user || m.is_system) continue;
                    // 优先读取当前激活 swipe 槽位的实时文本；若当前 swipe 为空或报错残片，自动回退同楼层其他有效 swipe 或上一层有效 AI 回复！
                    const swipeIdx = Number.isInteger(m.swipe_id) ? m.swipe_id : -1;
                    const swipeText = (Array.isArray(m.swipes) && swipeIdx >= 0 && typeof m.swipes[swipeIdx] === 'string')
                        ? m.swipes[swipeIdx]
                        : '';
                    let text = typeof m.mes === 'string' && m.mes.length >= swipeText.length ? m.mes : swipeText;
                    let usedSwipe = swipeIdx >= 0 ? swipeIdx : 0;
                    if (isBrokenOrEmptyAssistantText(text) && Array.isArray(m.swipes)) {
                        for (let sIdx = m.swipes.length - 1; sIdx >= 0; sIdx--) {
                            if (sIdx === swipeIdx) continue;
                            const cand = m.swipes[sIdx];
                            if (typeof cand === 'string' && !isBrokenOrEmptyAssistantText(cand) && !shouldSkipFloorZeroOpening(cand, i)) {
                                text = cand;
                                usedSwipe = sIdx;
                                break;
                            }
                        }
                    }
                    if (typeof text === 'string' && !isBrokenOrEmptyAssistantText(text) && !shouldSkipFloorZeroOpening(text, i)) {
                        return { text, index: i, swipeId: usedSwipe, total: chat.length };
                    }
                }
            }
        } catch {}
        try {
            const store = getHostWin()?.DouluoStateStore || root.DouluoStateStore;
            if (store && typeof store.readMessages === 'function') {
                const msgs = store.readMessages() || [];
                for (let i = msgs.length - 1; i >= 0; i--) {
                    const m = msgs[i];
                    if (!m || m.role === 'user' || m.role === 'system' || m.is_user || m.is_system) continue;
                    const text = String(m.message ?? m.mes ?? '');
                    if (!isBrokenOrEmptyAssistantText(text) && !shouldSkipFloorZeroOpening(text, i)) {
                        return { text, index: i, swipeId: Number(m.swipe_id || 0), total: msgs.length };
                    }
                }
            }
        } catch {}
        try {
            const nodes = (getHostDoc()?.querySelectorAll?.('#chat .mes[is_user="false"]:not([is_system="true"]) .mes_text') || []);
            for (let i = nodes.length - 1; i >= 0; i--) {
                const text = String(nodes[i]?.innerText || nodes[i]?.textContent || '');
                if (!isBrokenOrEmptyAssistantText(text) && !shouldSkipFloorZeroOpening(text, i)) {
                    return { text, index: i, swipeId: 0, total: nodes.length };
                }
            }
        } catch {}
        return { text: '', index: -1, swipeId: 0, total: 0 };
    }

    function buildGalOpeningSkinCss() {
        return `
/* v3.0 Gal 舞台深度适配皮肤（100%保留 2.8.1 全部五步开局功能，重构为清透毛玻璃 Gal 界面） */
html, body, html.dl-in-frame, html.dl-in-frame body {
  background: transparent !important;
  background-image: none !important;
  color-scheme: normal !important;
  min-height: 100% !important;
  height: auto !important;
  margin: 0 !important;
  overflow-x: hidden !important;
  overflow-y: auto !important;
}
#soul-field, .page-texture, .ambient-glow, .bg-canvas {
  display: none !important;
  pointer-events: none !important;
}
.app-shell, html.dl-in-frame .app-shell {
  width: 100% !important;
  max-width: min(1140px, 96vw) !important;
  margin: 0 auto !important;
  padding: 10px 20px 28px !important;
  min-height: 0 !important;
  box-sizing: border-box !important;
  position: relative !important;
  z-index: 2 !important;
}
/* 顶部悬浮毛玻璃步骤条 */
.topbar, html.dl-in-frame .topbar {
  width: 100% !important;
  max-width: 100% !important;
  padding: 10px 20px !important;
  margin: 0 auto 10px !important;
  border-radius: 999px !important;
  border: 1px solid rgba(255, 255, 255, 0.24) !important;
  box-shadow: 0 10px 30px rgba(8, 12, 24, 0.22) !important;
}
.progress-rail, html.dl-in-frame .progress-rail {
  width: calc(100% - 36px) !important;
  height: 2px !important;
  margin: 0 auto 12px !important;
  border-radius: 999px !important;
}
.opening-main {
  width: 100% !important;
  max-width: 100% !important;
  padding: 4px 0 20px !important;
}
.step-panel, html.dl-in-frame .step-panel {
  min-height: 0 !important;
  justify-content: flex-start !important;
  padding: 6px 0 12px !important;
}
/* 关键：绝不能覆盖 [hidden]，否则第一步时代面板会一直叠在其他步骤上方！ */
[hidden] {
  display: none !important;
}
/* 第一步：时代抉择改为一屏 2x2 Galgame 轻透卡片矩阵（移除重度叠层 backdrop-filter，保证滚动与点击满帧顺滑） */
.era-step:not([hidden]) {
  display: flex !important;
  flex-direction: column !important;
  gap: 14px !important;
  align-items: stretch !important;
}
.era-intro {
  display: flex !important;
  flex-wrap: wrap !important;
  align-items: center !important;
  justify-content: space-between !important;
  gap: 12px 24px !important;
  padding: 16px 22px !important;
  border-radius: 16px !important;
  border: 1px solid rgba(255, 255, 255, 0.22) !important;
}
.era-intro .eyebrow { margin: 0 0 4px !important; font-size: 12px !important; }
.era-intro h1, h1 {
  font-size: clamp(24px, 2.6vw, 34px) !important;
  line-height: 1.2 !important;
  margin: 0 !important;
}
.era-intro .lead { margin: 4px 0 0 !important; font-size: 13px !important; line-height: 1.5 !important; }
.selection-readout {
  margin: 0 !important;
  padding: 8px 16px !important;
  border: 1px solid rgba(255, 255, 255, 0.22) !important;
  border-radius: 999px !important;
  display: inline-flex !important;
  align-items: center !important;
  gap: 10px !important;
}
.selection-readout strong { font-size: 16px !important; }
.era-grid {
  display: grid !important;
  grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
  gap: 14px !important;
  border-top: 0 !important;
  box-shadow: none !important;
}
@media (max-width: 780px) {
  .era-grid { grid-template-columns: 1fr !important; }
}
.era-tile {
  position: relative !important;
  display: grid !important;
  grid-template-columns: 36px 64px minmax(0, 1fr) !important;
  align-items: center !important;
  gap: 14px !important;
  min-height: 128px !important;
  padding: 16px 18px !important;
  border-radius: 16px !important;
  border: 1px solid rgba(255, 255, 255, 0.24) !important;
  box-shadow: 0 8px 22px rgba(8, 12, 24, 0.18) !important;
  cursor: pointer !important;
  pointer-events: auto !important;
  transition: transform 0.16s ease, border-color 0.18s ease, background-color 0.18s ease !important;
}
.era-tile:hover {
  transform: translateY(-2px) !important;
}
.era-tile > * { pointer-events: none !important; }
.era-orbit { width: 58px !important; height: 58px !important; }
.era-name, .era-title, .era-copy strong {
  font-size: 20px !important;
  white-space: nowrap !important;
  line-height: 1.25 !important;
}
.era-desc, .era-copy small, .era-copy > span {
  font-size: 13px !important;
  line-height: 1.55 !important;
  margin-top: 4px !important;
}
.era-pick-pill, .era-tile .era-action, .era-tile .era-cta, .era-copy .era-tile-state {
  display: inline-block !important;
  white-space: nowrap !important;
  margin-top: 8px !important;
  padding: 4px 12px !important;
  border-radius: 999px !important;
  font-size: 12px !important;
}
/* 其余步骤（身份/武魂/气运/启程）统一轻盈圆角卡片，不叠多重 GPU 模糊 */
.identity-layout, .awakening-layout, .review-layout, .destiny-panel-wrap, .complete-card {
  gap: 18px !important;
}
.identity-form, .identity-preview, .identity-archive-bar,
.awaken-input, .soul-result, .custom-soul-form,
.review-list, .review-card, .review-sidebar, .review-era, .destiny-card,
.v22-destiny-card, #v22-pandora-box, #v22-custom-destiny-box, .pandora-cards > div, .soul-card, .complete-card, .step-actions {
  border-radius: 16px !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
}
.identity-form, .identity-preview, .awaken-input, .soul-result, .custom-soul-form, .review-list, .review-card, #v22-pandora-box {
  padding: 18px 20px !important;
}
.step-actions {
  margin-top: 6px !important;
  padding: 12px 18px !important;
  border: 1px solid rgba(255, 255, 255, 0.2) !important;
}
button, a, input, select, textarea, label {
  pointer-events: auto !important;
}
@media (max-width: 780px) {
  .app-shell, html.dl-in-frame .app-shell { padding: 8px 10px 24px !important; max-width: 100vw !important; }
  .topbar, html.dl-in-frame .topbar { padding: 8px 12px !important; border-radius: 16px !important; flex-wrap: wrap !important; gap: 8px !important; }
  .step-nav { overflow-x: auto !important; max-width: 100% !important; scrollbar-width: none !important; }
  .era-intro { padding: 12px 14px !important; }
  .era-tile { grid-template-columns: 28px 48px minmax(0, 1fr) !important; gap: 10px !important; padding: 12px 14px !important; min-height: 104px !important; }
  .era-orbit { width: 46px !important; height: 46px !important; }
  .era-copy strong { font-size: 17px !important; }
  .identity-layout, .awakening-layout, .review-layout, .pandora-cards { grid-template-columns: 1fr !important; }
  .identity-form .field-grid, .custom-soul-row { grid-template-columns: 1fr !important; }
  input, select, textarea { font-size: 16px !important; }
  .step-actions { flex-wrap: wrap !important; gap: 10px !important; }
}

/* ====== 浅色清透暖白磨砂（高对比深墨字 + 完备覆盖所有 dd/芯片/潘多拉/定制表单，护眼零发虚） ====== */
html[data-gal-theme="light"],
html[data-gal-theme="light"] body,
html[data-gal-theme="light"] body[data-era] {
  --paper: #141B29 !important;
  --paper-muted: #3A4659 !important;
  --paper-dim: #526075 !important;
  --line: rgba(51, 65, 85, 0.20) !important;
  --line-strong: rgba(37, 99, 235, 0.42) !important;
  --accent: #1D4ED8 !important;
  --accent-warm: #9A5B13 !important;
  color: #141B29 !important;
}
html[data-gal-theme="light"] .topbar,
html[data-gal-theme="light"] .era-intro,
html[data-gal-theme="light"] .era-tile,
html[data-gal-theme="light"] .identity-form,
html[data-gal-theme="light"] .identity-preview,
html[data-gal-theme="light"] .identity-archive-bar,
html[data-gal-theme="light"] .awaken-input,
html[data-gal-theme="light"] .soul-result,
html[data-gal-theme="light"] .soul-card,
html[data-gal-theme="light"] .custom-soul-form,
html[data-gal-theme="light"] .review-era,
html[data-gal-theme="light"] .review-list,
html[data-gal-theme="light"] .review-card,
html[data-gal-theme="light"] .pandora-stage,
html[data-gal-theme="light"] .pandora-box,
html[data-gal-theme="light"] #v22-pandora-box,
html[data-gal-theme="light"] .pandora-cards > div,
html[data-gal-theme="light"] .v22-destiny-card,
html[data-gal-theme="light"] #v22-custom-destiny-box,
html[data-gal-theme="light"] .complete-card,
html[data-gal-theme="light"] .complete-summary,
html[data-gal-theme="light"] .step-actions {
  background: rgba(250, 248, 244, 0.94) !important;
  border: 1px solid rgba(71, 85, 105, 0.24) !important;
  color: #141B29 !important;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.14) !important;
}
html[data-gal-theme="light"] .era-tile:hover {
  background: rgba(254, 253, 251, 0.96) !important;
  border-color: rgba(37, 99, 235, 0.52) !important;
}
html[data-gal-theme="light"] .era-tile.is-selected,
html[data-gal-theme="light"] .era-tile[aria-checked="true"] {
  background: rgba(239, 246, 255, 0.97) !important;
  border: 1.5px solid #2563EB !important;
  box-shadow: 0 10px 28px rgba(37, 99, 235, 0.22) !important;
}
html[data-gal-theme="light"] h1,
html[data-gal-theme="light"] h2,
html[data-gal-theme="light"] h3,
html[data-gal-theme="light"] strong,
html[data-gal-theme="light"] dd,
html[data-gal-theme="light"] .review-list dd,
html[data-gal-theme="light"] .identity-preview dd,
html[data-gal-theme="light"] .soul-card-name,
html[data-gal-theme="light"] .soul-card-meta,
html[data-gal-theme="light"] .brand-name,
html[data-gal-theme="light"] .era-name,
html[data-gal-theme="light"] .era-title,
html[data-gal-theme="light"] .era-copy strong,
html[data-gal-theme="light"] .selection-readout strong,
html[data-gal-theme="light"] .complete-summary,
html[data-gal-theme="light"] .complete-summary * {
  color: #141B29 !important;
  text-shadow: none !important;
}
html[data-gal-theme="light"] p,
html[data-gal-theme="light"] dt,
html[data-gal-theme="light"] .review-list dt,
html[data-gal-theme="light"] .identity-preview dt,
html[data-gal-theme="light"] .soul-card-desc,
html[data-gal-theme="light"] .lead,
html[data-gal-theme="light"] .era-desc,
html[data-gal-theme="light"] .era-copy > span,
html[data-gal-theme="light"] .era-copy small,
html[data-gal-theme="light"] .selection-readout span,
html[data-gal-theme="light"] label,
html[data-gal-theme="light"] small,
html[data-gal-theme="light"] .step-nav li {
  color: #3A4659 !important;
  text-shadow: none !important;
}
html[data-gal-theme="light"] .review-list > div,
html[data-gal-theme="light"] .identity-preview dl > div {
  border-color: rgba(71, 85, 105, 0.16) !important;
}
html[data-gal-theme="light"] .review-era label,
html[data-gal-theme="light"] .review-era div[style*="background"] {
  background: rgba(241, 245, 249, 0.85) !important;
  border-color: rgba(71, 85, 105, 0.22) !important;
  color: #1E293B !important;
}
html[data-gal-theme="light"] #v22-custom-destiny-box input,
html[data-gal-theme="light"] #v22-custom-destiny-box select,
html[data-gal-theme="light"] #v22-custom-destiny-box textarea,
html[data-gal-theme="light"] .pandora-cards > div,
html[data-gal-theme="light"] .pandora-cards * {
  color: #141B29 !important;
}
html[data-gal-theme="light"] .secondary-action,
html[data-gal-theme="light"] .archive-btn,
html[data-gal-theme="light"] .preset-chip,
html[data-gal-theme="light"] .awaken-mode-tabs button:not(.is-active) {
  background: rgba(255, 255, 255, 0.90) !important;
  color: #1E293B !important;
  border: 1px solid rgba(71, 85, 105, 0.28) !important;
}
html[data-gal-theme="light"] .eyebrow,
html[data-gal-theme="light"] .era-index,
html[data-gal-theme="light"] .era-tag,
html[data-gal-theme="light"] .brand-seal,
html[data-gal-theme="light"] .step-nav li[aria-current="step"] {
  color: #1D4ED8 !important;
  border-color: rgba(37, 99, 235, 0.36) !important;
}
html[data-gal-theme="light"] input,
html[data-gal-theme="light"] select,
html[data-gal-theme="light"] textarea {
  background: rgba(255, 255, 255, 0.94) !important;
  color: #141B29 !important;
  -webkit-text-fill-color: #141B29 !important;
  border: 1px solid rgba(71, 85, 105, 0.28) !important;
}
html[data-gal-theme="light"] input::placeholder,
html[data-gal-theme="light"] textarea::placeholder {
  color: #64748B !important;
  -webkit-text-fill-color: #64748B !important;
  opacity: 1 !important;
}
html[data-gal-theme="light"] select option,
html[data-gal-theme="light"] select optgroup {
  background: #FAF8F4 !important;
  color: #1E2430 !important;
}
html[data-gal-theme="light"] button.primary,
html[data-gal-theme="light"] .btn-primary,
html[data-gal-theme="light"] #to-identity,
html[data-gal-theme="light"] #to-awakening,
html[data-gal-theme="light"] #to-review,
html[data-gal-theme="light"] #destiny-to-review,
html[data-gal-theme="light"] #enter-era,
html[data-gal-theme="light"] #awaken-button {
  background: linear-gradient(135deg, #3B6EA5, #527FB2) !important;
  color: #FFFFFF !important;
  border: 0 !important;
  border-radius: 999px !important;
}
html[data-gal-theme="light"] .era-pick-pill,
html[data-gal-theme="light"] .era-tile .era-action,
html[data-gal-theme="light"] .era-tile .era-cta,
html[data-gal-theme="light"] .era-tile-state {
  background: rgba(59, 110, 165, 0.10) !important;
  color: #2E5B8C !important;
  border: 1px solid rgba(59, 110, 165, 0.24) !important;
}

/* ====== 深色烟熏清透磨砂（柔和通透不闷重，与 Gal 暗色舞台统一） ====== */
html[data-gal-theme="dark"],
html[data-gal-theme="dark"] body,
html[data-gal-theme="dark"] body[data-era] {
  --paper: #F5F7FB !important;
  --paper-muted: #CBD5E1 !important;
  --paper-dim: #94A3B8 !important;
  color: #F5F7FB !important;
}
html[data-gal-theme="dark"] .topbar,
html[data-gal-theme="dark"] .era-intro,
html[data-gal-theme="dark"] .era-tile,
html[data-gal-theme="dark"] .identity-form,
html[data-gal-theme="dark"] .identity-preview,
html[data-gal-theme="dark"] .identity-archive-bar,
html[data-gal-theme="dark"] .awaken-input,
html[data-gal-theme="dark"] .soul-result,
html[data-gal-theme="dark"] .soul-card,
html[data-gal-theme="dark"] .custom-soul-form,
html[data-gal-theme="dark"] .review-era,
html[data-gal-theme="dark"] .review-list,
html[data-gal-theme="dark"] .review-card,
html[data-gal-theme="dark"] .pandora-stage,
html[data-gal-theme="dark"] .pandora-box,
html[data-gal-theme="dark"] #v22-pandora-box,
html[data-gal-theme="dark"] .pandora-cards > div,
html[data-gal-theme="dark"] .v22-destiny-card,
html[data-gal-theme="dark"] #v22-custom-destiny-box,
html[data-gal-theme="dark"] .complete-card,
html[data-gal-theme="dark"] .complete-summary,
html[data-gal-theme="dark"] .step-actions {
  background: rgba(16, 20, 30, 0.88) !important;
  border: 1px solid rgba(255, 255, 255, 0.18) !important;
  color: #F5F7FB !important;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.34) !important;
}
html[data-gal-theme="dark"] .era-tile:hover {
  background: rgba(24, 29, 43, 0.90) !important;
  border-color: rgba(212, 180, 117, 0.50) !important;
}
html[data-gal-theme="dark"] .era-tile.is-selected,
html[data-gal-theme="dark"] .era-tile[aria-checked="true"] {
  background: rgba(32, 37, 52, 0.94) !important;
  border: 1.5px solid #D4B475 !important;
  box-shadow: 0 10px 26px rgba(212, 180, 117, 0.22) !important;
}
html[data-gal-theme="dark"] h1,
html[data-gal-theme="dark"] h2,
html[data-gal-theme="dark"] h3,
html[data-gal-theme="dark"] strong,
html[data-gal-theme="dark"] dd,
html[data-gal-theme="dark"] .review-list dd,
html[data-gal-theme="dark"] .identity-preview dd,
html[data-gal-theme="dark"] .soul-card-name,
html[data-gal-theme="dark"] .brand-name,
html[data-gal-theme="dark"] .era-name,
html[data-gal-theme="dark"] .era-title,
html[data-gal-theme="dark"] .era-copy strong,
html[data-gal-theme="dark"] .selection-readout strong,
html[data-gal-theme="dark"] .complete-summary,
html[data-gal-theme="dark"] .complete-summary * {
  color: #F8FAFC !important;
}
html[data-gal-theme="dark"] p,
html[data-gal-theme="dark"] dt,
html[data-gal-theme="dark"] .review-list dt,
html[data-gal-theme="dark"] .identity-preview dt,
html[data-gal-theme="dark"] .lead,
html[data-gal-theme="dark"] .era-desc,
html[data-gal-theme="dark"] .era-copy > span,
html[data-gal-theme="dark"] .era-copy small,
html[data-gal-theme="dark"] label,
html[data-gal-theme="dark"] small,
html[data-gal-theme="dark"] .step-nav li {
  color: #D5DCE8 !important;
}
html[data-gal-theme="dark"] .eyebrow,
html[data-gal-theme="dark"] .era-index,
html[data-gal-theme="dark"] .era-tag,
html[data-gal-theme="dark"] .brand-seal,
html[data-gal-theme="dark"] .step-nav li[aria-current="step"] {
  color: #D4B475 !important;
  border-color: rgba(212, 180, 117, 0.36) !important;
}
html[data-gal-theme="dark"] input,
html[data-gal-theme="dark"] select,
html[data-gal-theme="dark"] textarea {
  background: rgba(28, 33, 46, 0.84) !important;
  color: #F1F3F7 !important;
  -webkit-text-fill-color: #F1F3F7 !important;
  border: 1px solid rgba(255, 255, 255, 0.20) !important;
}
html[data-gal-theme="dark"] input::placeholder,
html[data-gal-theme="dark"] textarea::placeholder {
  color: rgba(203, 210, 223, 0.68) !important;
  opacity: 1 !important;
}
`;
    }

    function buildGalOpeningBridgeScript(theme) {
        const safeTheme = theme === 'light' ? 'light' : 'dark';
        return `<script id="dl-gal-opening-bridge">
(function(){
  try {
    document.documentElement.setAttribute('data-gal-theme', '${safeTheme}');
    window.addEventListener('message', function(ev) {
      if (ev && ev.data && ev.data.type === 'douluo:gal-theme') {
        document.documentElement.setAttribute('data-gal-theme', ev.data.theme === 'light' ? 'light' : 'dark');
      }
    });
    var notifyEra = function(era) {
      if (!era) return;
      try { window.parent.postMessage({ type: 'douluo:gal-era-preview', era: era }, '*'); } catch (_e) {}
    };
    document.addEventListener('click', function(ev) {
      var tile = ev.target && ev.target.closest ? ev.target.closest('[data-era-choice]') : null;
      if (tile) {
        var era = tile.getAttribute('data-era-choice') || '';
        notifyEra(era);
      }
    }, true);
  } catch (_e) {}
})();
<\\/script>`.replace('<\\/script>', '</' + 'script>');
    }

    function decorateOpeningSrcdoc(rawHtml, theme) {
        const html = String(rawHtml || '');
        if (!html) return html;
        const safeTheme = theme === 'light' ? 'light' : 'dark';
        const skinTag = `<style id="dl-gal-opening-skin">${buildGalOpeningSkinCss()}</style>`;
        const bridgeTag = buildGalOpeningBridgeScript(safeTheme);
        // 关键修复：移除 <meta name="color-scheme" content="dark">，防止 Chrome 在亮色宿主下把透明 iframe 强制涂成不透明纯黑底板
        let out = html.replace(/<meta\s+name=["']color-scheme["'][^>]*>/gi, '');
        // 直接把 data-gal-theme 写死在 <html> 上，不依赖脚本先跑，首帧即生效
        if (/<html\b[^>]*>/i.test(out)) {
            out = out.replace(/<html\b([^>]*)>/i, (m, attrs) => {
                if (/data-gal-theme=/i.test(attrs)) return m;
                return `<html${attrs} data-gal-theme="${safeTheme}">`;
            });
        }
        if (/<\/head>/i.test(out)) {
            out = out.replace(/<\/head>/i, `${skinTag}\n</head>`);
        } else {
            out = `${skinTag}\n${out}`;
        }
        if (/<\/body>/i.test(out)) {
            out = out.replace(/<\/body>/i, `${bridgeTag}\n</body>`);
        } else {
            out = `${out}\n${bridgeTag}`;
        }
        return out;
    }

    function extractOpeningHtmlFromRaw(rawText) {
        const s = String(rawText || '');
        if (!isLiveOpeningMarker(s)) return '';
        // 必须剥离首尾围栏或使用贪婪匹配：opening.js 内部自带 ``` 字符，非贪婪 *? 会截断最后 24KB 脚本导致点击事件全部丢失！
        const trimmed = s.trim();
        if (/^```html\b/i.test(trimmed)) {
            return trimmed.replace(/^```html\s*/i, '').replace(/\s*```\s*$/, '').trim();
        }
        const fence = s.match(/```html\s*([\s\S]*)```/i);
        if (fence && fence[1]) return fence[1].trim();
        const docIdx = s.search(/<!doctype\s+html|<html\b/i);
        if (docIdx >= 0) return s.slice(docIdx).trim();
        return trimmed;
    }

    function hasLiveOpeningScript(html) {
        const s = String(html || '');
        return s.includes('OpeningState') || s.includes('handleEraUserPick') || s.includes('__dlSelectEra');
    }

    function findOpeningSource(options) {
        if (options?.openingSrcdoc) return { mode: 'srcdoc', value: options.openingSrcdoc };
        if (options?.openingSrc) return { mode: 'src', value: options.openingSrc };
        // 优先从 SillyTavern 原始 chat[0].mes 读取未经过 DOMPurify 清洗的完整开局 HTML，跳过 v2.8.2 已归档的 :archived 占位符
        try {
            if ((getHostWin()?.SillyTavern || root.SillyTavern)?.getContext) {
                const ctx = (getHostWin()?.SillyTavern || root.SillyTavern).getContext();
                const chat = Array.isArray(ctx?.chat) ? ctx.chat : [];
                for (let i = 0; i < Math.min(chat.length, 3); i++) {
                    const mes = String(chat[i]?.mes || '');
                    if (isLiveOpeningMarker(mes)) {
                        const html = extractOpeningHtmlFromRaw(mes);
                        if (html && hasLiveOpeningScript(html)) {
                            return { mode: 'srcdoc', value: html };
                        }
                    }
                }
            }
        } catch {}
        // 其次检查 DouluoStateStore.readMessages()（兼容 Tavern Helper getChatMessages）
        try {
            const store = getHostWin()?.DouluoStateStore || root.DouluoStateStore;
            if (store && typeof store.readMessages === 'function') {
                const msgs = store.readMessages() || [];
                for (let i = 0; i < Math.min(msgs.length, 3); i++) {
                    const mes = String(msgs[i]?.message || msgs[i]?.mes || '');
                    if (isLiveOpeningMarker(mes)) {
                        const html = extractOpeningHtmlFromRaw(mes);
                        if (html && hasLiveOpeningScript(html)) {
                            return { mode: 'srcdoc', value: html };
                        }
                    }
                }
            }
        } catch {}
        // 再次检查宿主页面中现存的完整开局 iframe
        try {
            const liveIframe = getHostDoc()?.querySelector?.('iframe[srcdoc*="douluo-opening-shell-v1"]:not([data-gal-opening-frame])');
            const sd = liveIframe ? liveIframe.getAttribute('srcdoc') : '';
            if (sd && isLiveOpeningMarker(sd) && hasLiveOpeningScript(sd)) {
                return { mode: 'srcdoc', value: sd };
            }
        } catch {}
        // 兜底：v2.8.2 首楼归档后（compactOpeningFloorZero），仅在手动打开开局页（allowArchivedFallback === true）时从角色卡原始 first_mes 恢复完整开局前端；
        // 绝不在正常聊天生成失败/刷新时自动读取 first_mes 重启开局！
        if (options?.allowArchivedFallback) {
            try {
                const ctx = (getHostWin()?.SillyTavern || root.SillyTavern)?.getContext?.();
                const ch = ctx?.characters?.[ctx?.characterId];
                const firstMes = String(ch?.data?.first_mes || ch?.first_mes || '');
                if (isLiveOpeningMarker(firstMes)) {
                    const html = extractOpeningHtmlFromRaw(firstMes);
                    if (html && hasLiveOpeningScript(html)) {
                        return { mode: 'srcdoc', value: html };
                    }
                }
            } catch {}
        }
        return null;
    }

    const PLACEHOLDER_SPEAKER_NAMES = new Set([
        '待定',
        '待开局',
        '未命名魂师',
        '无名旅者',
        '无名魂师',
        'User',
        'user',
        '{{user}}',
    ]);

    function isPlaceholderPlayerName(name) {
        const s = String(name ?? '').trim();
        return !s || PLACEHOLDER_SPEAKER_NAMES.has(s);
    }

    function readHostPersonaName() {
        try {
            const st = getHostWin()?.SillyTavern || root?.SillyTavern;
            const n = String(st?.getContext?.()?.name1 || '').trim();
            if (n && !PLACEHOLDER_SPEAKER_NAMES.has(n) && n !== '我' && n !== '你') return n;
        } catch {}
        return '';
    }

    function sanitizeUserSpeakerName(spName, rawLabel, state) {
        const cleanSp = String(spName || '').trim();
        if (cleanSp && !PLACEHOLDER_SPEAKER_NAMES.has(cleanSp)) return cleanSp;
        const cleanRaw = String(rawLabel || '').trim();
        if (cleanRaw === '我' || cleanRaw === '你') return cleanRaw;
        const pName = String(state?.player?.name || '').trim();
        if (pName && !PLACEHOLDER_SPEAKER_NAMES.has(pName)) return pName;
        const persona = readHostPersonaName();
        if (persona) return persona;
        if (cleanRaw && !PLACEHOLDER_SPEAKER_NAMES.has(cleanRaw)) return cleanRaw;
        return '主角';
    }

    function hasCampaignStarted(state) {
        try {
            if (state && (state.openingCompleted || state.turn > 0 || (state.player?.name && !isPlaceholderPlayerName(state.player.name) && state.player.martialSoul?.name))) {
                return true;
            }
        } catch {}
        try {
            const ctx = (getHostWin()?.SillyTavern || root.SillyTavern)?.getContext?.();
            const chat = Array.isArray(ctx?.chat) ? ctx.chat : [];
            for (let i = 0; i < chat.length; i++) {
                const m = chat[i];
                if (!m) continue;
                const txt = String(m.mes || '');
                if (isArchivedOpeningStub(txt)) return true;
                if (m.is_user && txt.trim()) return true;
                if (!m.is_user && !m.is_system && i > 0 && !isLiveOpeningMarker(txt) && !isBrokenOrEmptyAssistantText(txt)) {
                    return true;
                }
            }
        } catch {}
        try {
            const store = getHostWin()?.DouluoStateStore || root.DouluoStateStore;
            if (store && typeof store.readMessages === 'function') {
                const msgs = store.readMessages() || [];
                for (let i = 0; i < msgs.length; i++) {
                    const m = msgs[i];
                    if (!m) continue;
                    const txt = String(m.message ?? m.mes ?? '');
                    if (isArchivedOpeningStub(txt)) return true;
                    if ((m.role === 'user' || m.is_user) && txt.trim()) return true;
                    if (m.role !== 'user' && m.role !== 'system' && !m.is_user && !m.is_system && i > 0 && !isLiveOpeningMarker(txt) && !isBrokenOrEmptyAssistantText(txt)) {
                        return true;
                    }
                }
            }
        } catch {}
        try {
            const userDom = getHostDoc()?.querySelector?.('#chat .mes[is_user="true"] .mes_text');
            if (userDom && String(userDom.textContent || '').trim()) return true;
        } catch {}
        return false;
    }

    function syncHostSendTextarea(value, { silent = false } = {}) {
        try {
            const hDoc = getHostDoc();
            const hWin = getHostWin() || root;
            const ta = hDoc?.getElementById?.('send_textarea');
            if (!ta) return null;
            const strVal = String(value ?? '');
            try {
                const proto = hWin?.HTMLTextAreaElement?.prototype || root?.HTMLTextAreaElement?.prototype;
                const setter = proto && Object.getOwnPropertyDescriptor(proto, 'value')?.set;
                if (setter) setter.call(ta, strVal);
                else ta.value = strVal;
            } catch {
                ta.value = strVal;
            }
            if (!silent) {
                const Ev = hWin?.Event || root?.Event || Event;
                ta.dispatchEvent(new Ev('input', { bubbles: true }));
                ta.dispatchEvent(new Ev('change', { bubbles: true }));
                if (typeof hWin?.$ === 'function') {
                    try { hWin.$(ta).val(strVal).trigger('input').trigger('change'); } catch {}
                }
            }
            return ta;
        } catch {}
        return null;
    }

    function sendUserMessage(text) {
        const raw = String(text ?? '');
        const clean = raw.trim();
        const hDoc = getHostDoc();
        const hWin = getHostWin() || root;
        const ctx = (hWin?.SillyTavern || root?.SillyTavern)?.getContext?.();

        // 0) 留空发送 = 续写模式：酒馆原生点击 #send_but 在空文本框下往往静默无响应，优先走原生 Continue / generate('continue')
        if (!clean) {
            try {
                syncHostSendTextarea('', { silent: false });
            } catch {}
            try {
                const contBtn = hDoc?.getElementById?.('option_continue');
                if (contBtn && typeof contBtn.click === 'function') {
                    contBtn.click();
                    return true;
                }
            } catch {}
            try {
                if (typeof ctx?.generate === 'function') {
                    ctx.generate('continue');
                    return true;
                }
            } catch {}
            try {
                const btn = hDoc?.getElementById?.('send_but');
                if (btn && !btn.disabled) {
                    btn.click();
                    return true;
                }
            } catch {}
            return false;
        }

        // 1) 非空消息：与酒馆原生输入框 1:1 对齐，写入 #send_textarea 并点击 #send_but（完整走酒馆斜杠命令、正则、世界书与扩展管线）
        try {
            const ta = syncHostSendTextarea(clean, { silent: false });
            const btn = hDoc?.getElementById?.('send_but');
            if (ta && btn && !btn.disabled) {
                btn.click();
                return true;
            }
            if (ta) {
                const KeyEv = hWin?.KeyboardEvent || root?.KeyboardEvent || KeyboardEvent;
                ta.dispatchEvent(new KeyEv('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
                return true;
            }
        } catch {}

        // 2) SillyTavern 原生斜杠命令兜底（不依赖任何第三方扩展）
        try {
            const ctx = (hWin?.SillyTavern || root?.SillyTavern)?.getContext?.();
            if (ctx && typeof ctx.executeSlashCommandsWithOptions === 'function') {
                const escaped = clean.replace(/\|/g, '\\|').replace(/\n/g, '\\n');
                Promise.resolve(ctx.executeSlashCommandsWithOptions(`/send ${escaped}|/trigger`)).catch(() => {});
                return true;
            }
        } catch {}
        return false;
    }

    function findCharacterRelation(name, state) {
        const rels = Array.isArray(state?.relationships) ? state.relationships : [];
        for (const r of rels) {
            if (r && r.name === name) return r;
        }
        return null;
    }

    function findCharacterAgeStage(name, state) {
        const r = findCharacterRelation(name, state);
        const parts = [];
        if (r) {
            if (r.ageStage || r.stage || r.period) parts.push(String(r.ageStage || r.stage || r.period));
            if (r.age) parts.push(Number.isFinite(Number(r.age)) ? `${r.age}岁` : String(r.age));
            if (r.identity) parts.push(String(r.identity));
        }
        if (state?.time) parts.push(String(state.time));
        if (state?.plotStage) parts.push(String(state.plotStage));
        return parts.join(' ').trim();
    }

    function mount(api, options = {}) {
        if (options?.assetsBridge) {
            _injectedAssetsBridge = options.assetsBridge;
        }
        const hostWin = getHostWin();
        const hostDoc = getHostDoc();
        const hostStorage = getHostStorage();
        if (!hostDoc || !hostDoc.body) return null;

        let styleEl = getHostDoc()?.getElementById?.(STYLE_ID);
        if (!styleEl) {
            styleEl = getHostDoc().createElement('style');
            styleEl.id = STYLE_ID;
            (getHostDoc().head || getHostDoc().documentElement).appendChild(styleEl);
        }
        styleEl.textContent = buildStyles();

        const staleStage = getHostDoc()?.getElementById?.(ROOT_ID);
        if (staleStage) staleStage.remove();
        const staleToggle = getHostDoc()?.getElementById?.(TOGGLE_BTN_ID);
        if (staleToggle) staleToggle.remove();

        let stageEl = null;
        if (!stageEl) {
            stageEl = getHostDoc().createElement('div');
            stageEl.id = ROOT_ID;
            stageEl.setAttribute('role', 'region');
            stageEl.setAttribute('aria-label', '斗罗纪元 Galgame 视觉舞台');
            stageEl.innerHTML = `
              <style data-gal-msg-style></style>
              <div class="dl-gal-bg-layer" data-gal-bg-a></div>
              <div class="dl-gal-bg-layer" data-gal-bg-b></div>
              <div class="dl-gal-vignette"></div>
              <div class="dl-gal-fx-overlay" data-gal-fx-overlay></div>
              <div class="dl-gal-ui-hidden-hint" data-gal-hidden-hint>点击屏幕任意处或按 H 恢复界面</div>
              <div class="dl-gal-topbar">
                <div class="dl-gal-scene-pill" data-gal-scene-pill>
                  <span class="dl-gal-scene-dot"></span>
                  <span data-gal-scene-text>斗罗纪元</span>
                </div>
                <div class="dl-gal-tools" role="toolbar" aria-label="舞台控制">
                  <button type="button" class="dl-gal-icon-btn" data-gal-prev title="上一句 (←)" aria-label="上一句">${ICONS.prev}</button>
                  <button type="button" class="dl-gal-icon-btn" data-gal-skip title="快进/跳至句末" aria-label="快进">${ICONS.skip}</button>
                  <button type="button" class="dl-gal-icon-btn" data-gal-auto title="自动播放" aria-label="自动播放">${ICONS.play}</button>
                  <button type="button" class="dl-gal-icon-btn" data-gal-log title="剧情回顾" aria-label="剧情回顾">${ICONS.log}</button>
                  <button type="button" class="dl-gal-icon-btn" data-gal-bg-pick title="切换场景背景" aria-label="切换场景背景">${ICONS.bg}</button>
                  <button type="button" class="dl-gal-icon-btn" data-gal-wardrobe title="角色衣橱 / 换装" aria-label="角色衣橱">${ICONS.wardrobe}</button>
                  <span class="dl-gal-tools-sep" aria-hidden="true"></span>
                  <button type="button" class="dl-gal-icon-btn" data-gal-settings title="设置、主角立绘与更新" aria-label="设置与主角立绘">${ICONS.settings}</button>
                  <button type="button" class="dl-gal-icon-btn" data-gal-fullscreen hidden title="进入全屏" aria-label="进入全屏" aria-pressed="false">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path class="gal-expand" d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>
                      <path class="gal-fold" d="M4 9h5V4m6 0v5h5M9 20v-5H4m16 0h-5v5"/>
                    </svg>
                  </button>
                  <button type="button" class="dl-gal-icon-btn" data-gal-opening title="开局设置" aria-label="开局设置">${ICONS.opening}</button>
                  <button type="button" class="dl-gal-icon-btn" data-gal-theme title="切换亮/暗毛玻璃" aria-label="切换亮暗主题">${ICONS.sun}</button>
                  <button type="button" class="dl-gal-icon-btn" data-gal-hide-ui title="隐藏界面 (H)" aria-label="隐藏界面">${ICONS.eyeOff}</button>
                  <button type="button" class="dl-gal-icon-btn" data-gal-exit title="退出舞台切回聊天 (Esc)" aria-label="退出舞台">${ICONS.exit}</button>
                </div>
              </div>
              <div class="dl-gal-actors" data-gal-actors></div>
              <div class="dl-gal-opening-layer" data-gal-opening-layer></div>
              <div class="dl-gal-bottom">
                <div class="dl-gal-choices" data-gal-choices></div>
                <div class="dl-gal-dialog" data-gal-dialog>
                  <div class="dl-gal-dialog-head is-empty" data-gal-dialog-head>
                    <span class="dl-gal-speaker" data-gal-speaker></span>
                    <span class="dl-gal-speaker-tag" data-gal-speaker-tag style="display:none"></span>
                  </div>
                  <div class="dl-gal-text" data-gal-text></div>
                  <div class="dl-gal-footer">
                    <span data-gal-progress>0 / 0</span>
                    <span class="dl-gal-next-dot" data-gal-next-hint>点击继续 ▾</span>
                  </div>
                </div>
                <form class="dl-gal-inputbar" data-gal-form>
                  <textarea rows="1" data-gal-input data-douluo-chat-input="true" placeholder="输入你的行动或台词（回车发送，Shift+回车换行，留空回车续写）…" autocomplete="off"></textarea>
                  <button type="button" class="dl-gal-reroll-btn" data-gal-reroll title="重新生成本轮回复 (重Roll)" aria-label="重新生成">${ICONS.reroll}</button>
                  <button type="submit" class="dl-gal-send-btn" data-gal-send title="发送" aria-label="发送">${ICONS.send}</button>
                </form>
              </div>
              <aside class="dl-gal-drawer" data-gal-drawer aria-label="抽屉面板">
                <div class="dl-gal-drawer-head">
                  <span data-gal-drawer-title>剧情回顾</span>
                  <button type="button" class="dl-gal-icon-btn" data-gal-drawer-close title="关闭" aria-label="关闭">${ICONS.close}</button>
                </div>
                <div class="dl-gal-drawer-body" data-gal-drawer-body></div>
              </aside>
              <div class="dl-gal-tip-pop" data-gal-tip-pop></div>
            `;
            getHostDoc().body.appendChild(stageEl);
        }

        let toggleBtn = getHostDoc()?.getElementById?.(TOGGLE_BTN_ID);
        if (!toggleBtn) {
            toggleBtn = getHostDoc().createElement('button');
            toggleBtn.id = TOGGLE_BTN_ID;
            toggleBtn.type = 'button';
            toggleBtn.innerHTML = `${ICONS.stage}<span>Gal 舞台</span>`;
            toggleBtn.setAttribute('aria-label', '打开 Galgame 舞台');
            getHostDoc().body.appendChild(toggleBtn);
        }

        const hiddenHintEl = stageEl.querySelector('[data-gal-hidden-hint]');
        let hiddenHintTimer = null;
        let fxClearTimer = null;
        let lastTriggeredBeatFxKey = '';
        let settingsTab = 'general';
        let pendingNewTurnBaselineIndex = -1;
        let beatDirectorTimeline = [];

        function rebuildBeatDirectorTimeline(state) {
            const dState = options?.directorState;
            if (dState && typeof dState.buildBeatTimeline === 'function' && beats.length > 0) {
                beatDirectorTimeline = dState.buildBeatTimeline(beats, state?.era || '');
            } else {
                beatDirectorTimeline = [];
            }
        }

        function setUiHidden(hidden) {
            const on = Boolean(hidden);
            stageEl.classList.toggle('is-ui-hidden', on);
            if (hideUiBtn) {
                hideUiBtn.classList.toggle('is-active', on);
                hideUiBtn.innerHTML = on ? ICONS.eye : ICONS.eyeOff;
                hideUiBtn.title = on ? '显示界面 (H)' : '隐藏界面 (H)';
            }
            try {
                getHostDoc()?.body?.classList?.toggle('dl-gal-ui-hidden', on && isOpen);
            } catch {}
            if (hiddenHintTimer) {
                clearTimeout(hiddenHintTimer);
                hiddenHintTimer = null;
            }
            if (hiddenHintEl) {
                if (on) {
                    hiddenHintEl.classList.add('is-shown');
                    hiddenHintTimer = setTimeout(() => {
                        hiddenHintTimer = null;
                        hiddenHintEl.classList.remove('is-shown');
                    }, 2000);
                } else {
                    hiddenHintEl.classList.remove('is-shown');
                }
            }
        }

        function triggerStageEffect(rawEffect) {
            const ef = String(rawEffect || '').trim();
            if (!ef) return;
            const transientCls = ['dl-gal-fx-shake', 'dl-gal-fx-microshake', 'dl-gal-fx-flash', 'dl-gal-fx-crimson', 'dl-gal-fx-breathe'];
            const persistCls = ['dl-gal-fx-dim', 'dl-gal-fx-glow'];
            if (/清除|恢复|正常|关闭|none|clear|reset/i.test(ef)) {
                stageEl.classList.remove(...transientCls, ...persistCls);
                return;
            }
            if (/渐暗|暗沉|压暗|黑屏|dim|dark/i.test(ef)) {
                stageEl.classList.remove('dl-gal-fx-glow');
                stageEl.classList.add('dl-gal-fx-dim');
                return;
            }
            if (/柔光|暖光|微光|圣光|辉光|glow|soft/i.test(ef)) {
                stageEl.classList.remove('dl-gal-fx-dim');
                stageEl.classList.add('dl-gal-fx-glow');
                return;
            }
            let targetCls = 'dl-gal-fx-shake';
            if (/微震|轻震|micro/i.test(ef)) targetCls = 'dl-gal-fx-microshake';
            else if (/闪白|白光|爆闪|flash|white/i.test(ef)) targetCls = 'dl-gal-fx-flash';
            else if (/闪红|血光|受伤|红光|crimson|blood/i.test(ef)) targetCls = 'dl-gal-fx-crimson';
            else if (/呼吸|缓推|推进|breathe|zoom/i.test(ef)) targetCls = 'dl-gal-fx-breathe';

            stageEl.classList.remove(...transientCls);
            try { void stageEl.offsetWidth; } catch {}
            stageEl.classList.add(targetCls);
            if (fxClearTimer) clearTimeout(fxClearTimer);
            const dur = targetCls === 'dl-gal-fx-breathe' ? 1700 : 750;
            fxClearTimer = setTimeout(() => {
                fxClearTimer = null;
                stageEl.classList.remove(targetCls);
            }, dur);
        }

        function showWaitingDialogue(userText = '', label = '命运推演中', tag = '已发送') {
            stopTyping();
            stopSkip();
            cancelAuto();
            beats = [];
            choices = [];
            beatIndex = 0;
            streamedFloorSig = '';
            lastFloorContentSig = '';
            lastReadBeatSig = '';
            syncChoicesVisibility();
            dialogHeadEl.classList.remove('is-empty');
            speakerEl.textContent = label;
            speakerTagEl.textContent = tag;
            speakerTagEl.style.display = '';
            textEl.classList.remove('is-psych');
            const preview = String(userText || '').trim().slice(0, 48);
            textEl.innerHTML = preview
                ? `<span style="opacity:.86">「${escapeHtml(preview)}${String(userText || '').trim().length > 48 ? '…' : ''}」</span><br><span style="opacity:.68;font-size:.92em">正在等待 AI 构思并演绎本幕剧情…</span>`
                : '<span style="opacity:.78">正在等待 AI 构思并演绎本幕剧情…</span>';
            progressEl.textContent = '…';
            nextHintEl.textContent = 'AI 生成中…';
        }

        const msgStyleEl = stageEl.querySelector('[data-gal-msg-style]');
        const bgA = stageEl.querySelector('[data-gal-bg-a]');
        const bgB = stageEl.querySelector('[data-gal-bg-b]');
        const sceneTextEl = stageEl.querySelector('[data-gal-scene-text]');
        const actorsEl = stageEl.querySelector('[data-gal-actors]');
        const openingLayerEl = stageEl.querySelector('[data-gal-opening-layer]');
        const openingFrameEl = stageEl.querySelector('[data-gal-opening-frame]');
        const choicesEl = stageEl.querySelector('[data-gal-choices]');
        const dialogEl = stageEl.querySelector('[data-gal-dialog]');
        const dialogHeadEl = stageEl.querySelector('[data-gal-dialog-head]');
        const speakerEl = stageEl.querySelector('[data-gal-speaker]');
        const speakerTagEl = stageEl.querySelector('[data-gal-speaker-tag]');
        const textEl = stageEl.querySelector('[data-gal-text]');
        const progressEl = stageEl.querySelector('[data-gal-progress]');
        const nextHintEl = stageEl.querySelector('[data-gal-next-hint]');
        const formEl = stageEl.querySelector('[data-gal-form]');
        const inputEl = stageEl.querySelector('[data-gal-input]');
        const rerollBtn = stageEl.querySelector('[data-gal-reroll]');
        const sendBtn = stageEl.querySelector('.dl-gal-send-btn');
        const drawerEl = stageEl.querySelector('[data-gal-drawer]');
        const drawerTitleEl = stageEl.querySelector('[data-gal-drawer-title]');
        const drawerBodyEl = stageEl.querySelector('[data-gal-drawer-body]');
        const tipPopEl = stageEl.querySelector('[data-gal-tip-pop]');
        const autoBtn = stageEl.querySelector('[data-gal-auto]');
        const skipBtn = stageEl.querySelector('[data-gal-skip]');
        const themeBtn = stageEl.querySelector('[data-gal-theme]');
        const hideUiBtn = stageEl.querySelector('[data-gal-hide-ui]');
        const openingBtn = stageEl.querySelector('[data-gal-opening]');
        const wardrobeBtn = stageEl.querySelector('[data-gal-wardrobe]');
        const settingsBtn = stageEl.querySelector('[data-gal-settings]');
        let latestUpdateInfo = null;

        let isOpen = false;
        let isOpeningOpen = false;
        let isGenerating = false;
        let openingLoadedKey = '';
        let beats = [];
        let choices = [];
        let beatIndex = 0;
        let typingRaf = null;
        let typingDone = true;
        let currentBeatFullHtml = '';
        let autoMode = false;
        let autoTimer = null;
        let skipMode = false;
        let skipTimer = null;
        let activeDrawer = '';
        let manualBgSlug = '';
        let lastScene = null;
        let lastMsgFingerprint = '';
        let lastFloorKey = '';
        let streamedFloorSig = '';
        let lastFloorContentSig = '';
        let lastReadBeatSig = '';
        let lastGoodSnapshot = null;

        function computeProseDigest(text) {
            return String(text || '')
                .replace(/<[^>]+>/g, '')
                .replace(/[\s\u3000\r\n\t]+/g, '')
                .replace(/[“”"'‘’`·•…—\-—~～,，.。!！?？:：;；()（）\[\]【】《》<>]/g, '')
                .trim();
        }

        function computeFloorContentSig(parsedBeats, rawText = '') {
            if (Array.isArray(parsedBeats) && parsedBeats.length > 0) {
                const parts = [];
                for (let i = 0; i < parsedBeats.length && parts.join('').length < 64; i++) {
                    const b = parsedBeats[i];
                    const d = computeProseDigest(b?.text || b?.html || '');
                    if (d) parts.push(d);
                }
                const joined = parts.join('').slice(0, 64);
                if (joined) return joined;
            }
            const stripped = stripDirectorTags(
                stripNonProseBlocks(String(rawText || ''), { streaming: true, keepStyleTag: false }),
                { streaming: true }
            );
            return computeProseDigest(stripped).slice(0, 64);
        }

        function computeBeatSig(beat) {
            if (!beat || typeof beat !== 'object') return '';
            const digest = computeProseDigest(beat.text || beat.html || '').slice(0, 36);
            return `${beat.kind || ''}|${beat.speaker || ''}|${digest}`;
        }

        function contentSigsMatch(sigA, sigB, minPrefix = 10) {
            const a = String(sigA || '');
            const b = String(sigB || '');
            if (!a || !b) return false;
            if (a === b) return true;
            const shorter = a.length <= b.length ? a : b;
            const longer = a.length <= b.length ? b : a;
            if (shorter.length >= minPrefix && longer.startsWith(shorter)) return true;
            if (shorter.length >= 16 && longer.includes(shorter.slice(0, 16))) return true;
            return false;
        }

        function getProgressChatScope() {
            try {
                const ctx = (getHostWin()?.SillyTavern || root.SillyTavern)?.getContext?.();
                const chatId = String(ctx?.chatId || '').trim();
                if (chatId) return `chat:${chatId}`;
                const charId = ctx?.characterId != null ? String(ctx.characterId) : '';
                const name2 = String(ctx?.name2 || '').trim();
                if (charId || name2) return `char:${charId}:${name2}`;
            } catch {}
            return 'default';
        }

        function readProgressStore() {
            try {
                const raw = getHostStorage()?.getItem?.(PROGRESS_STORAGE_KEY);
                if (!raw) return [];
                const arr = JSON.parse(raw);
                return Array.isArray(arr) ? arr.filter((x) => x && typeof x === 'object') : [];
            } catch {
                return [];
            }
        }

        function writeProgressStore(entries) {
            try {
                const trimmed = Array.isArray(entries)
                    ? entries.sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0)).slice(0, 48)
                    : [];
                getHostStorage()?.setItem?.(PROGRESS_STORAGE_KEY, JSON.stringify(trimmed));
            } catch {}
        }

        function saveReadingProgress(overrideFloorKey = '') {
            try {
                if (!beats.length) return;
                const contentSig = lastFloorContentSig || streamedFloorSig || computeFloorContentSig(beats);
                const floorKey = String(overrideFloorKey || lastFloorKey || '').trim();
                if (!contentSig && !floorKey) return;
                const scope = getProgressChatScope();
                const curBeat = beats[beatIndex] || null;
                const beatSig = curBeat ? computeBeatSig(curBeat) : lastReadBeatSig;
                if (beatSig) lastReadBeatSig = beatSig;
                const rec = {
                    scope,
                    floorKey,
                    contentSig,
                    beatIndex: Math.max(0, Math.min(beats.length - 1, Number(beatIndex) || 0)),
                    beatSig: beatSig || '',
                    totalBeats: beats.length,
                    updatedAt: Date.now(),
                };
                const list = readProgressStore();
                const idx = list.findIndex((item) => {
                    if (item.scope !== scope) return false;
                    if (contentSig && item.contentSig && contentSigsMatch(item.contentSig, contentSig, 10)) return true;
                    if (floorKey && item.floorKey && item.floorKey === floorKey && (!contentSig || !item.contentSig)) return true;
                    return false;
                });
                if (idx >= 0) {
                    const prev = list[idx];
                    list[idx] = {
                        ...prev,
                        ...rec,
                        floorKey: rec.floorKey || prev.floorKey || '',
                        contentSig: rec.contentSig.length >= String(prev.contentSig || '').length ? rec.contentSig : prev.contentSig,
                    };
                } else {
                    list.unshift(rec);
                }
                writeProgressStore(list);
            } catch {}
        }

        function findSavedProgress(floorKey = '', contentSig = '') {
            try {
                const fk = String(floorKey || '').trim();
                const cs = String(contentSig || '').trim();
                if (!fk && !cs) return null;
                const scope = getProgressChatScope();
                const list = readProgressStore();
                // 1) 同聊天域 + 内容指纹匹配（最权威：跨流式/跨重进/跨刷新/跨换回聊天 100% 命中，且绝不会错套到新重Roll上）
                if (cs) {
                    const byScopeContent = list.find((item) => item.scope === scope && item.contentSig && contentSigsMatch(item.contentSig, cs, 10));
                    if (byScopeContent) return byScopeContent;
                    // 兼容早期未初始化 chatId 时写入的 default 域记录
                    const byAnyContent = list.find((item) => item.contentSig && contentSigsMatch(item.contentSig, cs, 16));
                    if (byAnyContent) return byAnyContent;
                }
                // 2) 同聊天域 + 同楼层号/swipe 且内容无冲突
                if (fk) {
                    const byFloor = list.find((item) => item.scope === scope && item.floorKey === fk && (!cs || !item.contentSig || contentSigsMatch(item.contentSig, cs, 10)));
                    if (byFloor) return byFloor;
                }
            } catch {}
            return null;
        }

        function resolvePreservedBeatIndex(nextBeats, fallbackIdx = 0, targetBeatSig = '') {
            if (!Array.isArray(nextBeats) || !nextBeats.length) return 0;
            const clamped = Math.max(0, Math.min(nextBeats.length - 1, Number(fallbackIdx) || 0));
            const sig = String(targetBeatSig || '').trim();
            if (!sig) return clamped;
            const parts = sig.split('|');
            const targetKind = parts[0] || '';
            const targetSpeaker = parts[1] || '';
            const targetDigest = parts.slice(2).join('|');
            const matchesBeat = (b) => {
                if (!b) return false;
                if (targetKind && b.kind !== targetKind) return false;
                if (targetSpeaker && b.speaker !== targetSpeaker) return false;
                const bd = computeProseDigest(b.text || b.html || '').slice(0, 36);
                if (!targetDigest || !bd) return false;
                if (bd === targetDigest) return true;
                const minL = Math.min(bd.length, targetDigest.length);
                return minL >= 8 && (bd.startsWith(targetDigest.slice(0, minL)) || targetDigest.startsWith(bd.slice(0, minL)));
            };
            if (matchesBeat(nextBeats[clamped])) return clamped;
            // 优先在原位置 ±4 拍内搜寻精确匹配（防完结后正则/拆分微移 1 拍）
            for (let delta = 1; delta <= 4; delta++) {
                if (clamped - delta >= 0 && matchesBeat(nextBeats[clamped - delta])) return clamped - delta;
                if (clamped + delta < nextBeats.length && matchesBeat(nextBeats[clamped + delta])) return clamped + delta;
            }
            const fullHit = nextBeats.findIndex(matchesBeat);
            return fullHit >= 0 ? fullHit : clamped;
        }
        let lastMsgStyleText = '';
        let lastBgKey = '';
        let activeBgSlot = 'a';
        let currentTheme = readTheme();

        // 持久演员池（按本轮固定站位 + 复用 DOM + 记录近期差分避免单一重复）
        const actorNodes = new Map(); // name -> { el, img, sprite, slotIndex, swapToken }
        const actorOrder = []; // 本轮已登场的稳定站位顺序（最多 4 人）
        const turnCast = []; // 预先扫描本轮全体可上场角色，锁死各自相对座位不乱跳
        const actorRecentSlugs = new Map(); // name -> string[] (最近使用过的立绘 slug)
        const imageCache = new Map(); // url -> true (LRU capped)
        const inFlightImages = new Map();
        const retiringActors = new Map();
        const reduceMotion = getHostWin()?.matchMedia?.('(prefers-reduced-motion: reduce)');
        let bgRequest = 0, visibleBg = '', preloadTimer = null;
        let userSpriteCfg = readUserSpriteConfig();
        if (typeof options?.directorState?.settings?.showProtagonistSprite === 'boolean') {
            userSpriteCfg.enabled = options.directorState.settings.showProtagonistSprite;
        }
        const userBlobUrls = {}; // slotKey -> objectURL
        let selectedPortrait = 'mood:neutral', refreshEditor = null, destroyed = false;
        const changedSlots = new Set();
        function refreshPortraitStage() {
            if (isOpen && beats.length) {
                const state = getState(api);
                buildTurnCast(state);
                renderActorsForBeat(beatIndex,state,beatDirectorTimeline[beatIndex] || null);
            }
        }

        function getMergedUserSpriteConfig() {
            const customSprites = Object.assign({}, userSpriteCfg.customSprites || {});
            const ageSprites = Object.assign({}, userSpriteCfg.ageSprites || {});
            for (const [k, objUrl] of Object.entries(userBlobUrls)) {
                if (!objUrl) continue;
                if (k.startsWith('mood:')) {
                    const mk = k.slice(5);
                    if (!customSprites[mk]) customSprites[mk] = objUrl;
                } else if (k.startsWith('age:')) {
                    const ak = k.slice(4);
                    if (!ageSprites[ak]) ageSprites[ak] = objUrl;
                }
            }
            return Object.assign({}, userSpriteCfg, { customSprites, ageSprites });
        }

        function resolveStageActorSprite(name, isUserActor, opts, state) {
            const assets = getAssets();
            if (!assets) return null;
            if (!isUserActor) {
                return assets.resolveSprite(name, opts);
            }
            if (options?.directorState && !options.directorState.settings?.showProtagonistSprite) {
                return null;
            }
            const cfg = getMergedUserSpriteConfig();
            if (cfg.enabled === false) return null;
            const rawPlayerName = String(state?.player?.name || '').trim();
            const playerName = isPlaceholderPlayerName(rawPlayerName) ? readHostPersonaName() : rawPlayerName;
            const isGenericLabel = !name || name === '我' || name === '你' || name === '主角' || isPlaceholderPlayerName(name);
            const displayName = isGenericLabel ? (playerName || name || '主角') : name;
            const playerAgeStage = state?.player?.ageStage || String(state?.player?.age || '') || findCharacterAgeStage(playerName || displayName, state);

            // 1. 优先尝试用户自定义立绘 / 代理角色立绘（方案 B + A）
            if (typeof assets.resolveUserSpriteConfig === 'function') {
                const customOrProxy = assets.resolveUserSpriteConfig(cfg, Object.assign({}, opts, {
                    displayName,
                    ageStage: opts?.ageStage || playerAgeStage,
                }));
                if (customOrProxy) return customOrProxy;
                if (cfg.mode !== 'auto') return null;
            }

            // 2. 自动模式：用真实玩家名（如 1/2 人称下的 我/你 -> state.player.name）查原作立绘库（方案 A）
            const candidateName = playerName || (isGenericLabel ? '' : name);
            if (candidateName) {
                const canonSp = assets.resolveSprite(candidateName, Object.assign({}, opts, {
                    ageStage: opts?.ageStage || playerAgeStage,
                    allowNpcFallback: false,
                }));
                if (canonSp) return canonSp;
            }
            return null;
        }

        // 启动时异步恢复保存在 IndexedDB 的本地主角立绘（不阻塞首屏渲染）
        loadAllUserSpriteBlobs().then((blobs) => {
            if (destroyed) return;
            let changed = false;
            const hw = getHostWin() || root;
            const URLApi = hw?.URL || URL;
            for (const [k, blob] of Object.entries(blobs || {})) {
                if (!changedSlots.has(k) && blob && typeof URLApi?.createObjectURL === 'function') {
                    userBlobUrls[k] = URLApi.createObjectURL(blob);
                    changed = true;
                }
            }
            if (changed) { refreshEditor?.(); refreshPortraitStage(); }
        }).catch(() => {});

        function preloadImage(url, fallbacks = [], onReady) {
            if (!url || destroyed) return;
            if (imageCache.has(url)) return onReady?.(imageCache.get(url) === true ? url : imageCache.get(url));
            const waiting = inFlightImages.get(url);
            if (waiting) {
                if (onReady) waiting.push(onReady);
                return;
            }
            const ImgCtor = getHostWin()?.Image || (typeof Image === 'function' ? Image : null);
            if (!ImgCtor) return onReady?.(url);
            const listeners = onReady ? [onReady] : [];
            inFlightImages.set(url, listeners);
            const img = new ImgCtor();
            img.decoding = 'async';
            let index = 0;
            const finish = resolved => {
                img.onload = img.onerror = null;
                inFlightImages.delete(url);
                if (destroyed) return;
                if (resolved) {
                    if (imageCache.size >= 64) imageCache.delete(imageCache.keys().next().value);
                    imageCache.set(url, resolved);
                }
                for (const notify of listeners) notify(resolved);
            };
            img.onload = () => finish(img.src);
            img.onerror = () => {
                if (index < fallbacks.length) img.src = fallbacks[index++];
                else finish('');
            };
            img.src = url;
        }

        function syncThemeAndFont() {
            currentTheme = readTheme();
            stageEl.setAttribute('data-theme', currentTheme);
            toggleBtn.setAttribute('data-theme', currentTheme);
            stageEl.style.setProperty('--gal-font-scale', String(readFontScale()));
            if (themeBtn) {
                themeBtn.innerHTML = currentTheme === 'light' ? ICONS.moon : ICONS.sun;
                themeBtn.title = currentTheme === 'light' ? '切换暗色毛玻璃' : '切换浅色毛玻璃';
            }
            try {
                const frame = openingLayerEl?.querySelector?.('[data-gal-opening-frame]');
                if (frame?.contentDocument?.documentElement) {
                    frame.contentDocument.documentElement.setAttribute('data-gal-theme', currentTheme);
                }
                frame?.contentWindow?.postMessage?.({ type: 'douluo:gal-theme', theme: currentTheme }, '*');
            } catch {}
        }

        function applyBgUrl(url, fallbacks = [], time = '', bucket = '') {
            if (!url) return;
            const ticket = ++bgRequest;
            const when = normalizeTime(time);
            const light = when === bucket ? '' : when;
            preloadImage(url, fallbacks, resolved => {
                if (ticket !== bgRequest || destroyed) return;
                if (!resolved) { lastBgKey = ''; return; }
                const prev = activeBgSlot === 'a' ? bgA : bgB;
                if (resolved === visibleBg) {
                    prev.dataset.light = light;
                    return;
                }
                const next = activeBgSlot === 'a' ? bgB : bgA;
                next.style.backgroundImage = `url("${resolved}")`;
                next.dataset.light = light;
                next.classList.add('is-visible');
                prev.classList.remove('is-visible');
                activeBgSlot = activeBgSlot === 'a' ? 'b' : 'a';
                visibleBg = resolved;
            });
        }

        function resolveEffectiveScene(scene, state) {
            const loc = (scene?.location || state?.location || state?.scene?.location || '').trim();
            const time = (scene?.time || state?.time || state?.scene?.time || '').trim();
            const weather = (scene?.weather || state?.weather || state?.scene?.weather || '').trim();
            const era = state?.era || 'D1';
            return { era, location: loc, time, weather };
        }

        function updateBackground(scene, state, force = false, beatDirSnap = null) {
            const assets = getAssets();
            const dMatcher = options?.matcher;
            if (manualBgSlug || (!assets && !dMatcher)) return;
            const eff = resolveEffectiveScene(scene || lastScene, state);
            const snapBg = beatDirSnap?.background || null;
            const parts = [snapBg?.location || eff.location, snapBg?.time || eff.time, eff.weather].filter(Boolean);
            sceneTextEl.textContent = parts.length ? parts.join(' · ') : '斗罗纪元';

            const dState = options?.directorState;
            const hasExplicitBeatBg = Boolean(scene?.fromDirectorBg && scene?.location);
            const snapBgMatch = snapBg?.match?.matched ? snapBg.match : null;
            const dBg = (!beatDirSnap && !hasExplicitBeatBg && dState?.background?.match?.matched) ? dState.background.match : null;
            const activeBgPath = snapBgMatch?.entry?.path || snapBgMatch?.urls?.[0] || dBg?.entry?.path || dBg?.urls?.[0] || '';
            const bgKey = `${beatDirSnap?.era || eff.era}|${snapBgMatch ? 'tl:' : (hasExplicitBeatBg ? 'beat:' : '')}${activeBgPath}|${scene?.view || ''}|${snapBg?.location || eff.location}|${snapBg?.time || eff.time}|${eff.weather}`;
            if (!force && bgKey === lastBgKey) return;
            lastBgKey = bgKey;

            // 1) 最高优先级：按当前拍时间轴已解析的导演背景（保证第 0 拍就是第 0 拍的场景，绝不串用末尾场景！）
            if (snapBgMatch && snapBgMatch.urls?.length) {
                const sParts = [snapBg.location || snapBgMatch.entry?.location, snapBg.time || snapBgMatch.entry?.timeBucket].filter(Boolean);
                if (sParts.length) sceneTextEl.textContent = sParts.join(' · ');
                applyBgUrl(snapBgMatch.urls[0], snapBgMatch.urls.slice(1), snapBg.time || eff.time, snapBgMatch.entry?.timeBucket);
                if (snapBg.filter) triggerStageEffect(snapBg.filter);
                return;
            }

            // 2) 当本拍携带明确的 [背景:地点|时段] 指令但未走 timeline 时，直接按本拍地点+时段匹配
            if (hasExplicitBeatBg && dMatcher && typeof dMatcher.matchBackground === 'function') {
                let beatMatch = dMatcher.matchBackground({
                    location: scene.location,
                    view: scene.view,
                    time: scene.time || eff.time,
                    era: scene.era || eff.era,
                });
                if (!beatMatch?.matched) {
                    beatMatch = dMatcher.matchBackground({
                        location: scene.location,
                        view: scene.view,
                        time: scene.time || eff.time,
                        era: 'auto',
                    });
                }
                if (beatMatch?.matched && beatMatch.urls?.length) {
                    const bParts = [scene.location, scene.time || beatMatch.entry?.timeBucket].filter(Boolean);
                    if (bParts.length) sceneTextEl.textContent = bParts.join(' · ');
                    applyBgUrl(beatMatch.urls[0], beatMatch.urls.slice(1), scene.time || eff.time, beatMatch.entry?.timeBucket);
                    if (scene.filter) triggerStageEffect(scene.filter);
                    return;
                }
            }

            // 3) 其次使用导演状态机已命中的背景（仅在无按拍时间轴时使用）
            if (dBg && dBg.matched && dBg.urls?.length) {
                const dParts = [dState.background.location, dState.background.time].filter(Boolean);
                if (dParts.length) sceneTextEl.textContent = dParts.join(' · ');
                applyBgUrl(dBg.urls[0], dBg.urls.slice(1), dState.background.time || eff.time, dBg.entry?.timeBucket);
                return;
            }

            // 3) 若有场景地点但导演状态未命中，尝试通过 matcher 语义兜底（含跨时代）
            if (eff.location && dMatcher && typeof dMatcher.matchBackground === 'function') {
                const fallbackMatch = dMatcher.matchBackground({
                    location: eff.location,
                    time: eff.time || eff.weather,
                    era: eff.era,
                });
                if (fallbackMatch?.matched && fallbackMatch.urls?.length) {
                    applyBgUrl(fallbackMatch.urls[0], fallbackMatch.urls.slice(1), eff.time, fallbackMatch.entry?.timeBucket);
                    return;
                }
            }

            if (assets && typeof assets.resolveBackground === 'function') {
                const bg = assets.resolveBackground({
                    era: eff.era,
                    location: eff.location,
                    timeOfDay: eff.time,
                    weather: eff.weather,
                    allowEraDefault: !bgA.style.backgroundImage && !bgB.style.backgroundImage,
                });
                if (bg && bg.url) {
                    applyBgUrl(bg.url, bg.fallbacks || []);
                }
            }
        }

        function stopTyping() {
            if (typingRaf) {
                cancelAnimationFrame(typingRaf);
                typingRaf = null;
            }
            typingDone = true;
        }

        function cancelAuto() {
            if (autoTimer) {
                clearTimeout(autoTimer);
                autoTimer = null;
            }
        }

        function stopSkip() {
            skipMode = false;
            if (skipTimer) {
                clearTimeout(skipTimer);
                skipTimer = null;
            }
            if (skipBtn) {
                skipBtn.classList.remove('is-active');
                skipBtn.title = '快进对话 (按住 Ctrl)';
            }
        }

        function startSkip() {
            if (isOpeningOpen || beats.length === 0) return;
            if (autoMode) {
                autoMode = false;
                cancelAuto();
                if (autoBtn) {
                    autoBtn.classList.remove('is-active');
                    autoBtn.innerHTML = ICONS.play;
                    autoBtn.title = '自动播放';
                }
            }
            skipMode = true;
            if (skipBtn) {
                skipBtn.classList.add('is-active');
                skipBtn.title = '停止快进';
            }
            const tickSkip = () => {
                if (!skipMode || !isOpen || isOpeningOpen) {
                    stopSkip();
                    return;
                }
                if (!typingDone) {
                    finishTyping();
                } else if (beatIndex < beats.length - 1) {
                    renderBeat(beatIndex + 1, true);
                } else {
                    stopSkip();
                    return;
                }
                skipTimer = setTimeout(tickSkip, 180);
            };
            if (skipTimer) clearTimeout(skipTimer);
            tickSkip();
        }

        function computeAutoDelay(charCount) {
            const n = Math.max(0, Number(charCount) || 0);
            return Math.min(5800, Math.max(2400, 1800 + Math.round(n * 48)));
        }

        function stopSillyTavernGeneration() {
            try {
                const hw = getHostWin() || root;
                if (typeof hw?.stopGeneration === 'function') hw.stopGeneration();
            } catch {}
            try {
                const stopEl = getHostDoc()?.getElementById?.('mes_stop');
                if (stopEl) stopEl.click();
            } catch {}
            try {
                const ctx = (getHostWin()?.SillyTavern || root?.SillyTavern)?.getContext?.();
                if (typeof ctx?.stopGeneration === 'function') ctx.stopGeneration();
            } catch {}
            setGenerating(false);
        }

        let rerollBaselineFp = '';

        function clearRerollBaseline() {
            rerollBaselineFp = '';
        }

        function notifyStageGenStart(kind = 'generate') {
            try {
                const EvCtor = getHostWin()?.CustomEvent || root.CustomEvent || CustomEvent;
                getHostWin()?.dispatchEvent?.(new EvCtor('douluo:gal-gen-start', { detail: { kind } }));
            } catch {}
        }

        function rerollSillyTavernMessage() {
            if (isGenerating || isOpeningOpen) return false;
            const prevSnap = readLatestAssistantMessage();
            if (prevSnap.text && beats.length > 0) {
                lastGoodSnapshot = {
                    rawText: prevSnap.text,
                    fp: `${prevSnap.index}:${prevSnap.swipeId}:${prevSnap.text.length}:${prevSnap.text.slice(0, 60)}:${prevSnap.text.slice(-40)}`,
                    floorKey: `${prevSnap.index}:${prevSnap.swipeId}`,
                    beatIndex,
                    scene: lastScene,
                };
            }
            rerollBaselineFp = `${prevSnap.index}:${prevSnap.swipeId}:${prevSnap.text.length}:${prevSnap.text.slice(0, 60)}:${prevSnap.text.slice(-40)}`;
            lastMsgFingerprint = '';
            streamedFloorSig = '';
            lastFloorContentSig = '';
            lastReadBeatSig = '';
            beatIndex = 0;
            stopSkip();
            cancelAuto();
            stopTyping();
            beats = [];
            choices = [];
            syncChoicesVisibility();
            dialogHeadEl.classList.remove('is-empty');
            speakerEl.textContent = '重演命运';
            speakerTagEl.textContent = '重Roll';
            speakerTagEl.style.display = '';
            textEl.textContent = '正在重新演绎本轮剧情，请稍候…';
            progressEl.textContent = '0 / 0';
            setGenerating(true, '正在重新生成本轮剧情…');

            let dispatched = false;
            // 1) 优先触发酒馆原生重新生成按钮与 SillyTavern.getContext().regenerate()（真正重新请求模型生成，而非仅翻看旧 swipe）
            try {
                const doc = getHostDoc();
                const regenEl = doc?.querySelector?.('#option_regenerate');
                if (regenEl && typeof regenEl.click === 'function') {
                    regenEl.click();
                    dispatched = true;
                }
            } catch {}
            if (!dispatched) {
                try {
                    const ctx = (getHostWin()?.SillyTavern || root.SillyTavern)?.getContext?.();
                    if (typeof ctx?.regenerate === 'function') {
                        ctx.regenerate();
                        dispatched = true;
                    }
                } catch {}
            }
            if (!dispatched) {
                try {
                    const doc = getHostDoc();
                    const swipeRightEl = doc?.querySelector?.('#chat .last_mes .swipe_right')
                        || doc?.querySelector?.('.mes.last_mes .swipe_right');
                    if (swipeRightEl && typeof swipeRightEl.click === 'function') {
                        swipeRightEl.click();
                        dispatched = true;
                    }
                } catch {}
            }
            // 已通过原生按钮与 SillyTavern.getContext().regenerate() 处理，无需外部扩展
            if (dispatched) {
                notifyStageGenStart('reroll');
                return true;
            }
            rerollBaselineFp = '';
            setGenerating(false);
            refresh(true);
            return false;
        }

        function setGenerating(active, statusText) {
            isGenerating = Boolean(active);
            if (!isGenerating) {
                clearRerollBaseline();
            }
            if (rerollBtn) {
                rerollBtn.disabled = isGenerating;
            }
            if (sendBtn) {
                sendBtn.classList.toggle('is-generating', isGenerating);
                sendBtn.innerHTML = isGenerating ? ICONS.stop : ICONS.send;
                sendBtn.title = isGenerating ? '停止生成' : '发送';
                sendBtn.setAttribute('aria-label', isGenerating ? '停止生成' : '发送');
            }
            if (inputEl) {
                inputEl.placeholder = isGenerating
                    ? (statusText || 'AI 正在演绎中…（点击右侧方块可停止）')
                    : '输入你的行动或台词（回车发送，Shift+回车换行，留空回车续写）…';
            }
            if (isGenerating && statusText && (!beats.length || isOpeningOpen === false && beatIndex >= beats.length - 1)) {
                nextHintEl.textContent = 'AI 生成中…';
            } else if (!isGenerating && beats.length) {
                nextHintEl.textContent = beatIndex < beats.length - 1 ? '点击继续 ▾' : '本回合完';
            }
        }

        function applyFramingClasses(el, framing) {
            const fr = String(framing || '');
            el.classList.toggle('is-half-body', fr.includes('半身'));
            el.classList.toggle('is-three-quarter', fr.includes('七分身'));
            el.classList.toggle('is-full-body', fr.includes('全身'));
        }

        function swapImgSmooth(rec, url, fallbacks = [], framing = '') {
            if (!rec || !rec.imgA || !rec.imgB || !url) return;
            const token = (rec.swapToken || 0) + 1;
            rec.swapToken = token;
            const activeImg = rec.activeImgSlot === 'b' ? rec.imgB : rec.imgA;
            const standbyImg = rec.activeImgSlot === 'b' ? rec.imgA : rec.imgB;
            if ((activeImg.getAttribute('src') === url || activeImg.src === url) && activeImg.classList.contains('is-shown')) {
                applyFramingClasses(activeImg, framing);
                return;
            }

            const crossfadeTo = (resolved) => {
                if (rec.swapToken !== token) return;
                applyFramingClasses(standbyImg, framing);
                standbyImg.src = resolved;
                // 双缓冲交叉淡入：新图淡入到 1 的同时旧图淡出到 0，全程无空白闪烁、无高度重排
                standbyImg.classList.add('is-shown');
                activeImg.classList.remove('is-shown');
                rec.activeImgSlot = rec.activeImgSlot === 'b' ? 'a' : 'b';
                rec.img = standbyImg;
            };

            const isHeadlessOrCached = imageCache.has(url)
                || typeof Image !== 'function'
                || Boolean(root?.navigator?.userAgent && /linkedom|jsdom|node/i.test(String(root.navigator.userAgent)));
            if (isHeadlessOrCached) {
                crossfadeTo(url);
                return;
            }

            const loader = new Image();
            loader.decoding = 'async';
            let fbIdx = 0;
            let committed = false;
            const commit = (finalUrl) => {
                if (committed) return;
                committed = true;
                const okSrc = finalUrl || loader.src || url;
                if (imageCache.size >= 64) {
                    const first = imageCache.keys().next().value;
                    imageCache.delete(first);
                }
                imageCache.set(okSrc, true);
                crossfadeTo(okSrc);
            };
            loader.onload = () => {
                if (typeof loader.decode === 'function') {
                    loader.decode().then(() => commit(loader.src), () => commit(loader.src));
                } else {
                    commit(loader.src);
                }
            };
            loader.onerror = () => {
                if (fbIdx < fallbacks.length) {
                    loader.src = fallbacks[fbIdx++];
                } else {
                    if (rec.swapToken === token) rec.sprite = null;
                }
            };
            loader.src = url;
        }

        function recordActorSlug(name, slug) {
            if (!name || !slug) return;
            const arr = actorRecentSlugs.get(name) || [];
            if (arr[arr.length - 1] !== slug) {
                arr.push(slug);
                if (arr.length > 3) arr.shift();
                actorRecentSlugs.set(name, arr);
            }
        }

        function syncChoicesVisibility() {
            const atEnd = beats.length === 0 || (beatIndex >= beats.length - 1 && typingDone);
            if (atEnd && choices.length > 0 && !isOpeningOpen) {
                choicesEl.innerHTML = choices.map((c, i) => (
                    `<div class="dl-gal-choice-card">`
                    + `<button type="button" class="dl-gal-choice-btn" data-gal-choice-fill="${i}" title="插入到输入框编辑">${escapeHtml(c.text)}</button>`
                    + `<button type="button" class="dl-gal-choice-send" data-gal-choice-send="${i}" title="直接发送此行动" aria-label="直接发送">${ICONS.send}</button>`
                    + `</div>`
                )).join('');
                choicesEl.classList.add('is-visible');
            } else {
                choicesEl.classList.remove('is-visible');
            }
        }

        /**
         * DOM 感知打字机：完整保留样式美化生成的 <span class>、<svg>、data-tip 标签结构，逐帧填充文本节点，永不截断 HTML 标签。
         * 流式模式（instant === true）下若 safeHtml 未变则跳过 innerHTML 重写，杜绝重复销毁重建 DOM 节点引起的卡顿。
         */
        function typeBeatHtml(safeHtml, instant = false) {
            instant = instant || reduceMotion?.matches;
            const nextHtml = safeHtml || '';
            if (instant && typingDone && currentBeatFullHtml === nextHtml) {
                syncChoicesVisibility();
                return;
            }
            stopTyping();
            currentBeatFullHtml = nextHtml;
            textEl.innerHTML = currentBeatFullHtml;

            if (instant || !currentBeatFullHtml) {
                typingDone = true;
                syncChoicesVisibility();
                return;
            }

            // 收集所有非空的 Text 节点
            const textNodes = [];
            const walk = (node) => {
                if (!node) return;
                if (node.nodeType === 3) {
                    const full = node.nodeValue || '';
                    if (full.length > 0) {
                        textNodes.push({ node, full });
                        node.nodeValue = '';
                    }
                    return;
                }
                if (node.nodeType === 1 && node.tagName !== 'STYLE' && node.tagName !== 'SVG') {
                    for (let c = node.firstChild; c; c = c.nextSibling) walk(c);
                }
            };
            walk(textEl);

            const totalChars = textNodes.reduce((sum, item) => sum + item.full.length, 0);
            if (totalChars === 0) {
                typingDone = true;
                syncChoicesVisibility();
                return;
            }

            typingDone = false;
            let revealed = 0;
            let nodeIndex = 0, completedChars = 0;
            let lastTs = 0;
            const charsPerSec = 42;

            const step = (ts) => {
                if (!lastTs) lastTs = ts;
                const elapsed = ts - lastTs;
                // 节流至 ~30fps 更新文本节点，减少一半 DOM 重排开销，体感依然丝滑
                if (elapsed < 30 && revealed > 0) {
                    typingRaf = requestAnimationFrame(step);
                    return;
                }
                const dt = Math.min(80, elapsed);
                lastTs = ts;
                revealed = Math.min(totalChars, revealed + Math.max(1, Math.round((dt / 1000) * charsPerSec)));

                while (nodeIndex < textNodes.length && revealed > completedChars) {
                    const { node, full } = textNodes[nodeIndex];
                    const count = revealed - completedChars;
                    if (count < full.length) { node.nodeValue = full.slice(0, count); break; }
                    node.nodeValue = full;
                    completedChars += full.length;
                    nodeIndex++;
                }

                if (revealed >= totalChars) {
                    typingRaf = null;
                    typingDone = true;
                    syncChoicesVisibility();
                    if (autoMode && beatIndex < beats.length - 1) {
                        cancelAuto();
                        autoTimer = setTimeout(() => nextBeat(), computeAutoDelay(totalChars));
                    }
                    return;
                }
                typingRaf = requestAnimationFrame(step);
            };
            typingRaf = requestAnimationFrame(step);
        }

        function finishTyping() {
            if (!typingDone) {
                stopTyping();
                textEl.innerHTML = currentBeatFullHtml;
                syncChoicesVisibility();
            }
        }

        const actorSeatMap = new Map(); // name -> seatIdx (0..3)
        const sceneOutfitMap = new Map(); // `${era}|${name}` -> { period, framing, location }

        const ACTOR_EXIT_RE = /(?:转身(?:离去|离开|走远|走出|走入|步入|消失|踏出|掠出|飞走)|拂袖(?:而去|离去)|快步(?:离去|离开|走出)|缓步(?:离去|离开|走出)|大步(?:离去|离开|走出)|推门(?:而出|离去|离开)|关上(?:房门|殿门|院门|木门)?(?:离去|离开)|夺门而出|破空(?:而去|离去)|化作(?:一道|一抹)?(?:流光|残影|遁光|黑影|金光|银光|剑光)?(?:离去|远去|遁走|消失|掠去)|身影(?:渐行渐远|消失在|消散在|隐入|没入|彻底消失|淡去)|背影(?:消失在|隐入|渐行渐远)|离开了(?:这里|房间|大殿|营帐|办公室|宿舍|学院|小院|木屋|酒馆|视线)|走出了(?:房间|大殿|营帐|办公室|宿舍|小院|木屋|酒馆|大门|殿门|房门)|退了下去|躬身退下|行礼退下|告辞(?:离去|离开|而去)|先行(?:一步|离去|离开|告退)|扬长而去|绝尘而去|头也不回地(?:离开|离去|走了)|消失在(?:夜色|视野|视线|尽头|门外|走廊|风雪|迷雾|树林|街道))/;
        const SOLO_SCENE_SHIFT_RE = /(?:独自(?:一人)?(?:回到|来到|前往|走进|离开|踏入|返回)|告别了?众人|辞别了?众人)/;
        const EXPLICIT_ENTRANCE_RE = /(?:推门(?:而入|进来|走进)|破门而入|从(?:门外|殿外|帐外|窗外|暗处|阴影中|远处|林中|天边|半空|楼梯|走廊)(?:走来|走进|步入|踏入|掠来|落下|现身|走出)|缓步走来|快步走来|迎面走来|款步走来|大步走来|走了进来|走了过来|出现在(?:门口|视野|视线|面前|身前|殿内|房中)|现身于|降临在)/;
        const EXPLICIT_OUTFIT_CHANGE_RE = /(?:换上|换了身|褪去|脱下|披上|穿上|神装加身|斗铠附体|比基尼|泳装|睡衣|睡裙|浴袍|婚纱|晚礼服)/;

        function registerActor(name, rec) {
            retiringActors.get(name)?.remove();
            retiringActors.delete(name);
            actorNodes.set(name, rec);
        }

        function retireActorNode(name, immediate = false) {
            const rec = actorNodes.get(name);
            actorNodes.delete(name);
            actorSeatMap.delete(name);
            if (rec) rec.swapToken = (rec.swapToken || 0) + 1;
            if (!rec || !rec.el) return;
            if (immediate || !rec.el.parentNode) {
                try { rec.el.remove(); } catch {}
                return;
            }
            rec.el.removeAttribute('data-actor');
            rec.el.setAttribute('data-exiting-actor', name);
            rec.el.classList.remove('is-active', 'is-dimmed', 'is-entered');
            rec.el.classList.add('is-exiting');
            retiringActors.set(name, rec.el);
            setTimeout(() => {
                if (retiringActors.get(name) === rec.el) retiringActors.delete(name);
                rec.el.remove();
            }, 210);
        }

        function clearActors(immediate = false) {
            actorOrder.length = 0;
            actorSeatMap.clear();
            actorRecentSlugs.clear();
            if (immediate) {
                retiringActors.clear();
                actorNodes.clear();
                actorsEl.innerHTML = '';
                return;
            }
            for (const nm of Array.from(actorNodes.keys())) {
                retireActorNode(nm, false);
            }
        }

        function hasActiveDirectorStage(beatDirSnap = null) {
            if (beatDirSnap) {
                return Boolean(
                    beatDirSnap.hasCharacterDirectorActivity
                    || beatDirSnap.slots?.left
                    || beatDirSnap.slots?.center
                    || beatDirSnap.slots?.right
                    || beatDirSnap.hiddenProtagonist
                );
            }
            const dState = options?.directorState;
            if (!dState) return false;
            const hasCharCmd = Array.isArray(dState.lastCommands) && dState.lastCommands.some((c) =>
                c && (c.type === 'show' || c.type === 'hide' || c.type === 'clear' || c.type === 'outfit' || c.type === 'expr' || c.type === 'focus')
            );
            return Boolean(
                hasCharCmd
                || dState.slots?.left
                || dState.slots?.center
                || dState.slots?.right
                || dState.hiddenProtagonist
            );
        }

        function getDirectorResolvedActors(activeSpeaker, beatDirSnap = null, activeIsUser = false, liveState = getState(api)) {
            const dState = options?.directorState;
            const dMatcher = options?.matcher;
            if (!beatDirSnap && !dState) return [];
            const snap = beatDirSnap || dState.getSnapshot();
            const era = snap.era || dState?.era || 'D1';
            const resolvedSlotItems = [];
            for (const slotKey of ['left', 'center', 'right']) {
                const s = snap.slots?.[slotKey];
                if (!s) continue;
                const charName = s.character || s.match?.canonicalName || s.match?.character || slotKey;
                const isProtagActor = Boolean(s.isProtagonist || dState?.isProtagonist?.(charName));
                let customProtagSp = null;
                if (isProtagActor) {
                    customProtagSp = resolveStageActorSprite(charName, true, {
                        era,
                        state: liveState,
                        mood: s.mood || '',
                        ageStage: s.stage || '',
                        outfit: s.outfit || '',
                        framing: s.framing || '',
                    }, liveState);
                }
                if (customProtagSp && customProtagSp.url) {
                    resolvedSlotItems.push({ slotKey, s, customSp: customProtagSp, isProtagActor });
                } else if (!isProtagActor && s.match?.matched && s.match.urls?.length) {
                    resolvedSlotItems.push({ slotKey, s, customSp: null, isProtagActor: false });
                } else if (isProtagActor && !dState?.settings?.showProtagonistSprite) {
                    continue;
                } else if (isProtagActor && s.match?.matched && s.match.urls?.length && userSpriteCfg.mode === 'auto' && userSpriteCfg.enabled) {
                    resolvedSlotItems.push({ slotKey, s, customSp: null, isProtagActor: true });
                }
            }
            if (resolvedSlotItems.length === 0) return [];
            const totalSeats = resolvedSlotItems.length;
            const framings = resolvedSlotItems.map(({ s, customSp }) => customSp?.framing || s.match?.entry?.framing || s.framing || '半身');
            const computedSlots = computeSlotLayout(totalSeats, framings);
            const spNorm = String(activeSpeaker || '').trim();
            const spPool = spNorm && dMatcher?.resolveCharacterPool ? dMatcher.resolveCharacterPool(spNorm, era) : null;
            const spCanon = spPool?.record?.name || spNorm;
            const spIsUserVoice = Boolean(
                activeIsUser
                || spNorm === '我'
                || spNorm === '你'
                || spNorm === '主角'
                || (spNorm && dState?.isProtagonist?.(spNorm))
            );
            const focusRaw = String(snap.focusCharacter || '').trim();
            const focusPool = focusRaw && dMatcher?.resolveCharacterPool ? dMatcher.resolveCharacterPool(focusRaw, era) : null;
            const focusCanon = focusPool?.record?.name || focusRaw;

            const mapped = resolvedSlotItems.map(({ slotKey, s, customSp, isProtagActor }, idx) => {
                const m = s.match || {};
                const charName = s.character || customSp?.canonicalName || m.canonicalName || m.character || slotKey;
                const canonName = customSp?.canonicalName || m.canonicalName || m.character || charName;
                const isSpeaking = Boolean(
                    (isProtagActor && spIsUserVoice)
                    || (spNorm && (
                        spNorm === charName
                        || spNorm === canonName
                        || (spCanon && (spCanon === charName || spCanon === canonName))
                    ))
                );
                const slotPos = computedSlots[idx] || computedSlots[0];
                const spriteObj = customSp ? customSp : {
                    url: m.urls[0],
                    fallbacks: m.urls.slice(1),
                    framing: m.entry?.framing || s.framing || '半身',
                    period: m.entry?.period || s.outfit || '',
                    desc: m.entry?.desc || '',
                    slug: m.entry?.file || charName,
                    canonicalName: canonName,
                    autoMirror: Boolean(m.autoMirror),
                    entry: m.entry,
                };
                return {
                    name: charName,
                    canonicalName: canonName,
                    slotKey,
                    castIdx: idx,
                    isSpeaking,
                    isNarFocus: Boolean(focusCanon && (focusCanon === charName || focusCanon === canonName)),
                    isFocused: false,
                    lockedPeriod: spriteObj.period || '',
                    lockedFraming: spriteObj.framing || '半身',
                    moodHint: s.mood || '平静',
                    gbFp: '',
                    slot: Object.assign({}, slotPos),
                    sprite: spriteObj,
                };
            });

            const anySpeaking = mapped.some((it) => it.isSpeaking);
            const anyNarFocus = !anySpeaking && totalSeats > 1 && mapped.some((it) => it.isNarFocus);
            for (const it of mapped) {
                if (anySpeaking) {
                    it.isFocused = it.isSpeaking;
                } else if (anyNarFocus) {
                    it.isFocused = it.isNarFocus;
                } else {
                    it.isFocused = totalSeats === 1;
                }
            }
            return mapped;
        }

        function buildTurnCast(state) {
            rebuildBeatDirectorTimeline(state);
            turnCast.length = 0;
            const assets = getAssets();
            if (!assets) return;

            // 导演指令优先：本轮有 [登场]/[表情]/[换装]/[清场] 时严格服从导演状态机，绝不扫旁白乱猜角色！
            if (hasActiveDirectorStage()) {
                const dirActors = getDirectorResolvedActors('', null, false, state);
                for (let i = 0; i < dirActors.length; i++) {
                    const a = dirActors[i];
                    turnCast.push({
                        name: a.name,
                        isUser: false,
                        isShadow: false,
                        sampleSp: a.sprite,
                        firstBeat: 0,
                        aliases: [a.name, a.canonicalName].filter(Boolean),
                    });
                }
                return;
            }

            const era = state?.era || 'D1';
            const rawCandidates = [];
            const playerRealName = String(state?.player?.name || '').trim();
            const personaName = readHostPersonaName();

            for (let i = 0; i < beats.length; i++) {
                const b = beats[i];
                if (!b || (b.kind !== 'talk' && b.kind !== 'psych') || !b.speaker) continue;
                if (rawCandidates.some((c) => c.name === b.speaker)) continue;
                const scAge = b.scene?.ageHint || '';
                if (b.isUser) {
                    const testSp = resolveStageActorSprite(b.speaker, true, { era, text: scAge }, state);
                    if (!testSp) continue;
                    rawCandidates.push({ name: b.speaker, isUser: true, isShadow: false, sampleSp: testSp, firstBeat: i });
                } else {
                    const lockedOutfit = sceneOutfitMap.get(`${era}|${b.speaker}`) || null;
                    const ownAgeStage = findCharacterAgeStage(b.speaker, state);
                    const testSp = assets.resolveSprite(b.speaker, {
                        era,
                        state,
                        text: b.text || '',
                        ageStage: ownAgeStage || scAge,
                        preferredPeriod: lockedOutfit?.period || '',
                        preferredFraming: lockedOutfit?.framing || '',
                        allowNpcFallback: false,
                    });
                    if (!testSp) continue;
                    rawCandidates.push({
                        name: b.speaker,
                        isUser: false,
                        isShadow: Boolean(testSp.isNpcShadow),
                        sampleSp: testSp,
                        firstBeat: i,
                    });
                }
            }

            // 非导演模式兜底：仅对本轮明确在场（state.relationships 中 present !== false）的具名角色做旁白补全，绝不跨纪元瞎抓无关人名
            function findExistingCanonEntry(canonName, matchedToken) {
                for (const c of rawCandidates) {
                    if (c.name === canonName || (matchedToken && c.name === matchedToken)) return c;
                    if (!c.isUser && !c.isShadow && c.sampleSp?.canonicalName === canonName) return c;
                }
                return null;
            }

            const narCandidateNames = new Map();
            const relList = Array.isArray(state?.relationships) ? state.relationships : [];
            for (const rel of relList) {
                if (rel?.present === false) continue;
                const rName = String(rel?.name || '').trim();
                if (!rName) continue;
                const ex = findExistingCanonEntry(rName, rName);
                if (ex) {
                    if (!Array.isArray(ex.aliases)) ex.aliases = [ex.name];
                    if (!ex.aliases.includes(rName)) ex.aliases.push(rName);
                    continue;
                }
                for (let bi = 0; bi < beats.length; bi++) {
                    const b = beats[bi];
                    if (b && b.kind === 'narration' && b.text && b.text.includes(rName)) {
                        narCandidateNames.set(rName, { firstBeat: bi, tokens: new Set([rName]) });
                        break;
                    }
                }
            }

            for (const [rName, metaInfo] of narCandidateNames.entries()) {
                if (rawCandidates.some((c) => c.name === rName)) continue;
                const firstB = beats[metaInfo.firstBeat];
                const scAge = firstB?.scene?.ageHint || '';
                const lockedOutfit = sceneOutfitMap.get(`${era}|${rName}`) || null;
                const ownAgeStage = findCharacterAgeStage(rName, state);
                const testSp = assets.resolveSprite(rName, {
                    era,
                    state,
                    text: firstB?.text || '',
                    ageStage: ownAgeStage || scAge,
                    preferredPeriod: lockedOutfit?.period || '',
                    preferredFraming: lockedOutfit?.framing || '',
                    allowNpcFallback: false,
                });
                if (!testSp || testSp.isNpcShadow) continue;
                rawCandidates.push({
                    name: rName,
                    aliases: Array.from(metaInfo.tokens),
                    isUser: false,
                    isShadow: false,
                    sampleSp: testSp,
                    firstBeat: metaInfo.firstBeat,
                });
            }

            rawCandidates.sort((a, b) => (a.firstBeat ?? 0) - (b.firstBeat ?? 0));

            // 立绘形式纯净度：只要本轮已有正式角色立绘登场，就过滤掉路人“黑影NPC”剪影，避免正经角色旁挤着黑影纸片人违和抢位；仅纯路人对手戏保留最多 1 个剪影
            const hasRealCharacter = rawCandidates.some((c) => !c.isShadow);
            let shadowKept = 0;
            for (const c of rawCandidates) {
                if (c.isShadow) {
                    if (hasRealCharacter || shadowKept >= 1) continue;
                    shadowKept++;
                }
                turnCast.push({ name: c.name, aliases: c.aliases || [c.name], isUser: c.isUser, isShadow: c.isShadow });
                // 在楼层建立演员表时立即提前后台预取首张立绘，避免等到该角色开口那一拍才开始下载导致迟滞晚出！
                if (c.sampleSp && c.sampleSp.url) {
                    preloadImage(c.sampleSp.url, c.sampleSp.fallbacks || []);
                }
            }
        }

        function getActorTokens(actorName) {
            const c = turnCast.find((x) => x.name === actorName);
            const list = (c && Array.isArray(c.aliases) && c.aliases.length) ? c.aliases : [actorName];
            return list.filter(Boolean);
        }

        function textMentionsActor(text, actorName) {
            if (!text || !actorName) return false;
            const tokens = getActorTokens(actorName);
            for (let i = 0; i < tokens.length; i++) {
                if (text.includes(tokens[i])) return true;
            }
            return false;
        }

        function isExplicitActorExitBeat(beatIdx, actorName) {
            const b = beats[beatIdx];
            if (!b || b.kind !== 'narration' || !b.text) return false;
            if (!ACTOR_EXIT_RE.test(b.text)) return false;
            if (textMentionsActor(b.text, actorName)) return true;
            // 若紧跟在该角色台词之后且未提及其他角色名（如“她转身推门离去，消失在走廊尽头”），同样判定为该角色离场
            const prev = beatIdx > 0 ? beats[beatIdx - 1] : null;
            if (prev && (prev.kind === 'talk' || prev.kind === 'psych') && prev.speaker === actorName) {
                const mentionsOther = turnCast.some((c) => c.name !== actorName && textMentionsActor(b.text, c.name));
                if (!mentionsOther) return true;
            }
            return false;
        }

        function findRelationPresence(name, state) {
            const rels = Array.isArray(state?.relationships) ? state.relationships : [];
            for (const r of rels) {
                if (r && r.name === name && typeof r.present === 'boolean') {
                    return r.present;
                }
            }
            return null;
        }

        const ACTOR_PRESENCE_VERB_RE = /(?:走来|走近|走入|走进|走出|走上|走过|走下|步入|踏入|踏出|迈步|快步|缓步|推门|敲门|进门|现身|出现|映入眼帘|身影|站在|站着|立在|立于|坐在|坐着|坐下|躺在|躺着|靠在|靠着|倚在|倚着|蹲下|半跪|凑近|欺身|迎上|迎面|拦住|挡在|拦在|扶起|扶住|拉住|握住|牵着|抱着|端着|拿着|递来|递给|接过|拍了拍|揉了揉|摸了摸|看向|望向|盯着|凝视|注视|打量|扫视|瞥了|抬眸|垂眸|眨眼|转身|回头|侧身|开口|说道|问道|答道|回道|喝道|喊道|叫道|轻声|低声|冷声|沉声|柔声|笑道|一笑|微笑|浅笑|轻笑|冷笑|苦笑|冷哼|轻哼|挑眉|蹙眉|皱眉|叹息|叹了口气|点头|颔首|摇头|伸手|抬手|挥手|释放|亮起|浮现)/;

        function extractActorClauses(text, actorName) {
            if (!text || !actorName || !textMentionsActor(text, actorName)) return [];
            const tokens = getActorTokens(actorName);
            const sentences = String(text).split(/[。！？!?；;\n]+/);
            const matched = [];
            for (const s of sentences) {
                if (!s || !tokens.some((tk) => s.includes(tk))) continue;
                // 若单句内有逗号分句，提取包含该角色名及其紧邻后续动作的子句，杜绝张冠李戴把别人的动作/情绪算到该角色头上
                const subClauses = s.split(/[，,]+/);
                for (let i = 0; i < subClauses.length; i++) {
                    if (tokens.some((tk) => subClauses[i].includes(tk))) {
                        const seg = [subClauses[i]];
                        if (i + 1 < subClauses.length) {
                            const nextSub = subClauses[i + 1];
                            const mentionsOther = turnCast.some((c) => c.name !== actorName && textMentionsActor(nextSub, c.name));
                            if (!mentionsOther) seg.push(nextSub);
                        }
                        matched.push(seg.join('，'));
                    }
                }
            }
            return matched;
        }

        function isActorPhysicallyActiveInNarration(beatIdx, actorName) {
            const b = beats[beatIdx];
            if (!b || b.kind !== 'narration' || !b.text || !actorName) return false;
            const txt = b.text;
            if (!textMentionsActor(txt, actorName) || isExplicitActorExitBeat(beatIdx, actorName)) return false;
            const tokens = getActorTokens(actorName);
            const clauses = extractActorClauses(txt, actorName);
            if (!clauses.length) return false;
            for (const cl of clauses) {
                let matchedTk = '';
                let idxPos = -1;
                for (const tk of tokens) {
                    const p = cl.indexOf(tk);
                    if (p !== -1) {
                        matchedTk = tk;
                        idxPos = p;
                        break;
                    }
                }
                if (idxPos < 0) continue;
                const prefix = cl.slice(Math.max(0, idxPos - 10), idxPos);
                // 排除回忆、传闻、比较、不在场寻找、或作为他人目光/话语宾语的情况，杜绝人没到场立绘提前抢跑
                if (/(?:想起|想到|提起|提及|听说|传闻|仿佛|宛如|就像|酷似|关于|寻找|去找|等待|不见|未见|想念|思念|留给|送给|寄给|模仿)/.test(prefix)) {
                    continue;
                }
                const afterName = cl.slice(idxPos + matchedTk.length);
                if (/^(?:的(?:声音从远处|名号|名字|消息|传闻|传说|雕像|画像|照片|信件|手札|遗物|旧物|魂导器|手笔))/.test(afterName)) {
                    continue;
                }
                if (ACTOR_PRESENCE_VERB_RE.test(afterName) || ACTOR_PRESENCE_VERB_RE.test(prefix) || EXPLICIT_ENTRANCE_RE.test(cl)) {
                    return true;
                }
            }
            return false;
        }

        function hasExplicitEntranceLater(fromIdx, actorName) {
            const curSceneId = beats[fromIdx]?.sceneId ?? 0;
            for (let k = fromIdx + 1; k < beats.length; k++) {
                const b = beats[k];
                if (!b) continue;
                if ((b.sceneId ?? 0) !== curSceneId) break;
                if (b.kind !== 'narration' || !b.text || !textMentionsActor(b.text, actorName)) continue;
                const clauses = extractActorClauses(b.text, actorName);
                if (clauses.some((cl) => EXPLICIT_ENTRANCE_RE.test(cl))) {
                    return true;
                }
            }
            return false;
        }

        function lastActiveUpToCompat(lastActiveInSceneUpTo, sceneStartIdx) {
            return lastActiveInSceneUpTo >= 0 ? lastActiveInSceneUpTo : sceneStartIdx - 1;
        }

        function computeBeatStageCast(idx, state, activeSpeaker, narrationActiveSet) {
            const curBeat = beats[idx] || null;
            if (!curBeat || curBeat.kind === 'parallel_world') {
                return [];
            }
            const curSceneId = curBeat.sceneId ?? 0;
            // 计算当前场景段 [sceneStartIdx .. sceneEndIdx] 的起止边界，防止跨时间跳跃/换地图后把上一场景的旧角色死留在新场景里！
            let sceneStartIdx = idx;
            while (sceneStartIdx > 0 && (beats[sceneStartIdx - 1]?.sceneId ?? 0) === curSceneId) {
                sceneStartIdx--;
            }
            let sceneEndIdx = idx;
            while (sceneEndIdx + 1 < beats.length && (beats[sceneEndIdx + 1]?.sceneId ?? 0) === curSceneId) {
                sceneEndIdx++;
            }

            const narSet = narrationActiveSet instanceof Set
                ? narrationActiveSet
                : new Set(narrationActiveSet ? [narrationActiveSet] : []);
            const candidates = [];

            for (let cIdx = 0; cIdx < turnCast.length; cIdx++) {
                const c = turnCast[cIdx];
                const nm = c.name;
                let lastSpokenInSceneUpTo = -1;
                let lastActiveInSceneUpTo = -1;
                let lastSceneActive = -1;

                for (let i = sceneStartIdx; i <= sceneEndIdx; i++) {
                    const b = beats[i];
                    if (!b) continue;
                    const isSpoken = (b.kind === 'talk' || b.kind === 'psych') && b.speaker === nm;
                    const isMentioned = !isSpoken && isActorPhysicallyActiveInNarration(i, nm);
                    if (isSpoken || isMentioned) {
                        lastSceneActive = i;
                        if (i <= idx) {
                            lastActiveInSceneUpTo = i;
                            if (isSpoken) lastSpokenInSceneUpTo = i;
                        }
                    }
                }

                const isNarrationFocusedNow = narSet.has(nm) && !isExplicitActorExitBeat(idx, nm);

                // 若当前是首段场景（curSceneId === 0）且角色上一轮已在舞台、本段仍有戏份且无迟到入场描写，则平滑延续在场；
                // 若已经发生跨时间/跨地点场景切换（curSceneId > 0），则只有在新场景已出场（或从上一幕同行并在本段前两拍紧接出场且无迟到入场、非时间跳跃）的角色才保留！
                const alreadyOnStage = actorNodes.has(nm);
                if (lastActiveInSceneUpTo < 0 && !isNarrationFocusedNow) {
                    const willEnterLater = hasExplicitEntranceLater(idx, nm);
                    const carryFromPrevTurn = curSceneId === 0
                        && alreadyOnStage
                        && lastSceneActive >= 0
                        && !willEnterLater
                        && findRelationPresence(nm, state) !== false;
                    const carryAcrossSubScene = curSceneId > 0
                        && alreadyOnStage
                        && lastSceneActive >= 0
                        && lastSceneActive <= sceneStartIdx + 1
                        && !willEnterLater
                        && !(curBeat?.sceneBreak && curBeat.scene?.timeSkip);
                    if (!carryFromPrevTurn && !carryAcrossSubScene) {
                        continue;
                    }
                }

                // 当前正在开口或本拍旁白明确活跃（非离场句）时必定在场且高亮聚焦
                if (nm === activeSpeaker || isNarrationFocusedNow) {
                    candidates.push({
                        name: nm,
                        isUser: c.isUser,
                        castOrder: cIdx,
                        lastActive: idx,
                        focused: true,
                    });
                    continue;
                }

                // 1) 检查本场景段最近一次活跃之后到当前拍之间，是否出现了明确离场描写或主角独自转场
                let exited = false;
                const checkStart = Math.max(sceneStartIdx, lastSpokenInSceneUpTo >= 0 ? lastSpokenInSceneUpTo + 1 : lastActiveInSceneUpTo);
                for (let k = checkStart; k <= idx; k++) {
                    if (k > lastActiveInSceneUpTo && isExplicitActorExitBeat(k, nm)) {
                        exited = true;
                        break;
                    }
                    if (!c.isUser && k > lastActiveUpToCompat(lastActiveInSceneUpTo, sceneStartIdx) && beats[k]?.kind === 'narration' && SOLO_SCENE_SHIFT_RE.test(beats[k].text || '') && !textMentionsActor(beats[k].text || '', nm)) {
                        exited = true;
                        break;
                    }
                }
                if (exited) continue;

                // 2) 同步 <douluo_state> 在场标记：若状态明确 present === false 且该角色在本场景段的最后一句戏份已演完，立即退场
                const relPresent = findRelationPresence(nm, state);
                if (relPresent === false && idx > lastSceneActive && curSceneId === (beats[beats.length - 1]?.sceneId ?? 0)) {
                    continue;
                }

                // 3) 长段纯旁白自然退场：在本场景段最后一句戏份演完后，沉默超过阈值温和退场
                const silenceBeats = idx - Math.max(sceneStartIdx, lastActiveInSceneUpTo);
                const silenceThreshold = relPresent === true ? 16 : 9;
                if (idx > lastSceneActive && silenceBeats >= silenceThreshold) {
                    continue;
                }

                candidates.push({
                    name: nm,
                    isUser: c.isUser,
                    castOrder: cIdx,
                    lastActive: lastActiveInSceneUpTo,
                    focused: false,
                });
            }

            // 舞台同屏上限 4 人：若超过 4 人，优先保留当前聚焦角色与最近发言角色，让最早沉默的角色退场腾位
            if (candidates.length > 4) {
                candidates.sort((a, b) => {
                    if (a.focused !== b.focused) return a.focused ? -1 : 1;
                    return b.lastActive - a.lastActive;
                });
                candidates.length = 4;
            }

            candidates.sort((a, b) => a.castOrder - b.castOrder);
            return candidates;
        }

        function buildBeatMoodContext(idx, speakerName) {
            const parts = [];
            const prev = idx > 0 ? beats[idx - 1] : null;
            const cur = beats[idx] || null;
            if (cur && (cur.kind === 'talk' || cur.kind === 'psych') && cur.text) {
                parts.push(cur.text);
                // 仅提取上一拍旁白中真正描写 speakerName 本人的分句，彻底杜绝把前一句别人的愤怒/害羞/动作污染到当前说话人身上导致表情乱变！
                if (prev && prev.kind === 'narration' && prev.text && speakerName) {
                    const ownClauses = extractActorClauses(prev.text, speakerName);
                    if (ownClauses.length > 0) {
                        parts.push(ownClauses.join('，'));
                    }
                }
            } else if (cur && cur.kind === 'narration' && cur.text && speakerName) {
                const ownClauses = extractActorClauses(cur.text, speakerName);
                if (ownClauses.length > 0) {
                    parts.push(ownClauses.join('，'));
                }
            }
            return parts.join(' ');
        }

        function preloadUpcomingBeats(fromIdx, state) {
            clearTimeout(preloadTimer);
            preloadTimer = setTimeout(() => {
                if (!destroyed && isOpen) warmUpcomingBeats(fromIdx, state);
            }, 36);
        }

        function warmUpcomingBeats(fromIdx, state) {
            const assets = getAssets();
            const era = state?.era || 'D1';
            const end = Math.min(beats.length - 1, fromIdx + 4);
            for (let j = Math.max(0, fromIdx); j <= end; j++) {
                // 预加载按拍导演时间轴中的背景与角色立绘，切拍零延迟
                const tlSnap = beatDirectorTimeline[j];
                if (tlSnap) {
                    const bgUrls = tlSnap.background?.match?.urls;
                    if (Array.isArray(bgUrls) && bgUrls.length > 0) {
                        preloadImage(bgUrls[0], bgUrls.slice(1));
                    }
                    for (const sk of ['left', 'center', 'right']) {
                        const spUrls = tlSnap.slots?.[sk]?.match?.urls;
                        if (Array.isArray(spUrls) && spUrls.length > 0) {
                            preloadImage(spUrls[0], spUrls.slice(1));
                        }
                    }
                    if (tlSnap.hasDirectorActivity) continue;
                }
                if (!assets) continue;
                const b = beats[j];
                if (!b || (b.kind !== 'talk' && b.kind !== 'psych') || !b.speaker) continue;
                const outfitMem = sceneOutfitMap.get(`${era}|${b.speaker}`);
                const existing = actorNodes.get(b.speaker);
                const seatIdx = Math.max(0, turnCast.findIndex((c) => c.name === b.speaker));
                const seatSlots = computeSlotLayout(Math.max(1, turnCast.length));
                const ctxText = buildBeatMoodContext(j, b.speaker);
                const moodHint = assets.detectMoodFromText ? assets.detectMoodFromText(ctxText) : '';
                const sp = resolveStageActorSprite(b.speaker, !!b.isUser, {
                    era,
                    text: ctxText,
                    mood: moodHint,
                    ageStage: findCharacterAgeStage(b.speaker, state),
                    facingHint: seatSlots[seatIdx]?.facingHint || 'center',
                    preferredPeriod: existing?.lockedPeriod || outfitMem?.period || '',
                    preferredFraming: existing?.lockedFraming || outfitMem?.framing || '',
                    preferredSlug: existing?.sprite?.slug || '',
                    allowNpcFallback: false,
                }, state);
                if (sp && sp.url) preloadImage(sp.url, sp.fallbacks || []);
            }
        }

        function renderActorsForBeat(idx, state, beatDirSnap = null) {
            const assets = getAssets();
            if (!assets && !beatDirSnap) return;

            const curBeat = beats[idx] || null;
            const activeSpeaker = (curBeat && (curBeat.kind === 'talk' || curBeat.kind === 'psych')) ? curBeat.speaker : '';
            const activeIsUser = !!(curBeat && curBeat.isUser);
            const era = state?.era || 'D1';
            const curLoc = String(lastScene?.location || state?.location || '');

            // 导演指令严格优先（按拍时间轴）：本拍仅显示截至本拍生效的 [登场]/[表情]/[换装]/[退场]/[清场]，绝不提前剧透后续拍的角色！
            if (hasActiveDirectorStage(beatDirSnap)) {
                const dirResolved = getDirectorResolvedActors(activeSpeaker, beatDirSnap, activeIsUser, state);
                const keepNames = new Set(dirResolved.map((it) => it.name));
                actorOrder.length = 0;
                for (const it of dirResolved) actorOrder.push(it.name);

                for (const nm of Array.from(actorNodes.keys())) {
                    if (!keepNames.has(nm)) retireActorNode(nm, false);
                }
                if (dirResolved.length === 0) {
                    clearActors(false);
                    return;
                }

                const anyFocused = dirResolved.length > 1 && dirResolved.some((it) => it.isFocused);
                dirResolved.forEach((item) => {
                    const slot = item.slot;
                    let rec = actorNodes.get(item.name);
                    if (!rec) {
                        const doc = getHostDoc();
                        const wrap = doc.createElement('div');
                        wrap.className = 'dl-gal-actor';
                        wrap.dataset.actor = item.name;
                        wrap.dataset.framing = item.sprite.framing || '半身';

                        const imgA = doc.createElement('img');
                        const imgB = doc.createElement('img');
                        imgA.alt = item.name;
                        imgB.alt = item.name;
                        imgA.decoding = 'async';
                        imgB.decoding = 'async';
                        applyFramingClasses(imgA, item.sprite.framing);
                        let fbIdx = 0;
                        let enteredOnce = false;
                        const fbs = item.sprite.fallbacks || [];
                        const revealActorSmoothly = () => {
                            if (enteredOnce || !wrap.parentNode || wrap.classList.contains('is-exiting')) return;
                            enteredOnce = true;
                            if (imageCache.size >= 64) {
                                const first = imageCache.keys().next().value;
                                imageCache.delete(first);
                            }
                            if (imgA.src) imageCache.set(imgA.src, true);
                            requestAnimationFrame(() => {
                                if (wrap.parentNode && !wrap.classList.contains('is-exiting')) {
                                    wrap.classList.add('is-entered');
                                }
                            });
                        };
                        imgA.onload = () => {
                            if (typeof imgA.decode === 'function') {
                                imgA.decode().then(revealActorSmoothly).catch(revealActorSmoothly);
                            } else {
                                revealActorSmoothly();
                            }
                        };
                        imgA.onerror = () => {
                            if (fbIdx < fbs.length) imgA.src = fbs[fbIdx++];
                            else revealActorSmoothly();
                        };
                        imgA.src = item.sprite.url;
                        imgA.classList.add('is-shown');
                        wrap.appendChild(imgA);
                        wrap.appendChild(imgB);
                        actorsEl.appendChild(wrap);

                        rec = {
                            name: item.name,
                            el: wrap,
                            img: imgA,
                            imgA,
                            imgB,
                            activeImgSlot: 'a',
                            sprite: item.sprite,
                            lockedPeriod: item.lockedPeriod || '',
                            lockedFraming: item.lockedFraming || item.sprite.framing || '',
                            slotIndex: item.castIdx,
                            swapToken: 0,
                            lastMood: item.moodHint || '平静',
                            lastEra: era,
                            lastGbFp: '',
                        };
                        registerActor(item.name, rec);
                        recordActorSlug(item.name, item.sprite.slug);
                        const isCachedOrHeadless = imageCache.has(item.sprite.url)
                            || (imgA.complete && imgA.naturalWidth > 0)
                            || typeof Image !== 'function'
                            || Boolean(root?.navigator?.userAgent && /linkedom|jsdom|node/i.test(String(root.navigator.userAgent)));
                        if (isCachedOrHeadless) revealActorSmoothly();
                        else setTimeout(revealActorSmoothly, 2500);
                    } else {
                        if (rec.sprite?.url !== item.sprite.url) {
                            swapImgSmooth(rec, item.sprite.url, item.sprite.fallbacks || [], item.sprite.framing);
                            recordActorSlug(item.name, item.sprite.slug);
                        }
                        rec.sprite = item.sprite;
                        rec.lockedPeriod = item.lockedPeriod || rec.lockedPeriod || '';
                        rec.lockedFraming = item.lockedFraming || item.sprite.framing || rec.lockedFraming || '';
                        rec.lastMood = item.moodHint || rec.lastMood || '平静';
                        rec.lastEra = era;
                        rec.slotIndex = item.castIdx;
                    }

                    rec.el.style.setProperty('--gal-left', `${slot.left}%`);
                    rec.el.style.setProperty('--gal-scale', String(slot.scale));
                    rec.el.style.setProperty('--gal-bottom', `${slot.bottomVh}vh`);
                    rec.el.style.setProperty('--gal-height', slot.heightCss);

                    const shouldDim = anyFocused && !item.isFocused;
                    rec.el.classList.toggle('is-active', Boolean(item.isFocused));
                    rec.el.classList.toggle('is-dimmed', Boolean(shouldDim));
                    rec.el.classList.toggle('is-mirrored', Boolean(item.sprite?.autoMirror));
                    rec.el.style.zIndex = item.isFocused ? '30' : (shouldDim ? '10' : String(16 + item.castIdx));
                });
                return;
            }

            // 旁白如果明确描写某位本轮在场角色的神态/动作（排除回忆/传闻与提前抢跑），才让该角色登场亮起
            let narrationMentioned = '';
            if (!activeSpeaker && curBeat && curBeat.kind === 'narration' && curBeat.text) {
                for (let k = 0; k < turnCast.length; k++) {
                    const candName = turnCast[k].name;
                    if (isActorPhysicallyActiveInNarration(idx, candName)) {
                        narrationMentioned = candName;
                        break;
                    }
                }
            }

            // 计算当前拍实际在场角色（支持离场词淡出、present:false 退场、长旁白退场与平行世界清场）
            const stageCast = computeBeatStageCast(idx, state, activeSpeaker, narrationMentioned);
            const seenNames = new Set(stageCast.map((c) => c.name));
            actorOrder.length = 0;
            for (const c of stageCast) actorOrder.push(c.name);

            for (const nm of Array.from(actorNodes.keys())) {
                if (!seenNames.has(nm)) {
                    retireActorNode(nm, false);
                }
            }

            if (actorOrder.length === 0) {
                clearActors(false);
                return;
            }

            // 稳定座位分配：按当前真实在场人数计算居中对称席位（1人居50%、2人26/74%、3人17/50/83%），不因后续待登场角色把单人挤向边缘
            const totalSeats = Math.max(1, Math.min(4, actorOrder.length));
            const usedSeats = new Set();
            for (const nm of actorOrder) {
                const prevSeat = actorSeatMap.get(nm);
                if (Number.isInteger(prevSeat) && prevSeat >= 0 && prevSeat < totalSeats && !usedSeats.has(prevSeat)) {
                    usedSeats.add(prevSeat);
                } else {
                    actorSeatMap.delete(nm);
                }
            }
            for (const nm of actorOrder) {
                if (!actorSeatMap.has(nm)) {
                    const preferred = Math.min(totalSeats - 1, Math.max(0, turnCast.findIndex((c) => c.name === nm)));
                    if (!usedSeats.has(preferred)) {
                        actorSeatMap.set(nm, preferred);
                        usedSeats.add(preferred);
                    } else {
                        for (let s = 0; s < totalSeats; s++) {
                            if (!usedSeats.has(s)) {
                                actorSeatMap.set(nm, s);
                                usedSeats.add(s);
                                break;
                            }
                        }
                    }
                }
            }
            const baseSlots = computeSlotLayout(totalSeats);

            const focusActor = activeSpeaker || narrationMentioned;
            const activeGbMap = (() => {
                try {
                    const es = root?.DouluoEraSwitch || getHostWin()?.DouluoEraSwitch;
                    if (es && typeof es.getGenderbend === 'function') return es.getGenderbend() || {};
                } catch {}
                return state?.genderbends || {};
            })();
            const activeGbFp = JSON.stringify(activeGbMap || {});
            const resolvedList = actorOrder.map((nm) => {
                const castEntry = turnCast.find((c) => c.name === nm);
                const castIdx = actorSeatMap.get(nm) ?? 0;
                const isUserActor = Boolean(castEntry?.isUser);
                const existing = actorNodes.get(nm);
                const isSpeaking = nm === activeSpeaker;
                const isFocused = nm === focusActor;
                const ctxText = isFocused ? buildBeatMoodContext(idx, nm) : '';
                const detectedMood = isFocused && ctxText && assets.detectMoodFromText
                    ? assets.detectMoodFromText(ctxText)
                    : '';
                const relInfo = findCharacterRelation(nm, state);
                const ageStage = findCharacterAgeStage(nm, state);
                const facingHint = baseSlots[castIdx]?.facingHint || 'center';

                const isCharGb = Boolean(assets.isCharacterGenderbent && assets.isCharacterGenderbent(nm, activeGbMap, state));
                const outfitKey = `${era}|${isCharGb ? 'F|' : ''}${nm}`;
                const savedOutfit = sceneOutfitMap.get(outfitKey);
                const explicitCostumeChange = Boolean(ctxText && EXPLICIT_OUTFIT_CHANGE_RE.test(ctxText));

                const spExisting = existing?.sprite || null;
                const dStateRef = options?.directorState;
                const dMatcherRef = options?.matcher;
                const canonPoolRef = dMatcherRef?.resolveCharacterPool?.(nm, era);
                const canonNmRef = canonPoolRef?.record?.name || nm;
                const manualWardrobe = dStateRef?.wardrobe?.get(canonNmRef) || dStateRef?.wardrobe?.get(nm) || null;
                const wardrobeFp = manualWardrobe ? `${manualWardrobe.outfit || ''}|${manualWardrobe.stage || ''}|${manualWardrobe.exactFile || ''}|${manualWardrobe.lockedByUser ? 1 : 0}` : '';
                const gbChanged = Boolean(existing && (existing.lastGbFp !== activeGbFp || existing.lastWardrobeFp !== wardrobeFp));
                const lockedPeriod = (explicitCostumeChange || gbChanged || manualWardrobe?.lockedByUser)
                    ? (manualWardrobe?.outfit || '')
                    : (existing?.lockedPeriod || savedOutfit?.period || (spExisting?.period && spExisting.period !== '表情差分' ? spExisting.period : ''));
                const lockedFraming = (explicitCostumeChange || gbChanged || manualWardrobe?.lockedByUser)
                    ? ''
                    : (existing?.lockedFraming || savedOutfit?.framing || spExisting?.framing || '');

                let sp = gbChanged ? null : spExisting;
                const prevMood = existing?.lastMood || 'neutral';
                const effectiveMood = detectedMood || (isSpeaking ? 'neutral' : prevMood);
                const eraChanged = Boolean(existing && existing.lastEra !== era);
                const hasActionHit = Boolean(isFocused && ctxText && /抱书|执笔|扶额|捂脸|挡脸|歪头|托腮|叉腰|拢发|摇尾|拔剑|战损|掩唇|捂嘴|鼓腮|出鞘|执剑|挥锤|推镜|吐舌|释放武魂|亮出魂环|斗铠附体/.test(ctxText));
                // 表情切换法则：角色首次登场、时代/娘化/衣橱换装切换，或当前聚焦角色情绪变化/做出标志动作时，在同套装内流畅切换差分表情！
                const shouldSwitchExpression = !sp
                    || eraChanged
                    || gbChanged
                    || explicitCostumeChange
                    || (isFocused && effectiveMood !== prevMood)
                    || (isSpeaking && hasActionHit);

                if (shouldSwitchExpression) {
                    sp = resolveStageActorSprite(nm, isUserActor, {
                        era,
                        state,
                        genderbendMap: activeGbMap,
                        genderbend: isCharGb,
                        text: ctxText,
                        mood: effectiveMood,
                        ageStage: manualWardrobe?.stage || ageStage,
                        outfit: manualWardrobe?.outfit || relInfo?.outfit || '',
                        exactFile: manualWardrobe?.exactFile || '',
                        title: relInfo?.title || '',
                        facingHint,
                        preferredPeriod: lockedPeriod,
                        preferredFraming: effectiveMood === 'neutral' && !hasActionHit ? lockedFraming : '',
                        preferredSlug: gbChanged ? '' : (existing?.sprite?.slug || ''),
                        allowNpcFallback: !(isSpeaking && activeIsUser),
                    }, state);
                }

                const nextPeriod = (sp?.period && sp.period !== '表情差分')
                    ? sp.period
                    : (lockedPeriod || sp?.period || '');
                const nextFraming = lockedFraming || sp?.framing || '';
                if (sp && !sp.isNpcShadow && nextPeriod) {
                    sceneOutfitMap.set(outfitKey, {
                        period: nextPeriod,
                        framing: nextFraming,
                        location: curLoc,
                    });
                }

                return {
                    name: nm,
                    sprite: sp,
                    lockedPeriod: nextPeriod,
                    lockedFraming: nextFraming,
                    isSpeaking,
                    isFocused,
                    castIdx,
                    moodHint: shouldSwitchExpression ? effectiveMood : prevMood,
                    gbFp: activeGbFp,
                    wardrobeFp,
                };
            }).filter((item) => item.sprite && item.sprite.url);

            const slotFramings = new Array(totalSeats).fill('');
            for (const item of resolvedList) {
                // 同一角色在场期间锁死首次登场景别高度与底边锚点，换差分时绝不上下蹦跳
                slotFramings[item.castIdx] = item.lockedFraming || item.sprite.framing || '';
            }
            const finalSlots = computeSlotLayout(totalSeats, slotFramings);

            resolvedList.forEach((item) => {
                const slot = finalSlots[item.castIdx] || finalSlots[0];
                let rec = actorNodes.get(item.name);
                if (!rec) {
                    const doc = getHostDoc();
                    const wrap = doc.createElement('div');
                    wrap.className = 'dl-gal-actor';
                    wrap.dataset.actor = item.name;
                    const imgA = doc.createElement('img');
                    const imgB = doc.createElement('img');
                    imgA.alt = item.name;
                    imgB.alt = item.name;
                    imgA.decoding = 'async';
                    imgB.decoding = 'async';
                    applyFramingClasses(imgA, item.sprite.framing);
                    let fbIdx = 0;
                    let enteredOnce = false;
                    const fbs = item.sprite.fallbacks || [];
                    const revealActorSmoothly = () => {
                        if (enteredOnce || !wrap.parentNode || wrap.classList.contains('is-exiting')) return;
                        enteredOnce = true;
                        if (imageCache.size >= 64) {
                            const first = imageCache.keys().next().value;
                            imageCache.delete(first);
                        }
                        if (imgA.src) imageCache.set(imgA.src, true);
                        requestAnimationFrame(() => {
                            if (wrap.parentNode && !wrap.classList.contains('is-exiting')) {
                                wrap.classList.add('is-entered');
                            }
                        });
                    };
                    imgA.onload = () => {
                        if (typeof imgA.decode === 'function') {
                            imgA.decode().then(revealActorSmoothly).catch(revealActorSmoothly);
                        } else {
                            revealActorSmoothly();
                        }
                    };
                    imgA.onerror = () => {
                        if (fbIdx < fbs.length) imgA.src = fbs[fbIdx++];
                        else revealActorSmoothly();
                    };
                    imgA.src = item.sprite.url;
                    imgA.classList.add('is-shown');
                    wrap.appendChild(imgA);
                    wrap.appendChild(imgB);
                    actorsEl.appendChild(wrap);
                    rec = {
                        el: wrap,
                        img: imgA,
                        imgA,
                        imgB,
                        activeImgSlot: 'a',
                        sprite: item.sprite,
                        lockedPeriod: item.lockedPeriod || item.sprite.period || '',
                        lockedFraming: item.lockedFraming || item.sprite.framing || '',
                        slotIndex: item.castIdx,
                        swapToken: 0,
                        lastMood: item.moodHint || 'neutral',
                        lastEra: era,
                        lastGbFp: item.gbFp || '',
                        lastWardrobeFp: item.wardrobeFp || '',
                    };
                    registerActor(item.name, rec);
                    recordActorSlug(item.name, item.sprite.slug);
                    const isCachedOrHeadless = imageCache.has(item.sprite.url)
                        || (imgA.complete && imgA.naturalWidth > 0)
                        || typeof Image !== 'function'
                        || Boolean(root?.navigator?.userAgent && /linkedom|jsdom|node/i.test(String(root.navigator.userAgent)));
                    if (isCachedOrHeadless) {
                        revealActorSmoothly();
                    } else {
                        // 等待真实图片下载解码完成后再淡入登场，避免 320ms 强行显形导致半截加载或晚一拍闪现（2500ms 兜底防极端网络卡死）
                        setTimeout(revealActorSmoothly, 2500);
                    }
                } else {
                    if (rec.sprite?.url !== item.sprite.url) {
                        swapImgSmooth(rec, item.sprite.url, item.sprite.fallbacks || [], item.sprite.framing);
                        recordActorSlug(item.name, item.sprite.slug);
                    }
                    rec.sprite = item.sprite;
                    if (item.lockedPeriod) rec.lockedPeriod = item.lockedPeriod;
                    if (!rec.lockedFraming && item.sprite.framing) rec.lockedFraming = item.sprite.framing;
                    rec.lastMood = item.moodHint || rec.lastMood || 'neutral';
                    rec.lastEra = era;
                    rec.lastGbFp = item.gbFp || '';
                    rec.lastWardrobeFp = item.wardrobeFp || '';
                    rec.slotIndex = item.castIdx;
                }

                rec.el.style.setProperty('--gal-left', `${slot.left}%`);
                rec.el.style.setProperty('--gal-scale', String(slot.scale));
                rec.el.style.setProperty('--gal-bottom', `${slot.bottomVh}vh`);
                rec.el.style.setProperty('--gal-height', slot.heightCss);

                const anyFocused = resolvedList.length > 1 && resolvedList.some((it) => it.isFocused);
                const shouldDim = anyFocused && !item.isFocused;
                rec.el.classList.toggle('is-active', Boolean(item.isFocused));
                rec.el.classList.toggle('is-dimmed', Boolean(shouldDim));
                rec.el.classList.toggle('is-mirrored', Boolean(item.sprite?.autoMirror));
                rec.el.style.zIndex = item.isFocused ? '30' : (shouldDim ? '10' : String(16 + item.castIdx));
            });

            // 预加载后续 2-3 句立绘，切换零卡顿
            preloadUpcomingBeats(idx, state);
        }

        function renderBeat(idx, instant = false) {
            const state = getState(api);
            if (!beats.length) {
                dialogHeadEl.classList.add('is-empty');
                speakerEl.textContent = '';
                textEl.innerHTML = '<span style="opacity:0.76">暂无可显示的对话内容。你可以在下方直接输入开始演绎，或点击右上角「开局设置 / 场景 / 衣橱」。</span>';
                speakerTagEl.style.display = 'none';
                textEl.classList.remove('is-psych');
                textEl.textContent = '等待剧情消息…发送行动或点击右上角指南针打开开局设置。';
                progressEl.textContent = '0 / 0';
                nextHintEl.textContent = '';
                clearActors();
                syncChoicesVisibility();
                return;
            }

            beatIndex = Math.max(0, Math.min(beats.length - 1, idx));
            const beat = beats[beatIndex];
            lastReadBeatSig = computeBeatSig(beat);
            if (lastGoodSnapshot && beats.length > 0) {
                lastGoodSnapshot.beatIndex = beatIndex;
            }
            saveReadingProgress();
            const bubbles = getBubbles();

            if (beat.kind === 'talk' || beat.kind === 'psych') {
                dialogHeadEl.classList.remove('is-empty');
                speakerEl.textContent = beat.speaker || '';
                let accent = '';
                let tagText = '';
                if (bubbles && typeof bubbles.resolveBubbleTheme === 'function') {
                    try {
                        const th = bubbles.resolveBubbleTheme(beat.speakerMeta || { name: beat.speaker, isUser: beat.isUser }, state);
                        if (th && th.accent) accent = th.accent;
                    } catch {}
                }
                if (beat.kind === 'psych') {
                    tagText = '💭 内心';
                } else if (bubbles && typeof bubbles.resolveSpeakerRankBadge === 'function') {
                    try {
                        const rb = bubbles.resolveSpeakerRankBadge(beat.speakerMeta || { name: beat.speaker, isUser: beat.isUser }, state);
                        if (rb && rb.text) tagText = rb.text;
                    } catch {}
                }
                if (accent) {
                    dialogEl.style.setProperty('--gal-speaker-accent', accent);
                } else {
                    dialogEl.style.removeProperty('--gal-speaker-accent');
                }
                if (tagText) {
                    speakerTagEl.textContent = tagText;
                    speakerTagEl.style.display = '';
                } else {
                    speakerTagEl.style.display = 'none';
                }
            } else if (beat.kind === 'parallel_world') {
                dialogHeadEl.classList.remove('is-empty');
                speakerEl.textContent = '平行世界 · 幕后切片';
                speakerTagEl.textContent = 'IF线';
                speakerTagEl.style.display = '';
                dialogEl.style.removeProperty('--gal-speaker-accent');
            } else {
                dialogHeadEl.classList.add('is-empty');
                speakerEl.textContent = '';
                speakerTagEl.style.display = 'none';
                dialogEl.style.removeProperty('--gal-speaker-accent');
            }

            textEl.classList.toggle('is-psych', beat.kind === 'psych');
            progressEl.textContent = `${beatIndex + 1} / ${beats.length}`;
            nextHintEl.textContent = beatIndex < beats.length - 1
                ? '点击继续 ▾'
                : (isGenerating ? 'AI 生成中…' : '本回合完');

            const beatDirSnap = beatDirectorTimeline[beatIndex] || null;
            if (beat?.scene && (beat.scene.location || beat.scene.time)) {
                lastScene = beat.scene;
            }
            if (beatDirSnap?.background || (beat?.scene && (beat.scene.location || beat.scene.time))) {
                updateBackground(beat?.scene || lastScene, state, false, beatDirSnap);
            }
            const beatFx = beatDirSnap?.fx || beat?.fx || '';
            if (beatFx) {
                const fxKey = `${lastFloorKey}|${beatIndex}|${beatFx}`;
                if (fxKey !== lastTriggeredBeatFxKey) {
                    lastTriggeredBeatFxKey = fxKey;
                    triggerStageEffect(beatFx);
                }
            }
            renderActorsForBeat(beatIndex, state, beatDirSnap);
            typeBeatHtml(beat.html || escapeHtml(beat.text), instant);
            if (activeDrawer === 'log') renderLogDrawer();
        }

        function nextBeat() {
            cancelAuto();
            if (!typingDone) {
                finishTyping();
                return;
            }
            if (beatIndex < beats.length - 1) {
                renderBeat(beatIndex + 1, false);
            }
        }

        function prevBeat() {
            cancelAuto();
            if (beatIndex > 0) renderBeat(beatIndex - 1, true);
        }

        function renderLogDrawer() {
            drawerTitleEl.textContent = `剧情回顾 (${beats.length})`;
            drawerBodyEl.innerHTML = beats.map((b, i) => `
              <div class="dl-gal-log-item${i === beatIndex ? ' is-current' : ''}" data-log-idx="${i}">
                ${b.speaker ? `<span class="dl-gal-log-sp">${escapeHtml(b.speaker)}</span>` : ''}
                <span>${b.html || escapeHtml(b.text)}</span>
              </div>
            `).join('') || '<div class="dl-gal-opening-empty">暂无剧情记录</div>';
        }

        function renderBgDrawer(filterText = '') {
            const assets = getAssets();
            const state = getState(api);
            const era = state?.era || 'D1';
            const list = assets ? assets.listBackgrounds(era) : [];
            drawerBodyEl.innerHTML = `
              <input type="search" class="dl-gal-bg-search" data-gal-bg-search aria-label="搜索场景" placeholder="搜索地点、环境或时段" value="${escapeHtml(filterText)}">
              <button type="button" class="dl-gal-bg-item" data-bg-reset="1">恢复自动跟随剧情场景</button>
              <div class="dl-gal-result-list" data-bg-results></div>`;
            const target = drawerBodyEl.querySelector('[data-bg-results]');
            bindSearch(drawerBodyEl.querySelector('[data-gal-bg-search]'), q => {
                const words = q.split(/\s+/);
                const rows = q ? list.filter(it => words.every(w => [it.label,it.timeOfDay,it.desc,it.space].join(' ').toLowerCase().includes(w))) : list;
                drawerTitleEl.textContent = '切换场景背景 (' + rows.length + ')';
                target.innerHTML = rows.map(it => `<button type="button" class="dl-gal-bg-item" data-bg-url="${escapeHtml(it.url)}" data-bg-slug="${escapeHtml(it.slug)}" data-bg-label="${escapeHtml(it.label)}">${escapeHtml(it.label)}</button>`).join('') || '<p>没有匹配的场景</p>';
                drawerBodyEl.scrollTop = 0;
            });
        }

        function renderUserSpriteDrawer(tabsHeaderHtml = '') {
            const assets = getAssets();
            const state = getState(api);
            const era = state?.era || 'D1';
            const playerName = String(state?.player?.name || '主角').trim() || '主角';
            const chars = assets && typeof assets.listSpriteCharacters === 'function' ? assets.listSpriteCharacters(era) : [];
            drawerTitleEl.textContent = tabsHeaderHtml ? '设置' : '主角立绘';
            drawerBodyEl.innerHTML = tabsHeaderHtml + spriteEditorHtml(userSpriteCfg, chars, assets?.USER_SPRITE_META || {}, playerName, escapeHtml);
            const panel = drawerBodyEl.querySelector('.dl-portrait');
            const groupFor = key => key.startsWith('age:') ? 'ageSprites' : 'customSprites';
            const idFor = key => key.split(':')[1];
            const commit = () => {
                userSpriteCfg = writeUserSpriteConfig(userSpriteCfg);
                refreshPortraitStage();
            };
            refreshEditor = bindSpriteEditor(panel, {
                initial: selectedPortrait,
                selected: key => { selectedPortrait = key; },
                value: key => userSpriteCfg[groupFor(key)]?.[idFor(key)] || userBlobUrls[key] || '',
                recognize: name => {
                    const slot = assets?.matchUserSpriteSlotByFilename?.(name);
                    return slot && (slot.kind === 'age' ? 'age:' : 'mood:') + slot.key;
                },
                change: (key,value) => {
                    userSpriteCfg[key] = value;
                    if (key === 'enabled') options.settingsBridge?.updateSettings?.({ showProtagonistSprite:value });
                    commit();
                },
                save: async (key,file,src) => {
                    const prior = userBlobUrls[key];
                    if (file && !await saveUserSpriteBlob(key,file)) throw Error('浏览器保存失败，原图已保留');
                    if (!file && prior && !await deleteUserSpriteBlob(key)) throw Error('本地图片未能清除');
                    changedSlots.add(key);
                    if (prior) URL.revokeObjectURL(prior);
                    if (file) userBlobUrls[key] = src;
                    else delete userBlobUrls[key];
                    userSpriteCfg[groupFor(key)][idFor(key)] = file ? '' : src;
                },
                commit,
            });
            const batchStatusEl = drawerBodyEl.querySelector('[data-us-batch-status]');
            const copyPromptBtn = drawerBodyEl.querySelector('[data-us-copy-prompt]');
            if (copyPromptBtn) {
                copyPromptBtn.addEventListener('click', async () => {
                    const pText = [
                        '【斗罗Galgame主角立绘专用跑图提示词（统一画风·透明底单人七分身/半身）】',
                        'masterpiece, best quality, newest, anime visual novel character sprite, galgame tachie, single character, solo, upper body / cowboy shot, facing viewer, looking at viewer, clean sharp lineart, cel shading, Douluo Dalu xuanhuan fantasy costume, [替换此处为你的主角外貌：性别/发色/瞳色/服装/武魂特征], [替换此处为对应表情动作：如 neutral gentle standing / happy bright smile / shy blushing / angry fierce glare / sad teary eyes / surprised wide eyes / battle pose summoning spirit / smug confident smirk / thinking hand on chin], pure solid green screen background #00FF00 (or transparent PNG background), no background elements, no text, no watermark, consistent character design, same face, same outfit, same lighting.',
                        '负向词：multiple people, crowd, background scenery, complex background, frame, border, text, watermark, signature, cropped head, bad hands, extra fingers, lowres, blurry.',
                        '导出命名建议（可直接一键批量导入自动归位）：neutral.png、happy.png、shy.png、angry.png、sad.png、surprised.png、battle.png、smug.png、think.png（抠除纯绿底为透明PNG效果最佳）。',
                    ].join('\n');
                    try {
                        const clip = getHostWin()?.navigator?.clipboard || navigator?.clipboard;
                        if (clip && typeof clip.writeText === 'function') {
                            await clip.writeText(pText);
                            copyPromptBtn.textContent = '✅ 已复制提示词';
                            setTimeout(() => { copyPromptBtn.textContent = '复制 AI 跑图专用提示词'; }, 1800);
                            return;
                        }
                    } catch {}
                    if (batchStatusEl) batchStatusEl.textContent = '浏览器未允许复制，请手动选取：' + pText;
                });
            }

        }

        function renderWardrobeDrawer(filterText = '') {
            const dState = options?.directorState;
            const dMatcher = options?.matcher;
            const state = getState(api);
            const era = dState?.era || state?.era || 'D1';
            drawerTitleEl.textContent = '角色衣橱与换装';

            const activeNames = [...actorNodes.keys()];
            const currentCast = beatDirectorTimeline[beatIndex] || dState;
            if (currentCast) {
                for (const s of ['left', 'center', 'right']) {
                    const n = currentCast.slots?.[s]?.character || currentCast.slots?.[s]?.name;
                    if (n && !activeNames.includes(n)) activeNames.push(n);
                }
            }

            const catalog = getAssets()?.listSpriteCharacters?.(era) || [];
            const renderCard = name => {
                const rec = dMatcher?.listCharacterEntries?.(name, era);
                if (!rec) return '';
                const ward = dState?.wardrobe?.get(rec.name) || {};
                const outfits = (rec.availableOutfits || []).map((o) =>
                    `<button type="button" class="dl-gal-w-tag${ward.outfit === o ? ' is-active' : ''}" data-w-char="${escapeHtml(rec.name)}" data-w-outfit="${escapeHtml(o)}">${escapeHtml(o)}</button>`
                ).join('');
                const stages = (rec.availableStages || []).map((st) =>
                    `<button type="button" class="dl-gal-w-tag${ward.stage === st ? ' is-active' : ''}" data-w-char="${escapeHtml(rec.name)}" data-w-stage="${escapeHtml(st)}">${escapeHtml(st)}</button>`
                ).join('');
                const entries = (rec.entries || []).map((en) =>
                    `<button type="button" class="dl-gal-w-tag${ward.exactFile === en.file ? ' is-active' : ''}" data-w-char="${escapeHtml(rec.name)}" data-w-file="${escapeHtml(en.file)}" title="${escapeHtml(en.desc)}">${escapeHtml(en.period || en.outfits?.[0] || en.file)} · ${escapeHtml(en.moods?.[0] || '')}</button>`
                ).join('');
                return `
                  <div class="dl-gal-w-card">
                    <div class="dl-gal-w-head">
                      <span>${escapeHtml(rec.name)}（${rec.entries.length}张）</span>
                      ${ward.lockedByUser ? `<button type="button" class="dl-gal-w-tag" data-w-clear="${escapeHtml(rec.name)}">恢复自动</button>` : ''}
                    </div>
                    <div class="dl-gal-w-label">服装分类</div>
                    <div class="dl-gal-w-tags">${outfits}</div>
                    <div class="dl-gal-w-label">成长阶段</div>
                    <div class="dl-gal-w-tags">${stages}</div>
                    <div class="dl-gal-w-label">精细立绘差分</div>
                    <div class="dl-gal-w-tags">${entries}</div>
                  </div>
                `;
            };

            const unmatchedNames = collectUnmatchedCharacters();
            const unmatchedBannerHtml = unmatchedNames.length
                ? `<div class="dl-gal-s-section" style="margin-bottom:10px;padding:8px 10px;">
                    <div class="dl-gal-s-meta" style="margin-bottom:6px;">检测到本轮改名/未匹配角色（点选一键映射原著立绘与气泡头像）：</div>
                    <div class="dl-gal-w-tags">
                      ${unmatchedNames.map((u) => `<button type="button" class="dl-gal-w-tag" data-open-alias-tab="${escapeHtml(u)}">+ 映射「${escapeHtml(u)}」</button>`).join('')}
                    </div>
                  </div>`
                : `<div style="display:flex;justify-content:flex-end;margin-bottom:8px;">
                    <button type="button" class="dl-gal-w-tag" data-open-alias-tab="">管理改名 / 别名角色映射 →</button>
                  </div>`;

            drawerBodyEl.innerHTML = `
              <input type="search" class="dl-gal-bg-search" data-gal-wardrobe-search aria-label="搜索衣橱" placeholder="搜索角色名或别名" value="${escapeHtml(filterText)}">
              ${unmatchedBannerHtml}
              <div class="dl-gal-result-list" data-w-results></div>`;
            const results = drawerBodyEl.querySelector('[data-w-results]');
            const cards = new Map();
            const cardFor = name => {
                if (!cards.has(name)) {
                    const box = results.ownerDocument.createElement('div');
                    box.innerHTML = renderCard(name);
                    if (box.firstElementChild) cards.set(name, box.firstElementChild);
                    if (cards.size > 18) cards.delete(cards.keys().next().value);
                }
                return cards.get(name);
            };
            bindSearch(drawerBodyEl.querySelector('[data-gal-wardrobe-search]'), q => {
                const names = wardrobeNames(dMatcher, era, catalog, activeNames, q);
                let limit = 6;
                const render = () => {
                    const visible = names.slice(0,limit).map(cardFor).filter(Boolean);
                    results.replaceChildren(...visible);
                    if (!visible.length) results.innerHTML = q ? '<p>找不到这个角色，请尝试本名或别名。</p>' : '<p>当前无人登场，搜索角色可提前换装。</p>';
                    if (names.length > limit) {
                        const more = results.ownerDocument.createElement('button');
                        more.type = 'button';
                        more.className = 'dl-gal-w-tag';
                        more.textContent = '显示更多角色（' + limit + '/' + names.length + '）';
                        more.onclick = () => { limit += 6; render(); };
                        results.appendChild(more);
                    }
                };
                results.redraw = name => {
                    const old = cards.get(name);
                    cards.delete(name);
                    if (old?.parentNode === results) old.replaceWith(cardFor(name));
                    else render();
                };
                render();
                drawerBodyEl.scrollTop = 0;
            });
        }

        function collectUnmatchedCharacters() {
            const dMatcher = options?.matcher;
            const dState = options?.directorState;
            if (!dMatcher?.resolveCharacterPool) return [];
            const st = getState(api);
            const era = dState?.era || st?.era || 'auto';
            const skip = new Set(['', '旁白', '系统', '主角', '我', '你', 'User', 'user', '待开局', '未命名魂师', '无名旅者']);
            const pName = String(st?.player?.name || '').trim();
            if (pName) skip.add(pName);
            const personaName = readHostPersonaName();
            if (personaName) skip.add(personaName);

            const found = [];
            const seen = new Set();
            const consider = (raw) => {
                const nm = String(raw || '').trim();
                if (!nm || nm.length > 20 || skip.has(nm) || seen.has(nm)) return;
                if (dState?.isProtagonist?.(nm)) return;
                if (dMatcher.resolveCharacterPool(nm, era)) return;
                seen.add(nm);
                found.push(nm);
            };
            for (const b of beats || []) {
                if (b && !b.isUser && b.speaker) consider(b.speaker);
            }
            for (const cmd of dState?.lastCommands || []) {
                if (cmd && cmd.character && !cmd.isProtagonist) consider(cmd.character);
            }
            for (const rel of Array.isArray(st?.relationships) ? st.relationships : []) {
                if (rel && rel.present !== false && rel.name) consider(rel.name);
            }
            return found.slice(0, 12);
        }

        let aliasDraftPrefill = '';

        function renderAliasMappingTab(tabsHtml, statusMessage = '', prefillAlias = '') {
            if (prefillAlias) aliasDraftPrefill = String(prefillAlias).trim();
            const bridge = options?.settingsBridge || {};
            const mappings = typeof bridge.listIdentityMappings === 'function' ? bridge.listIdentityMappings() : [];
            const catalogNames = typeof bridge.listCatalogCharacters === 'function'
                ? bridge.listCatalogCharacters()
                : (options?.matcher?.listAllCharacterNames?.() || []);
            const unmatched = collectUnmatchedCharacters();

            const unmatchedHtml = unmatched.length
                ? `<div class="dl-gal-s-section">
                    <div class="dl-gal-s-title">本回合未匹配角色（点选自动填入左侧）</div>
                    <div class="dl-gal-w-tags">
                      ${unmatched.map((nm) => `<button type="button" class="dl-gal-w-tag" data-s-pick-unmatched="${escapeHtml(nm)}">${escapeHtml(nm)}</button>`).join('')}
                    </div>
                  </div>`
                : '';

            const listHtml = mappings.length
                ? mappings.map((m) => `
                  <div class="dl-gal-s-row">
                    <span><b>${escapeHtml(m.alias)}</b> → ${escapeHtml(m.target)} <span style="opacity:.68;font-size:11px">[${m.scope === 'global' ? '全局' : '当前存档'}]</span></span>
                    <button type="button" class="dl-gal-w-tag" data-s-del-alias="${escapeHtml(m.alias)}" data-s-del-scope="${escapeHtml(m.scope)}">移除</button>
                  </div>
                `).join('')
                : '<div class="dl-gal-s-meta">暂无自定义映射。内置原著别名（如 三眼金猊/帝皇瑞兽→王秋儿、银龙王→古月娜、冰碧帝皇蝎→冰帝、兽神→帝天、柔骨魅兔→小舞 等）已默认自动识别。</div>';

            drawerBodyEl.innerHTML = `
              ${tabsHtml}
              ${unmatchedHtml}
              <div class="dl-gal-s-section">
                <div class="dl-gal-s-title">新增角色映射（Gal 立绘 + 对话气泡 + 状态栏三端同步）</div>
                <div class="dl-gal-s-meta" style="margin-bottom:6px">改写时间线或给角色另取新名后，将其映射到对应原著角色，气泡与立绘仍保留剧情名字但自动使用目标形象。</div>
                <input type="text" class="dl-gal-s-input" data-s-alias-from value="${escapeHtml(aliasDraftPrefill)}" placeholder="剧情里的名字 / 化名（例如：三眼金猊、金儿）" />
                <input type="text" class="dl-gal-s-input" list="dl-gal-alias-targets" data-s-alias-to placeholder="映射到图库角色（例如：王秋儿、古月娜、小舞）" />
                <datalist id="dl-gal-alias-targets">
                  ${catalogNames.map((cn) => `<option value="${escapeHtml(cn)}"></option>`).join('')}
                </datalist>
                <label class="dl-gal-s-row" style="margin-top:4px">
                  <span>全局生效（所有存档共用；不勾则仅当前存档）</span>
                  <input type="checkbox" data-s-alias-global />
                </label>
                ${statusMessage ? `<div class="dl-gal-s-meta" style="margin-top:4px;color:#93c5fd">${escapeHtml(statusMessage)}</div>` : ''}
                <div class="dl-gal-s-actions">
                  <button type="button" class="dl-gal-s-btn is-primary" data-s-add-alias>保存映射并立即生效</button>
                </div>
              </div>
              <div class="dl-gal-s-section">
                <div class="dl-gal-s-title">已生效的自定义映射（${mappings.length} 条）</div>
                ${listHtml}
              </div>
            `;
        }

        function renderSettingsDrawer(statusMessage = '', tabOverride = '', prefillAlias = '') {
            if (tabOverride === 'general' || tabOverride === 'protagonist' || tabOverride === 'aliases') {
                settingsTab = tabOverride;
            }
            const bridge = options?.settingsBridge || {};
            const curSettings = bridge.getSettings ? bridge.getSettings() : {};
            const version = bridge.version || '1.0';
            const packs = options?.registry?.listPacks?.() || [];
            const activePackId = options?.registry?.activePackId || '';

            drawerTitleEl.textContent = '设置';

            const tabsHtml = `
              <div class="dl-gal-s-tabs" role="tablist">
                <button type="button" class="dl-gal-s-tab${settingsTab === 'general' ? ' is-active' : ''}" data-s-tab="general">通用与更新</button>
                <button type="button" class="dl-gal-s-tab${settingsTab === 'aliases' ? ' is-active' : ''}" data-s-tab="aliases">角色映射</button>
                <button type="button" class="dl-gal-s-tab${settingsTab === 'protagonist' ? ' is-active' : ''}" data-s-tab="protagonist">主角立绘</button>
              </div>
            `;

            if (settingsTab === 'protagonist') {
                renderUserSpriteDrawer(tabsHtml);
                drawerTitleEl.textContent = '设置';
                return;
            }
            if (settingsTab === 'aliases') {
                renderAliasMappingTab(tabsHtml, statusMessage, prefillAlias);
                drawerTitleEl.textContent = '设置';
                return;
            }

            const updateLine = latestUpdateInfo?.hasUpdate
                ? `<div class="dl-gal-s-meta" style="color:#f87171;font-weight:600">有新的 Git 提交（v${escapeHtml(version)}）</div>`
                : latestUpdateInfo?.ok
                    ? `<div class="dl-gal-s-meta">已是最新版本（远端 v${escapeHtml(latestUpdateInfo.remoteVersion)}）</div>`
                    : `<div class="dl-gal-s-meta">当前版本 v${escapeHtml(version)}${latestUpdateInfo?.error ? ` · ${escapeHtml(latestUpdateInfo.error)}` : ''}</div>`;

            const packsHtml = packs.map((p) => `
              <div class="dl-gal-s-row">
                <span>${escapeHtml(p.name)}（${p.spriteCount}立绘 / ${p.bgCount}背景）</span>
                <div style="display:flex;gap:4px">
                  <button type="button" class="dl-gal-w-tag${p.id === activePackId ? ' is-active' : ''}" data-s-use-pack="${escapeHtml(p.id)}">${p.id === activePackId ? '使用中' : '切换'}</button>
                  ${!p.builtin ? `<button type="button" class="dl-gal-w-tag" data-s-del-pack="${escapeHtml(p.id)}">移除</button>` : ''}
                </div>
              </div>
            `).join('');

            drawerBodyEl.innerHTML = `
              ${tabsHtml}
              <div class="dl-gal-s-section">
                <div class="dl-gal-screen-title">
                  <div class="dl-gal-s-title">手机屏幕方向</div>
                  <button type="button" class="dl-gal-s-btn" data-gal-fullscreen data-s-screen hidden>进入全屏</button>
                </div>
                <div class="dl-gal-s-tabs dl-gal-direction" role="group" aria-label="手机屏幕方向">
                  <button type="button" class="dl-gal-s-tab" data-gal-direction="auto">跟随设备</button>
                  <button type="button" class="dl-gal-s-tab" data-gal-direction="landscape">固定横屏</button>
                  <button type="button" class="dl-gal-s-tab" data-gal-direction="portrait">固定竖屏</button>
                </div>
                <div class="dl-gal-s-meta" role="status" data-gal-screen-note></div>
              </div>
              <div class="dl-gal-s-section">
                <div class="dl-gal-s-title">版本与 GitHub 一键更新</div>
                ${updateLine}
                ${statusMessage ? `<div class="dl-gal-s-meta" style="margin-top:4px">${escapeHtml(statusMessage)}</div>` : ''}
                <div class="dl-gal-s-actions">
                  <button type="button" class="dl-gal-s-btn" data-s-check-update>检测更新</button>
                  <button type="button" class="dl-gal-s-btn${latestUpdateInfo?.hasUpdate ? ' is-primary' : ''}" data-s-do-update>一键更新</button>
                </div>
              </div>

              <div class="dl-gal-s-section">
                <div class="dl-gal-s-title">基础控制</div>
                <label class="dl-gal-s-row">
                  <span>显示主角立绘（默认关闭）</span>
                  <input type="checkbox" data-s-toggle-protag ${userSpriteCfg.enabled ? 'checked' : ''} />
                </label>
                <label class="dl-gal-s-row">
                  <span>自动注入导演指令提示词</span>
                  <input type="checkbox" data-s-toggle-prompt ${curSettings.injectDirectorPrompt !== false ? 'checked' : ''} />
                </label>
                <label class="dl-gal-s-row">
                  <span>聊天区隐藏方括号导演标签</span>
                  <input type="checkbox" data-s-toggle-hidetags ${curSettings.hideDirectorTagsInChat !== false ? 'checked' : ''} />
                </label>
                <div class="dl-gal-s-actions">
                  <button type="button" class="dl-gal-s-btn" data-s-tab="protagonist">配置主角立绘 / OC 差分</button>
                  <button type="button" class="dl-gal-s-btn" data-s-reset-btn-pos>重置悬浮按钮位置</button>
                </div>
              </div>

              <div class="dl-gal-s-section">
                <div class="dl-gal-s-title">图包管理（支持任意角色卡）</div>
                ${packsHtml}
                <input type="text" class="dl-gal-s-input" data-s-pack-url placeholder="粘贴外部图包 catalog.json 地址（支持 GitHub Raw）" />
                <div class="dl-gal-s-actions">
                  <button type="button" class="dl-gal-s-btn" data-s-add-pack>加载外部图包</button>
                </div>
                <input type="text" class="dl-gal-s-input" data-s-cdn-url value="${escapeHtml(curSettings.customBaseUrl || '')}" placeholder="自定义图床 CDN 前缀（留空使用默认）" />
                <div class="dl-gal-s-actions">
                  <button type="button" class="dl-gal-s-btn" data-s-save-cdn>保存图床前缀</button>
                </div>
              </div>
            `;
            viewport.controls();
        }

        function toggleDrawer(kind) {
            if (kind === 'user-sprite') {
                if (activeDrawer === 'settings' && settingsTab === 'protagonist') {
                    activeDrawer = '';
                    drawerEl.classList.remove('is-open');
                    return;
                }
                activeDrawer = 'settings';
                settingsTab = 'protagonist';
                drawerEl.classList.add('is-open');
                renderSettingsDrawer('', 'protagonist');
                return;
            }
            if (activeDrawer === kind) {
                activeDrawer = '';
                drawerEl.classList.remove('is-open');
                return;
            }
            activeDrawer = kind;
            drawerEl.classList.add('is-open');
            if (kind === 'log') renderLogDrawer();
            else if (kind === 'bg') renderBgDrawer('');
            else if (kind === 'wardrobe') renderWardrobeDrawer('');
            else if (kind === 'settings') renderSettingsDrawer('');
        }

        function wireOpeningFrame(frame) {
            try {
                const fWin = frame.contentWindow;
                const fDoc = frame.contentDocument;
                if (!fWin || !fDoc) return;
                const curTheme = stageEl.getAttribute('data-theme') || 'dark';
                fDoc.documentElement.setAttribute('data-gal-theme', curTheme);
                // 确保移除了 color-scheme: dark，防止 Chrome 强制绘制纯黑不透明底板
                fDoc.querySelectorAll('meta[name="color-scheme"]').forEach((m) => m.remove());
                if (!fDoc.getElementById('dl-gal-opening-skin')) {
                    const st = fDoc.createElement('style');
                    st.id = 'dl-gal-opening-skin';
                    st.textContent = buildGalOpeningSkinCss();
                    (fDoc.head || fDoc.documentElement).appendChild(st);
                }
                // 跨 Tavern Helper iframe 与酒馆主窗口双向桥接 v2.8.2 运行时全局对象，确保提交开局自动发送与世界书切时代 100% 生效
                const hWin = getHostWin() || root;
                for (const key of ['DouluoRuntime', 'DouluoEraSwitch', 'DouluoStateStore', 'DouluoMemoryEngine']) {
                    const val = root?.[key] || hWin?.[key];
                    if (val) {
                        try { if (!fWin[key]) fWin[key] = val; } catch {}
                        try { if (hWin && !hWin[key]) hWin[key] = val; } catch {}
                    }
                }
                // 宿主侧兜底监听：仅在点击时代卡时切换背景并触发选中，绝不在鼠标滑过时乱切
                if (!fDoc.__dlGalOpeningWired) {
                    fDoc.__dlGalOpeningWired = true;
                    fDoc.addEventListener('click', (ev) => {
                        const tile = ev.target && ev.target.closest ? ev.target.closest('[data-era-choice]') : null;
                        if (!tile) return;
                        const era = tile.getAttribute('data-era-choice') || '';
                        if (!era) return;
                        previewOpeningEraById(era);
                        // 兜底：若 40ms 后卡片仍未被 opening.js 选中（例如某些宿主环境拦截了 inline onclick），直接调用 __dlSelectEra
                        setTimeout(() => {
                            try {
                                const already = tile.getAttribute('aria-checked') === 'true' || tile.classList.contains('is-selected');
                                if (!already && typeof fWin.__dlSelectEra === 'function') {
                                    fWin.__dlSelectEra(era, true);
                                }
                            } catch {}
                        }, 40);
                    }, true);
                }
            } catch {}
        }

        function loadOpeningIframe(openOpts = null) {
            const srcInfo = findOpeningSource(openOpts || options);
            if (!srcInfo) {
                openingLayerEl.innerHTML = '<div class="dl-gal-opening-empty">当前对话未检测到开局设置页面。<br>请回到首楼（0楼开局消息）或在卡包内开启新对话后打开。</div>';
                return false;
            }
            const theme = stageEl.getAttribute('data-theme') || 'dark';
            const key = `${srcInfo.mode}:${srcInfo.value.length}:${srcInfo.value.slice(0, 64)}`;
            let frame = openingLayerEl.querySelector('[data-gal-opening-frame]');
            if (key === openingLoadedKey && frame) {
                wireOpeningFrame(frame);
                try { frame.contentWindow?.postMessage?.({ type: 'douluo:gal-theme', theme }, '*'); } catch {}
                return true;
            }
            openingLoadedKey = key;
            if (!frame) {
                openingLayerEl.innerHTML = '<iframe class="dl-gal-opening-frame" data-gal-opening-frame allowtransparency="true" title="斗罗纪元开局前端"></iframe>';
                frame = openingLayerEl.querySelector('[data-gal-opening-frame]');
            }
            frame.onload = () => wireOpeningFrame(frame);
            if (srcInfo.mode === 'srcdoc') {
                frame.removeAttribute('src');
                frame.setAttribute('srcdoc', decorateOpeningSrcdoc(srcInfo.value, theme));
            } else {
                frame.removeAttribute('srcdoc');
                frame.setAttribute('src', srcInfo.value);
            }
            wireOpeningFrame(frame);
            return true;
        }

        const ERA_PREVIEW_META = {
            D1: { badge: '斗一', name: '斗罗大陆', bgLocation: '圣魂村 史莱克学院' },
            D2: { badge: '斗二', name: '绝世唐门', bgLocation: '史莱克学院 海神湖' },
            D3: { badge: '斗三', name: '龙王传说', bgLocation: '东海学院 传灵塔' },
            D4: { badge: '斗四', name: '终极斗罗', bgLocation: '天罗学院 星际舰桥' },
        };

        function previewOpeningEraById(eraId) {
            const code = String(eraId || '').toUpperCase();
            const meta = ERA_PREVIEW_META[code];
            if (!meta) return;
            const assets = getAssets();
            if (sceneTextEl) sceneTextEl.textContent = `${meta.badge} · ${meta.name}`;
            if (assets && typeof assets.resolveBackground === 'function') {
                const bg = assets.resolveBackground({ era: code, location: meta.bgLocation });
                if (bg && bg.url) applyBgUrl(bg.url, bg.fallbacks || []);
            }
        }

        let manualOpeningRequested = false;
        let openingDismissedByUser = false;
        let hasPlayedStoryTurn = false;

        function openOpening(manual = false) {
            if (manual) {
                manualOpeningRequested = true;
                openingDismissedByUser = false;
            } else if (openingDismissedByUser || hasPlayedStoryTurn || isGenerating) {
                return;
            }
            isOpeningOpen = true;
            stageEl.classList.add('is-opening-mode');
            if (openingBtn) openingBtn.classList.add('is-active');
            previewOpeningEraById(getState(api)?.era || 'D1');
            loadOpeningIframe(Object.assign({}, options, {
                allowArchivedFallback: Boolean(manual || manualOpeningRequested),
            }));
        }

        function closeOpening(dismissedByUser = false) {
            manualOpeningRequested = false;
            if (dismissedByUser) {
                openingDismissedByUser = true;
            }
            isOpeningOpen = false;
            stageEl.classList.remove('is-opening-mode');
            if (openingBtn) openingBtn.classList.remove('is-active');
            if (beats.length > 0) {
                renderBeat(Math.min(beatIndex, beats.length - 1), true);
            }
        }

        function restoreLastGoodFloorOrNotice(noticeText) {
            if (isOpeningOpen && !manualOpeningRequested) {
                closeOpening();
            }
            if (lastGoodSnapshot && lastGoodSnapshot.rawText) {
                if (!beats.length) {
                    const savedIdx = lastGoodSnapshot.beatIndex || 0;
                    lastMsgFingerprint = '';
                    loadMessage(lastGoodSnapshot.rawText, false, lastGoodSnapshot.fp || '', {
                        streaming: false,
                        restoringSnapshot: true,
                    });
                    if (beats.length > 0) {
                        renderBeat(Math.min(savedIdx, beats.length - 1), true);
                    }
                }
                if (inputEl && noticeText) {
                    inputEl.placeholder = noticeText;
                }
                return true;
            }
            if (hasPlayedStoryTurn || hasCampaignStarted(getState(api))) {
                dialogHeadEl.classList.remove('is-empty');
                speakerEl.textContent = '系统提示';
                speakerTagEl.textContent = '生成中断';
                speakerTagEl.style.display = '';
                textEl.classList.remove('is-psych');
                textEl.textContent = noticeText || '本轮剧情生成未成功或已中断，请点击输入栏旁「重Roll」重试，或重新发送行动。';
                progressEl.textContent = '0 / 0';
                nextHintEl.textContent = '';
                syncChoicesVisibility();
                return true;
            }
            return false;
        }

        function buildOpeningFallbackDispatchText(summary) {
            if (!summary || typeof summary !== 'object') return '';
            const id = summary.identity || {};
            const ws = summary.martialSoul || {};
            const lines = [
                '【斗罗纪元开局确认】',
                `时代：${summary.eraLabel || summary.era || '斗罗大陆'}`,
                `姓名：${id.name || '无名旅者'}`,
                `性别：${id.gender || '未定'}`,
                `年龄：${id.age || '6岁'}`,
                `出身：${id.origin || '自由流民'}`,
                `武魂：${ws.name || '未觉醒'}${ws.category ? `（${ws.category}）` : ''}`,
                `先天魂力：${summary.innatePower ?? 5}级`,
            ];
            if (summary.destiny?.name) lines.push(`命格气运：${summary.destiny.name}`);
            if (id.bio) lines.push(`人物经历：${id.bio}`);
            lines.push('请以此开局设定正式开启第一章剧情。');
            return lines.join('\n');
        }

        function loadMessage(rawText, resetIndex = true, forcedFingerprint = '', loadOpts = {}) {
            const isStreaming = Boolean(loadOpts && loadOpts.streaming);
            const isRestoringSnapshot = Boolean(loadOpts && loadOpts.restoringSnapshot);
            const forceRerender = Boolean(loadOpts && loadOpts.forceRerender);
            const fp = forcedFingerprint || `${String(rawText || '').length}:${String(rawText || '').slice(0, 80)}:${String(rawText || '').slice(-40)}`;
            if (!resetIndex && !forceRerender && fp === lastMsgFingerprint && beats.length > 0 && !(isOpeningOpen && !manualOpeningRequested)) {
                if (!typingDone && currentBeatFullHtml) finishTyping();
                return;
            }

            // 重 roll 保护：在重新生成启动后，如果流式轮询读到的仍是重 roll 前旧 swipe 指纹，忽略该旧内容防止闪回上一版！
            if (rerollBaselineFp && fp === rerollBaselineFp && isGenerating) {
                return;
            }
            if (rerollBaselineFp && fp !== rerollBaselineFp) {
                rerollBaselineFp = '';
            }

            const floorMatch = String(forcedFingerprint || '').match(/^(-?\d+:\d+):/);
            const nextFloorKey = floorMatch ? floorMatch[1] : '';

            const state = getState(api);
            const parsed = extractBeats(rawText, state, { streaming: isStreaming });

            if (parsed.isOpening) {
                // 若玩家已手动关闭/跳过开局前端、或战役已经开始、或已有历史有效剧情楼层，绝不自动弹回开局设置页！（仅手动点击指南针按钮除外）
                if (!manualOpeningRequested && (openingDismissedByUser || hasPlayedStoryTurn || isGenerating || hasCampaignStarted(state) || lastGoodSnapshot) && !forcedFingerprint.startsWith('opening-')) {
                    if (!isStreaming && !isGenerating) {
                        restoreLastGoodFloorOrNotice('新楼生成未完成，已为你保留当前进度（可点重Roll重试）');
                    }
                    return;
                }
                lastMsgFingerprint = fp;
                beats = [];
                choices = [];
                if (parsed.openingHtml && !options.openingSrcdoc) {
                    options.openingSrcdoc = parsed.openingSrcdoc || parsed.openingHtml;
                }
                updateBackground(null, state, false);
                openOpening(forcedFingerprint.startsWith('opening-'));
                return;
            }

            // 若读到首楼归档占位或非流式空/损坏楼层，绝不清空上一楼剧情或重启开局！
            if (parsed.isArchivedOpening || (!isStreaming && parsed.beats.length === 0)) {
                if (!isStreaming) {
                    setGenerating(false);
                    restoreLastGoodFloorOrNotice('新楼生成失败或内容为空，已保留上一层剧情（可点重Roll重试）');
                }
                return;
            }

            // 进度指纹核心判定：跨流式→完结、跨退出→重进、跨刷新/切换聊天均通过内容指纹 + 楼层键 + 单拍指纹精确锚定！
            const nextContentSig = computeFloorContentSig(parsed.beats, rawText);
            const sameFloorKey = Boolean(nextFloorKey && lastFloorKey && nextFloorKey === lastFloorKey);
            const sameStreamedFloor = Boolean(streamedFloorSig && nextContentSig && contentSigsMatch(streamedFloorSig, nextContentSig, 8));
            const sameContentFloor = Boolean(lastFloorContentSig && nextContentSig && contentSigsMatch(lastFloorContentSig, nextContentSig, 10));
            const continuingStream = Boolean(isStreaming && beats.length > 0 && !loadOpts.forceRewind && (!nextFloorKey || !lastFloorKey || nextFloorKey === lastFloorKey));
            const sameActiveFloor = Boolean(
                !loadOpts.forceRewind
                && beats.length > 0
                && (sameFloorKey || sameStreamedFloor || sameContentFloor || continuingStream)
            );
            const savedProgress = (!sameActiveFloor && !loadOpts.forceRewind && !isStreaming && nextContentSig)
                ? findSavedProgress(nextFloorKey, nextContentSig)
                : null;
            const shouldResetToStart = Boolean(
                !sameActiveFloor
                && !savedProgress
                && (resetIndex
                    || (nextFloorKey && lastFloorKey && nextFloorKey !== lastFloorKey)
                    || (lastFloorContentSig && nextContentSig && !sameContentFloor)
                    || beats.length === 0)
            );
            const isNewFloor = shouldResetToStart;

            lastMsgFingerprint = fp;
            if (nextFloorKey) lastFloorKey = nextFloorKey;
            if (nextContentSig) {
                if (isStreaming) {
                    if (!streamedFloorSig || nextContentSig.length >= streamedFloorSig.length || !contentSigsMatch(streamedFloorSig, nextContentSig, 8)) {
                        streamedFloorSig = nextContentSig;
                    }
                } else if (sameStreamedFloor) {
                    streamedFloorSig = '';
                }
                lastFloorContentSig = nextContentSig;
            }

            // 仅在样式表内容真正变化时更新 <style>，避免流式输出每帧全量重算 CSS！
            const joinedStyle = parsed.styles.join('\n');
            if (msgStyleEl && joinedStyle !== lastMsgStyleText) {
                lastMsgStyleText = joinedStyle;
                msgStyleEl.textContent = joinedStyle;
            }

            // 收到正常剧情消息时自动收起开局层；若已检测到回合完结标记（</douluo_state> / </douluo_choices>）或处于非流式终态，立即解除“正在生成”状态！
            const turnComplete = !isStreaming || isLikelyCompleteTurnText(rawText);
            if (parsed.beats.length > 0) {
                hasPlayedStoryTurn = true;
                if (turnComplete) setGenerating(false);
                if (isOpeningOpen) closeOpening();
            }

            const prevBeatsLen = isNewFloor ? 0 : beats.length;
            const prevBeatAtIndex = isNewFloor ? null : (beats[beatIndex] || null);
            const prevBeatSig = isNewFloor ? '' : (lastReadBeatSig || computeBeatSig(prevBeatAtIndex));
            const locationChanged = Boolean(parsed.scene && lastScene && parsed.scene.location && lastScene.location && parsed.scene.location !== lastScene.location);
            const sceneChanged = Boolean(parsed.scene && (!lastScene || parsed.scene.location !== lastScene.location || parsed.scene.time !== lastScene.time));
            if (parsed.scene) lastScene = parsed.scene;
            if (!isStreaming) stopSkip();
            beats = parsed.beats;
            choices = parsed.choices || [];

            if (!isRestoringSnapshot && parsed.beats.length > 0 && !isBrokenOrEmptyAssistantText(rawText)) {
                lastGoodSnapshot = {
                    rawText: String(rawText || ''),
                    fp,
                    floorKey: lastFloorKey,
                    beatIndex: isNewFloor
                        ? 0
                        : (savedProgress
                            ? resolvePreservedBeatIndex(parsed.beats, savedProgress.beatIndex, savedProgress.beatSig)
                            : resolvePreservedBeatIndex(parsed.beats, beatIndex, prevBeatSig)),
                    scene: lastScene,
                };
            }

            if (isStreaming) {
                if (prevBeatsLen === 0 && beats.length > 0) {
                    buildTurnCast(state);
                    const snap0 = beatDirectorTimeline[0] || null;
                    updateBackground(beats[0]?.scene || parsed.scene || lastScene, state, false, snap0);
                    if (locationChanged) {
                        clearActors(false);
                    } else {
                        const nextCastSet = new Set(turnCast.map((c) => c.name));
                        for (const nm of Array.from(actorNodes.keys())) {
                            if (!nextCastSet.has(nm)) retireActorNode(nm, false);
                        }
                    }
                    beatIndex = 0;
                    renderBeat(0, true);
                } else if (beats.length > 0) {
                    beatIndex = resolvePreservedBeatIndex(beats, beatIndex, prevBeatSig);
                    if (beats.length !== prevBeatsLen) {
                        buildTurnCast(state);
                    }
                    // 若当前正在阅读这一拍：只要该拍内容未变化就完全不动 DOM/打字机/立绘，仅更新总拍数与预加载，彻底消除流式点击闪烁！
                    const nextBeatObj = beats[beatIndex];
                    const sameBeatIdentity = Boolean(
                        prevBeatAtIndex
                        && nextBeatObj
                        && prevBeatAtIndex.kind === nextBeatObj.kind
                        && prevBeatAtIndex.speaker === nextBeatObj.speaker
                    );
                    if (sameBeatIdentity && prevBeatAtIndex.html === nextBeatObj.html) {
                        progressEl.textContent = `${beatIndex + 1} / ${beats.length}`;
                        nextHintEl.textContent = beatIndex < beats.length - 1
                            ? '点击继续 ▾'
                            : (isGenerating ? 'AI 生成中…' : '本回合完');
                        syncChoicesVisibility();
                        saveReadingProgress();
                        if (beats.length !== prevBeatsLen) {
                            preloadUpcomingBeats(beatIndex, state);
                        }
                    } else if (sameBeatIdentity && (beatIndex === prevBeatsLen - 1 || prevBeatsLen <= 1 || beatIndex === beats.length - 1)) {
                        progressEl.textContent = `${beatIndex + 1} / ${beats.length}`;
                        nextHintEl.textContent = beatIndex < beats.length - 1
                            ? '点击继续 ▾'
                            : (isGenerating ? 'AI 生成中…' : '本回合完');
                        typeBeatHtml(nextBeatObj.html || escapeHtml(nextBeatObj.text), true);
                        lastReadBeatSig = computeBeatSig(nextBeatObj);
                        saveReadingProgress();
                        if (beats.length !== prevBeatsLen) {
                            preloadUpcomingBeats(beatIndex, state);
                        }
                    } else if (beatIndex === prevBeatsLen - 1 || prevBeatsLen <= 1) {
                        renderBeat(beatIndex, true);
                    } else {
                        progressEl.textContent = `${beatIndex + 1} / ${beats.length}`;
                        nextHintEl.textContent = beatIndex < beats.length - 1
                            ? '点击继续 ▾'
                            : (isGenerating ? 'AI 生成中…' : '本回合完');
                        syncChoicesVisibility();
                        saveReadingProgress();
                    }
                }
                return;
            }

            buildTurnCast(state);

            if (shouldResetToStart) {
                beatIndex = 0;
                if (locationChanged) {
                    // 场景地点切换时先让上一地点残留在舞台上的角色自然退场，待新地点真正写到或开口时再登场！
                    clearActors(false);
                } else {
                    const nextCastSet = new Set(turnCast.map((c) => c.name));
                    for (const nm of Array.from(actorNodes.keys())) {
                        if (!nextCastSet.has(nm)) {
                            retireActorNode(nm, false);
                        }
                    }
                    if (nextCastSet.size === 0) {
                        clearActors(false);
                    }
                }
            } else if (savedProgress && !sameActiveFloor) {
                beatIndex = resolvePreservedBeatIndex(beats, savedProgress.beatIndex, savedProgress.beatSig);
            } else {
                beatIndex = resolvePreservedBeatIndex(beats, beatIndex, prevBeatSig);
            }
            const curTargetSnap = beatDirectorTimeline[beatIndex] || null;
            // 若是从流式平滑收敛到终态，且当前拍文字完全一致、打字已完成，则原地静默更新总拍数/选项/进度指纹，零闪烁绝不重播打字机！
            const settledBeatObj = beats[beatIndex];
            const seamlessSettle = Boolean(
                sameActiveFloor
                && !shouldResetToStart
                && typingDone
                && prevBeatAtIndex
                && settledBeatObj
                && prevBeatAtIndex.kind === settledBeatObj.kind
                && prevBeatAtIndex.speaker === settledBeatObj.speaker
                && prevBeatAtIndex.html === settledBeatObj.html
            );
            if (seamlessSettle) {
                lastReadBeatSig = computeBeatSig(settledBeatObj);
                progressEl.textContent = `${beatIndex + 1} / ${beats.length}`;
                nextHintEl.textContent = beatIndex < beats.length - 1
                    ? '点击继续 ▾'
                    : (isGenerating ? 'AI 生成中…' : '本回合完');
                syncChoicesVisibility();
                saveReadingProgress();
                preloadUpcomingBeats(beatIndex, state);
                return;
            }
            updateBackground(beats[beatIndex]?.scene || parsed.scene || lastScene, state, false, curTargetSnap);
            renderBeat(beatIndex, !shouldResetToStart);
        }

        function refresh(resetIndex = true, loadOpts = {}) {
            const state = getState(api);
            if (!loadOpts?.streaming) syncThemeAndFont();
            const campaignActive = Boolean(openingDismissedByUser || hasPlayedStoryTurn || isGenerating || hasCampaignStarted(state) || lastGoodSnapshot);

            // 1) 流式直通：优先使用 SillyTavern STREAM_TOKEN_RECEIVED 传来的 liveStreamText！
            const liveText = typeof loadOpts?.liveStreamText === 'string' ? loadOpts.liveStreamText : '';
            if (loadOpts?.streaming && liveText) {
                const curCtx = (getHostWin()?.SillyTavern || root.SillyTavern)?.getContext?.();
                const chatLen = Array.isArray(curCtx?.chat) ? curCtx.chat.length : 0;
                const streamFloorIdx = Math.max(chatLen, pendingNewTurnBaselineIndex + 1);
                if (isBrokenOrEmptyAssistantText(liveText)) {
                    // AI 正在输出 <Thought> 或 <style> 尚未出正文：保持清爽等待状态，绝不回退成上一楼！
                    if (!beats.length) {
                        speakerEl.textContent = '命运推演中';
                        speakerTagEl.textContent = '思考中';
                        speakerTagEl.style.display = '';
                        textEl.innerHTML = '<span style="opacity:.8">AI 正在深度思考并构思本幕剧情，正文即将呈现…</span>';
                        nextHintEl.textContent = 'AI 生成中…';
                    }
                    return;
                }
                const fp = `${streamFloorIdx}:stream:${liveText.length}:${liveText.slice(0, 60)}:${liveText.slice(-40)}`;
                loadMessage(liveText, resetIndex, fp, loadOpts);
                return;
            }

            const latest = typeof options.readMessage === 'function'
                ? { text: options.readMessage(), index: 0, swipeId: 0 }
                : readLatestAssistantMessage({ allowOpeningFloor: !campaignActive });

            // 2) 已发送新输入、等待新 AI 楼层期间：若 chat 中最新 AI 楼层仍是发送前的旧楼层，绝不闪回旧楼！
            if (pendingNewTurnBaselineIndex >= 0 && isGenerating && latest.index <= pendingNewTurnBaselineIndex) {
                return;
            }
            if (latest.index > pendingNewTurnBaselineIndex || !isGenerating || loadOpts?.forceLatest) {
                pendingNewTurnBaselineIndex = -1;
            }

            if (latest.text && !isBrokenOrEmptyAssistantText(latest.text)) {
                const fp = `${latest.index}:${latest.swipeId ?? 0}:${latest.text.length}:${latest.text.slice(0, 60)}:${latest.text.slice(-40)}`;
                loadMessage(latest.text, resetIndex, fp, loadOpts);
            } else if (!loadOpts?.streaming && !isGenerating) {
                updateBackground(lastScene, state, false);
                if (restoreLastGoodFloorOrNotice('新楼生成未完成，已保留上一层剧情（可点重Roll重试）')) {
                    return;
                }
                if (!openingDismissedByUser && !hasPlayedStoryTurn && !hasCampaignStarted(state) && findOpeningSource(options)) {
                    openOpening(false);
                } else {
                    renderBeat(0, true);
                }
            }
        }

        function syncBodyActiveClass(active) {
            try {
                const body = getHostDoc()?.body;
                if (body && body.classList) {
                    body.classList.toggle('dl-gal-stage-active', Boolean(active));
                }
            } catch {}
        }

        const viewport = stageViewport(hostWin, stageEl, getHostStorage(), options.onOrientationChange);

        function open() {
            return options.withSceneRead ? options.withSceneRead(openStage) : openStage();
        }

        function openStage() {
            if (!isOpen) options?.beforeOpen?.();
            // Reading viewport/stop-button geometry after unhiding the whole stage
            // forces a synchronous reflow. refresh() applies the theme before paint.
            const hostBusy = isHostGeneratingNow();
            isOpen = true;
            stageEl.classList.add('is-open');
            toggleBtn.classList.add('is-hidden');
            syncBodyActiveClass(true);
            viewport.open();
            // 重进 Gal 时同步酒馆最新输入框草稿与实时生成状态，绝不重置当前阅读进度
            try {
                const hostTa = getHostDoc()?.getElementById?.('send_textarea');
                if (hostTa && inputEl && hostTa.value !== inputEl.value) {
                    isSyncingInput = true;
                    inputEl.value = hostTa.value;
                    autoResizeInput();
                    isSyncingInput = false;
                }
            } catch {
                isSyncingInput = false;
            }
            if (hostBusy !== isGenerating) {
                setGenerating(hostBusy, hostBusy ? 'AI 正在演绎本幕剧情…' : '');
            }
            if (stageEl.classList.contains('is-ui-hidden')) {
                setUiHidden(true);
            }
            try { getHostStorage()?.setItem?.(MODE_STORAGE_KEY, '1'); } catch {}
            refresh(false);
        }

        function close() {
            if (!typingDone && currentBeatFullHtml) {
                finishTyping();
            }
            saveReadingProgress();
            isOpen = false;
            cancelAuto();
            stopSkip();
            stopTyping();
            setUiHidden(false);
            stageEl.classList.remove('is-open');
            toggleBtn.classList.remove('is-hidden');
            syncBodyActiveClass(false);
            viewport.close();
            try { getHostStorage()?.setItem?.(MODE_STORAGE_KEY, '0'); } catch {}
        }

        function toggle() {
            if (isOpen) close();
            else open();
        }

        // 事件绑定：悬浮「Gal 舞台」按钮支持自由拖动 + 位置记忆（6px 阈值防误触）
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
        if (settingsBtn) settingsBtn.addEventListener('click', () => toggleDrawer('settings'));
        stageEl.querySelector('[data-gal-exit]').addEventListener('click', close);
        stageEl.querySelector('[data-gal-prev]').addEventListener('click', () => {
            stopSkip();
            prevBeat();
        });
        if (skipBtn) {
            skipBtn.title = '快进对话 (按住 Ctrl)';
            skipBtn.addEventListener('click', () => {
                if (skipMode) stopSkip();
                else startSkip();
            });
        }
        autoBtn.addEventListener('click', () => {
            stopSkip();
            autoMode = !autoMode;
            autoBtn.classList.toggle('is-active', autoMode);
            autoBtn.innerHTML = autoMode ? ICONS.pause : ICONS.play;
            autoBtn.title = autoMode ? '暂停自动播放' : '自动播放';
            if (autoMode && typingDone && beatIndex < beats.length - 1) {
                const curLen = String(beats[beatIndex]?.text || '').length;
                autoTimer = setTimeout(() => nextBeat(), computeAutoDelay(curLen));
            } else {
                cancelAuto();
            }
        });
        stageEl.querySelector('[data-gal-log]').addEventListener('click', () => toggleDrawer('log'));
        stageEl.querySelector('[data-gal-bg-pick]').addEventListener('click', () => toggleDrawer('bg'));
        openingBtn.addEventListener('click', () => {
            if (isOpeningOpen) closeOpening(true);
            else openOpening(true);
        });
        themeBtn.addEventListener('click', () => {
            writeTheme(currentTheme === 'light' ? 'dark' : 'light');
            syncThemeAndFont();
        });
        hideUiBtn.addEventListener('click', () => {
            setUiHidden(!stageEl.classList.contains('is-ui-hidden'));
        });
        stageEl.querySelector('[data-gal-drawer-close]').addEventListener('click', () => {
            activeDrawer = '';
            drawerEl.classList.remove('is-open');
        });
        drawerBodyEl.addEventListener('click', (e) => {
            const logItem = e.target.closest?.('[data-log-idx]');
            if (logItem) {
                renderBeat(Number(logItem.dataset.logIdx), true);
                activeDrawer = '';
                drawerEl.classList.remove('is-open');
                return;
            }
            const resetBtn = e.target.closest?.('[data-bg-reset]');
            if (resetBtn) {
                manualBgSlug = '';
                lastBgKey = '';
                updateBackground(beats[beatIndex]?.scene || lastScene, getState(api), true, beatDirectorTimeline[beatIndex]);
                return;
            }
            const bgItem = e.target.closest?.('[data-bg-url]');
            if (bgItem) {
                manualBgSlug = bgItem.dataset.bgSlug || 'manual';
                applyBgUrl(bgItem.dataset.bgUrl);
                if (bgItem.dataset.bgLabel) sceneTextEl.textContent = bgItem.dataset.bgLabel;
                return;
            }
            // Wardrobe clicks — update character sprite in-place without wiping all actors off stage!
            const applyWardrobeChange = (targetChar) => {
                const stateNow = getState(api);
                const eraNow = options?.directorState?.era || stateNow?.era || 'D1';
                const canonTarget = options?.matcher?.resolveCharacterPool?.(targetChar, eraNow)?.record?.name || targetChar;
                for (const k of Array.from(sceneOutfitMap.keys())) {
                    if (k.endsWith(`|${targetChar}`) || k.endsWith(`|${canonTarget}`)) {
                        sceneOutfitMap.delete(k);
                    }
                }
                if (beats.length > 0) {
                    rebuildBeatDirectorTimeline(stateNow);
                renderActorsForBeat(beatIndex, stateNow, beatDirectorTimeline[beatIndex]);
                }
                drawerBodyEl.querySelector('[data-w-results]')?.redraw?.(canonTarget);
            };
            const wOutfit = e.target.closest?.('[data-w-outfit]');
            if (wOutfit && options?.directorState) {
                options.directorState.setManualWardrobe(wOutfit.dataset.wChar, { outfit: wOutfit.dataset.wOutfit, exactFile: '', lockedByUser: true });
                applyWardrobeChange(wOutfit.dataset.wChar);
                return;
            }
            const wStage = e.target.closest?.('[data-w-stage]');
            if (wStage && options?.directorState) {
                options.directorState.setManualWardrobe(wStage.dataset.wChar, { stage: wStage.dataset.wStage, exactFile: '', lockedByUser: true });
                applyWardrobeChange(wStage.dataset.wChar);
                return;
            }
            const wFile = e.target.closest?.('[data-w-file]');
            if (wFile && options?.directorState) {
                options.directorState.setManualWardrobe(wFile.dataset.wChar, { exactFile: wFile.dataset.wFile, lockedByUser: true });
                applyWardrobeChange(wFile.dataset.wChar);
                return;
            }
            const wClear = e.target.closest?.('[data-w-clear]');
            if (wClear && options?.directorState) {
                options.directorState.clearManualWardrobe(wClear.dataset.wClear);
                applyWardrobeChange(wClear.dataset.wClear);
                return;
            }
            // Quick jump from Wardrobe -> Settings Alias Mapping tab
            const openAliasBtn = e.target.closest?.('[data-open-alias-tab]');
            if (openAliasBtn) {
                const prefill = openAliasBtn.getAttribute('data-open-alias-tab') || '';
                activeDrawer = 'settings';
                drawerEl.classList.add('is-open');
                renderSettingsDrawer('', 'aliases', prefill);
                return;
            }
            // Alias mapping tab actions
            const pickUnmatchedBtn = e.target.closest?.('[data-s-pick-unmatched]');
            if (pickUnmatchedBtn) {
                const nm = pickUnmatchedBtn.getAttribute('data-s-pick-unmatched') || '';
                aliasDraftPrefill = nm;
                const fromInp = drawerBodyEl.querySelector('[data-s-alias-from]');
                const toInp = drawerBodyEl.querySelector('[data-s-alias-to]');
                if (fromInp) fromInp.value = nm;
                if (toInp) toInp.focus();
                return;
            }
            if (e.target.closest?.('[data-s-add-alias]') && options?.settingsBridge?.setIdentityMapping) {
                const fromVal = String(drawerBodyEl.querySelector('[data-s-alias-from]')?.value || '').trim();
                const toVal = String(drawerBodyEl.querySelector('[data-s-alias-to]')?.value || '').trim();
                const isGlobal = Boolean(drawerBodyEl.querySelector('[data-s-alias-global]')?.checked);
                if (!fromVal || !toVal) {
                    renderSettingsDrawer('请先填写剧情中的名字和要映射的目标角色名', 'aliases', fromVal);
                    return;
                }
                const res = options.settingsBridge.setIdentityMapping(fromVal, toVal, isGlobal ? 'global' : 'chat');
                if (res?.ok) {
                    aliasDraftPrefill = '';
                    clearActors(true);
                    refresh(false);
                    renderSettingsDrawer(`已保存映射：${fromVal} → ${toVal}（已同步立绘与对话气泡）`, 'aliases', '');
                } else {
                    renderSettingsDrawer(res?.error || '保存映射失败', 'aliases', fromVal);
                }
                return;
            }
            const delAliasBtn = e.target.closest?.('[data-s-del-alias]');
            if (delAliasBtn && options?.settingsBridge?.removeIdentityMapping) {
                const aliasName = delAliasBtn.getAttribute('data-s-del-alias') || '';
                const scope = delAliasBtn.getAttribute('data-s-del-scope') || 'all';
                options.settingsBridge.removeIdentityMapping(aliasName, scope);
                clearActors(true);
                refresh(false);
                renderSettingsDrawer(`已移除映射「${aliasName}」`, 'aliases', '');
                return;
            }
            // Settings tab switch (通用与更新 <-> 角色映射 <-> 主角立绘)
            const sTabBtn = e.target.closest?.('[data-s-tab]');
            if (sTabBtn) {
                const nextTab = sTabBtn.getAttribute('data-s-tab') || 'general';
                renderSettingsDrawer('', nextTab);
                return;
            }
            // Settings & updater clicks
            if (e.target.closest?.('[data-s-check-update]') && options?.updater?.checkUpdate) {
                renderSettingsDrawer('正在连接 GitHub 检测更新…');
                Promise.resolve(options.updater.checkUpdate()).then((info) => {
                    latestUpdateInfo = info;
                    if (settingsBtn) settingsBtn.classList.toggle('has-update', Boolean(info?.hasUpdate));
                    renderSettingsDrawer(info?.ok ? (info.hasUpdate ? '检测到新的 Git 提交' : '当前已是最新版本') : (info?.error || '检测失败'));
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
                    renderSettingsDrawer(res?.ok ? `已加载图包：${res.name || url}` : (res?.error || '加载失败'));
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
                refreshPortraitStage();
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
        });
        let isSyncingInput = false;
        let lastSubmitTs = 0;
        let genStartWatchdog = null;
        let pointerDownInUi = false, tapStart = null;

        function clearGenStartWatchdog() {
            if (genStartWatchdog) {
                clearTimeout(genStartWatchdog);
                genStartWatchdog = null;
            }
        }

        function fillInput(text, { append = false, focus = true } = {}) {
            if (!inputEl) return false;
            const nextStr = String(text ?? '');
            isSyncingInput = true;
            try {
                const cur = String(inputEl.value || '');
                inputEl.value = append && cur ? `${cur}${cur.endsWith(' ') || cur.endsWith('\n') ? '' : ' '}${nextStr}` : nextStr;
                autoResizeInput();
                syncHostSendTextarea(inputEl.value, { silent: true });
                if (focus) {
                    inputEl.focus?.();
                    const len = inputEl.value.length;
                    inputEl.setSelectionRange?.(len, len);
                }
            } finally {
                isSyncingInput = false;
            }
            return true;
        }
        try {
            root.DouluoGalFillInput = fillInput;
            const hw = getHostWin();
            if (hw) hw.DouluoGalFillInput = fillInput;
        } catch {}

        choicesEl.addEventListener('click', (e) => {
            e.stopPropagation();
            const fillBtn = e.target.closest?.('[data-gal-choice-fill]');
            if (fillBtn) {
                const item = choices[Number(fillBtn.dataset.galChoiceFill)];
                if (item && item.text) {
                    fillInput(item.text, { append: false, focus: true });
                }
                return;
            }
            const sendChoiceBtn = e.target.closest?.('[data-gal-choice-send], [data-gal-choice-idx]');
            if (!sendChoiceBtn) return;
            const rawIdx = sendChoiceBtn.dataset.galChoiceSend ?? sendChoiceBtn.dataset.galChoiceIdx;
            const item = choices[Number(rawIdx)];
            if (!item || !item.text) return;
            openingDismissedByUser = true;
            hasPlayedStoryTurn = true;
            if (isOpeningOpen) closeOpening(true);
            const curLatestChoice = readLatestAssistantMessage({ allowOpeningFloor: false });
            pendingNewTurnBaselineIndex = Number.isInteger(curLatestChoice?.index) ? curLatestChoice.index : -1;
            genDispatchGraceUntil = Date.now() + 1800;
            showWaitingDialogue(item.text, '命运推演中', '已发送');
            setGenerating(true, 'AI 正在演绎本幕剧情…');
            notifyStageGenStart('choice');
            isSyncingInput = true;
            let sent = false;
            try {
                if (typeof options.onSend === 'function') {
                    options.onSend(item.text);
                    sent = true;
                } else {
                    sent = Boolean(sendUserMessage(item.text));
                }
            } finally {
                isSyncingInput = false;
            }
            if (!sent) {
                pendingNewTurnBaselineIndex = -1;
                genDispatchGraceUntil = 0;
                setGenerating(false);
                refresh(false);
            } else {
                clearGenStartWatchdog();
                genStartWatchdog = setTimeout(() => {
                    genStartWatchdog = null;
                    if (isGenerating && !isHostGeneratingNow()) {
                        pendingNewTurnBaselineIndex = -1;
                        genDispatchGraceUntil = 0;
                        setGenerating(false);
                        refresh(false, { forceLatest: true });
                    }
                }, 1800);
            }
        });
        stageEl.addEventListener('pointerdown', (e) => {
            pointerDownInUi = Boolean(e.target.closest?.('.dl-gal-topbar, .dl-gal-inputbar, .dl-gal-choices, .dl-gal-drawer, .dl-gal-opening-layer, .dl-gal-tip-pop, button, a, input, textarea, select, label, [data-tip]'));
            tapStart = !pointerDownInUi && e.isPrimary !== false ? { id:e.pointerId, x:e.clientX, y:e.clientY } : null;
        });
        stageEl.addEventListener('pointercancel', () => { tapStart = null; pointerDownInUi = true; });
        stageEl.addEventListener('pointerup', e => {
            if (tapStart && (tapStart.id !== e.pointerId || Math.hypot(tapStart.x-e.clientX, tapStart.y-e.clientY) > 10)) pointerDownInUi = true;
            tapStart = null;
        });
        stageEl.addEventListener('click', (e) => {
            if (pointerDownInUi) {
                pointerDownInUi = false;
                return;
            }
            if (isOpeningOpen || activeDrawer) return;
            if (e.target.closest?.('.dl-gal-topbar, .dl-gal-inputbar, .dl-gal-choices, .dl-gal-drawer, .dl-gal-opening-layer, .dl-gal-tip-pop, button, a, input, textarea, select, label, [data-tip]')) return;
            try {
                const hw = getHostWin() || root;
                const sel = hw?.getSelection?.();
                if (sel && String(sel).trim().length > 0) return;
            } catch {}
            if (stageEl.classList.contains('is-ui-hidden')) {
                setUiHidden(false);
                return;
            }
            if (skipMode) {
                stopSkip();
                return;
            }
            nextBeat();
        });

        // data-tip 悬浮提示支持（兼容样式美化注解与移动端点击）
        const showTip = (target) => {
            const tip = target?.getAttribute?.('data-tip');
            if (!tip) return;
            tipPopEl.textContent = tip;
            tipPopEl.style.display = 'block';
            const rect = target.getBoundingClientRect();
            const [left,top] = viewport.tipPosition(rect,tipPopEl);
            tipPopEl.style.left = `${left}px`;
            tipPopEl.style.top = `${top}px`;
        };
        const hideTip = () => { tipPopEl.style.display = 'none'; };
        textEl.addEventListener('mouseover', (e) => {
            const t = e.target.closest?.('[data-tip]');
            if (t) showTip(t);
        });
        textEl.addEventListener('mouseout', (e) => {
            if (e.target.closest?.('[data-tip]')) hideTip();
        });
        textEl.addEventListener('click', (e) => {
            const t = e.target.closest?.('[data-tip]');
            if (t) {
                e.stopPropagation();
                if (tipPopEl.style.display === 'block') hideTip();
                else showTip(t);
            } else if (tipPopEl.style.display === 'block') {
                hideTip();
            }
        });

        if (rerollBtn) {
            rerollBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                rerollSillyTavernMessage();
            });
        }
        function autoResizeInput() {
            if (!inputEl) return;
            try {
                inputEl.style.height = 'auto';
                const sh = Number(inputEl.scrollHeight) || 0;
                if (sh > 0) {
                    inputEl.style.height = `${Math.min(112, Math.max(24, sh))}px`;
                }
            } catch {}
        }

        let hostGenObserver = null;
        let genDispatchGraceUntil = 0;

        function readDomHostGenerating() {
            try {
                const hw = getHostWin() || root;
                const hd = getHostDoc();
                // SillyTavern 官方唯一权威生成态标记 (public/script.js: activateSendButtons / deactivateSendButtons):
                // 1) document.body.dataset.generating === 'true'
                // 2) #mes_stop 计算样式 display !== 'none' (开始生成设为 'flex'，结束设为 'none')
                // 严禁把 #send_but.displayNone 当作生成中（ST 未连 API 时也带 displayNone）！
                if (hd?.body?.dataset?.generating === 'true') return true;
                const stopEl = hd?.getElementById?.('mes_stop');
                if (stopEl) {
                    const inlineDisp = String(stopEl.style?.display || '').trim().toLowerCase();
                    if (inlineDisp && inlineDisp !== 'none') return true;
                    if (inlineDisp === 'none') return false;
                    const cs = hw?.getComputedStyle?.(stopEl);
                    if (cs) {
                        return cs.display !== 'none' && cs.visibility !== 'hidden';
                    }
                }
                // 无原生 ST DOM（如纯单测环境）时再回退读取注入的回调或 streamingProcessor
                if (typeof options?.isHostGenerating === 'function') {
                    return Boolean(options.isHostGenerating());
                }
                if (hw?.is_send_press === true) return true;
                const ctx = (hw?.SillyTavern || root?.SillyTavern)?.getContext?.();
                if (ctx?.streamingProcessor && !ctx.streamingProcessor.isFinished && !ctx.streamingProcessor.isStopped) return true;
            } catch {}
            return false;
        }

        function isHostGeneratingNow() {
            return readDomHostGenerating();
        }

        function syncButtonWithHostDom() {
            const hostBusy = readDomHostGenerating();
            if (hostBusy) {
                if (!isGenerating) {
                    setGenerating(true, 'AI 正在演绎本幕剧情…');
                }
                return;
            }
            // 刚在 Gal 内点击发送后的极短窗口（< 1.5s）等待酒馆异步切到 generating，过期后立刻以酒馆 DOM 为准回落发送态
            if (isGenerating && Date.now() >= genDispatchGraceUntil) {
                pendingNewTurnBaselineIndex = -1;
                setGenerating(false);
            }
        }

        // 实时镜像酒馆原生发送/停止按钮状态（body[data-generating] 与 #mes_stop），保证 100% 同步不卡红
        try {
            const hd = getHostDoc();
            if (hd && typeof MutationObserver === 'function') {
                hostGenObserver = new MutationObserver(() => {
                    syncButtonWithHostDom();
                });
                if (hd.body) {
                    hostGenObserver.observe(hd.body, { attributes: true, attributeFilter: ['data-generating'] });
                }
                const stopEl = hd.getElementById?.('mes_stop');
                if (stopEl) {
                    hostGenObserver.observe(stopEl, { attributes: true, attributeFilter: ['style', 'class'] });
                }
            }
        } catch {}

        function submitGalInput() {
            const now = Date.now();
            if (now - lastSubmitTs < 220) return;
            lastSubmitTs = now;

            if (isGenerating) {
                // 若宿主实际早已停止生成但事件漏触发，先恢复状态再按本次输入正常发送，绝不卡死按钮
                if (!isHostGeneratingNow()) {
                    pendingNewTurnBaselineIndex = -1;
                    setGenerating(false);
                } else {
                    clearGenStartWatchdog();
                    stopSillyTavernGeneration();
                    return;
                }
            }
            const rawVal = String(inputEl?.value ?? '');
            const val = rawVal.trim();
            isSyncingInput = true;
            try {
                inputEl.value = '';
                autoResizeInput();
            } finally {
                isSyncingInput = false;
            }
            openingDismissedByUser = true;
            hasPlayedStoryTurn = true;
            if (isOpeningOpen) closeOpening(true);
            // 记录发送前的最新 AI 楼层索引，并立刻切入清爽等待状态，绝不继续停留在上一条 AI 楼层！
            const curLatestBeforeSend = readLatestAssistantMessage({ allowOpeningFloor: false });
            pendingNewTurnBaselineIndex = Number.isInteger(curLatestBeforeSend?.index) ? curLatestBeforeSend.index : -1;
            genDispatchGraceUntil = Date.now() + 1800;
            showWaitingDialogue(val, '命运推演中', val ? '已发送' : '续写中');
            setGenerating(true, val ? 'AI 正在演绎本幕剧情…' : 'AI 正在续写本幕剧情…');
            notifyStageGenStart('send');

            // 关键：在 syncHostSendTextarea + btn.click() 期间锁住双向同步，彻底杜绝已发送文本被反弹回 Gal 输入框！
            isSyncingInput = true;
            let dispatched = false;
            try {
                if (typeof options.onSend === 'function') {
                    options.onSend(val);
                    dispatched = true;
                } else {
                    dispatched = Boolean(sendUserMessage(val));
                }
                inputEl.value = '';
                autoResizeInput();
            } finally {
                isSyncingInput = false;
            }

            if (!dispatched) {
                pendingNewTurnBaselineIndex = -1;
                genDispatchGraceUntil = 0;
                setGenerating(false);
                refresh(false);
                return;
            }
            clearGenStartWatchdog();
            genStartWatchdog = setTimeout(() => {
                genStartWatchdog = null;
                if (isGenerating && !isHostGeneratingNow()) {
                    pendingNewTurnBaselineIndex = -1;
                    genDispatchGraceUntil = 0;
                    setGenerating(false);
                    refresh(false, { forceLatest: true });
                }
            }, 1800);
        }

        if (inputEl) {
            // 初始化时若酒馆原生输入框已有草稿，同步过来；Gal 输入时仅静默镜像值，避免高频触发酒馆 autocomplete/jQuery 抢焦点
            try {
                const hostTa = getHostDoc()?.getElementById?.('send_textarea');
                if (hostTa && hostTa.value && !inputEl.value) {
                    isSyncingInput = true;
                    inputEl.value = hostTa.value;
                    autoResizeInput();
                    isSyncingInput = false;
                }
            } catch {
                isSyncingInput = false;
            }
            inputEl.addEventListener('input', (ev) => {
                autoResizeInput();
                if (isSyncingInput || ev?.isComposing) return;
                isSyncingInput = true;
                try {
                    const hostTa = getHostDoc()?.getElementById?.('send_textarea');
                    if (hostTa && hostTa.value !== inputEl.value) {
                        syncHostSendTextarea(inputEl.value, { silent: true });
                    }
                } catch {}
                finally {
                    isSyncingInput = false;
                }
            });
            try {
                const hostTa = getHostDoc()?.getElementById?.('send_textarea');
                if (hostTa && !hostTa.__dlGalInputBound) {
                    hostTa.__dlGalInputBound = true;
                    hostTa.addEventListener('input', () => {
                        if (isSyncingInput) return;
                        if (inputEl && inputEl.value !== hostTa.value) {
                            isSyncingInput = true;
                            try {
                                inputEl.value = hostTa.value;
                                autoResizeInput();
                            } finally {
                                isSyncingInput = false;
                            }
                        }
                    });
                }
            } catch {}
            // 彻底阻断输入框内的所有键盘事件冒泡至 SillyTavern 全局快捷键（防止方向键/空格/数字键误触发换页、编辑或快捷回复）
            inputEl.addEventListener('keydown', (ke) => {
                if (ke.key === 'Escape') {
                    ke.stopPropagation();
                    inputEl.blur();
                    return;
                }
                ke.stopPropagation();
                if (ke.isComposing || ke.keyCode === 229) return;
                if (ke.key === 'Enter' && !ke.shiftKey) {
                    ke.preventDefault();
                    submitGalInput();
                }
            });
            inputEl.addEventListener('keyup', (ke) => { ke.stopPropagation(); });
            inputEl.addEventListener('keypress', (ke) => { ke.stopPropagation(); });
            inputEl.addEventListener('click', (ce) => { ce.stopPropagation(); });
        }

        formEl.addEventListener('submit', (e) => {
            e.preventDefault();
            e.stopPropagation();
            submitGalInput();
        });

        let ctrlHoldSkip = false;
        const isEditableTarget = (target) => {
            if (!target || typeof target !== 'object') return false;
            const tag = String(target.tagName || '').toUpperCase();
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
            if (target.isContentEditable) return true;
            try {
                if (target.closest?.('.dl-gal-inputbar, .dl-gal-drawer, #douluo-floating-hud-root, [contenteditable="true"]')) return true;
            } catch {}
            return false;
        };
        const onKeyDown = (e) => {
            if (!isOpen) return;
            if (isEditableTarget(e.target) || isEditableTarget(getHostDoc()?.activeElement)) return;
            if (e.key === 'Control' && !isOpeningOpen && !ctrlHoldSkip) {
                ctrlHoldSkip = true;
                if (!skipMode) startSkip();
                return;
            }
            if (e.key === 'Escape') {
                if (skipMode) {
                    stopSkip();
                } else if (activeDrawer) {
                    activeDrawer = '';
                    drawerEl.classList.remove('is-open');
                } else if (isOpeningOpen) {
                    closeOpening(true);
                } else {
                    close();
                }
            } else if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') {
                if (!isOpeningOpen) {
                    e.preventDefault();
                    if (skipMode) stopSkip();
                    else nextBeat();
                }
            } else if (e.key === 'ArrowLeft') {
                if (!isOpeningOpen) {
                    stopSkip();
                    prevBeat();
                }
            } else if (e.key === 'h' || e.key === 'H') {
                hideUiBtn.click();
            }
        };
        const onKeyUp = (e) => {
            if (e.key === 'Control' && ctrlHoldSkip) {
                ctrlHoldSkip = false;
                stopSkip();
            }
        };
        getHostDoc().addEventListener('keydown', onKeyDown);
        getHostDoc().addEventListener('keyup', onKeyUp);

        // 监听内嵌完整开局前端的时代预览与提交事件
        const onWindowMessage = (ev) => {
            const data = ev?.data;
            if (!data || typeof data !== 'object') return;
            if (data.type === 'douluo:gal-era-preview' && data.era) {
                previewOpeningEraById(data.era);
                return;
            }
            if (data.type === 'douluo:commit-opening') {
                hasPlayedStoryTurn = true;
                manualOpeningRequested = false;
                if (isOpeningOpen) closeOpening();
                beats = [];
                choices = [];
                clearActors(true);
                dialogHeadEl.classList.remove('is-empty');
                speakerEl.textContent = '命运编织中';
                speakerTagEl.textContent = '开局已提交';
                speakerTagEl.style.display = '';
                textEl.textContent = '已提交开局设定，正在生成第一章剧情…';
                setGenerating(true, '已提交开局设定，正在生成第一章剧情…');
                notifyStageGenStart('opening');

                // 关键保底：当 srcdoc 隔离 iframe 内未拿到 DouluoRuntime 导致 dispatched === false 时，由 Gal 宿主主动调用 commitOpening 或补发开局消息！
                if (!data.dispatched && data.summary) {
                    const rt = (api && typeof api.commitOpening === 'function' ? api : null)
                        || getHostWin()?.DouluoRuntime
                        || root?.DouluoRuntime;
                    if (rt && typeof rt.commitOpening === 'function') {
                        Promise.resolve(rt.commitOpening(data.summary)).then((res) => {
                            if (res && res.dispatched === false && res.openingText) {
                                sendUserMessage(res.openingText);
                            }
                        }).catch(() => {
                            const fbText = buildOpeningFallbackDispatchText(data.summary);
                            if (fbText) sendUserMessage(fbText);
                        });
                    } else {
                        const fbText = buildOpeningFallbackDispatchText(data.summary);
                        if (fbText) sendUserMessage(fbText);
                    }
                }
            }
        };
        getHostWin()?.addEventListener?.('message', onWindowMessage);

        // v3.0 古月娜小人护航：拖动小人/状态栏面板经过开局 iframe 时临时穿透 iframe 防止卡死断触，且在屏幕任意位置单击小人即可打开状态栏
        let hudDragTrack = null;
        const onHostHudPointerDown = (e) => {
            const target = e.target;
            if (!target || !target.closest) return;
            const inMascot = target.closest('#douluo-floating-hud-root .dl-mascot-wrap');
            const inPanel = target.closest('#douluo-floating-hud-root .dl-panel-shell');
            if (!inMascot && !inPanel) return;
            stageEl.classList.add('is-hud-dragging');
            if (inMascot && !target.closest('.dl-pill-btn')) {
                hudDragTrack = {
                    id: e.pointerId,
                    x: e.clientX,
                    y: e.clientY,
                    moved: false,
                    onChibi: Boolean(target.closest('.dl-chibi-btn')),
                };
            }
        };
        const onHostHudPointerMove = (e) => {
            if (hudDragTrack && (e.pointerId === undefined || e.pointerId === hudDragTrack.id)) {
                if (Math.hypot(e.clientX - hudDragTrack.x, e.clientY - hudDragTrack.y) > 6) {
                    hudDragTrack.moved = true;
                }
            }
        };
        const onHostHudPointerEnd = (e) => {
            stageEl.classList.remove('is-hud-dragging');
            if (hudDragTrack && (e.pointerId === undefined || e.pointerId === hudDragTrack.id)) {
                const track = hudDragTrack;
                hudDragTrack = null;
                if (!track.moved && track.onChibi && (e.type === 'pointerup' || e.type === 'touchend')) {
                    // 在屏幕任意位置轻点古月娜小人直接打开状态栏，避免 dblclick 被 setPointerCapture 吞掉
                    setTimeout(() => {
                        try {
                            const hudRoot = getHostDoc()?.getElementById?.('douluo-floating-hud-root');
                            const panel = hudRoot?.querySelector?.('.dl-panel-shell');
                            if (panel && !panel.hidden) return;
                            const rt = api || getHostWin()?.DouluoRuntime || root.DouluoRuntime;
                            const hudInst = typeof rt?.getHud === 'function' ? rt.getHud() : null;
                            if (typeof hudInst?.open === 'function') {
                                hudInst.open();
                                return;
                            }
                            if (typeof rt?.openHud === 'function') {
                                rt.openHud();
                                return;
                            }
                            const pill = hudRoot?.querySelector?.('.dl-mascot-wrap .dl-pill-btn');
                            if (pill) pill.click();
                        } catch {}
                    }, 30);
                }
            }
        };
        getHostDoc().addEventListener('pointerdown', onHostHudPointerDown, true);
        getHostDoc().addEventListener('pointermove', onHostHudPointerMove, true);
        getHostDoc().addEventListener('pointerup', onHostHudPointerEnd, true);
        getHostDoc().addEventListener('pointercancel', onHostHudPointerEnd, true);
        getHostDoc().addEventListener('touchstart', onHostHudPointerDown, true);
        getHostDoc().addEventListener('touchend', onHostHudPointerEnd, true);
        getHostDoc().addEventListener('touchcancel', onHostHudPointerEnd, true);

        // 监听 2.8.2 HUD 主题切换、人物娘化开关、状态栏主角立绘导入与手机横屏自适配
        const onStorage = (ev) => {
            if (!ev || ev.key === THEME_STORAGE_KEY || ev.key === FONT_SCALE_KEY) {
                syncThemeAndFont();
            }
            if (ev && ev.key === 'douluo_genderbend_v1') {
                onGenderbendChange();
            }
        };
        const onGenderbendChange = () => {
            sceneOutfitMap.clear();
            const liveState = getState(api);
            try {
                const dState = options?.directorState;
                if (dState && typeof dState.replayChat === 'function' && dState.lastRawText) {
                    dState.processMessage(dState.lastRawText, { era: liveState?.era || dState.era || '' });
                }
            } catch {}
            rebuildBeatDirectorTimeline(liveState);
            if (beats.length > 0) {
                clearActors(true);
                buildTurnCast(liveState);
                renderBeat(beatIndex, true);
            }
        };
        const onOpenUserSpriteEvent = () => {
            if (!isOpen) open();
            if (activeDrawer !== 'user-sprite') toggleDrawer('user-sprite');
        };
        getHostWin()?.addEventListener?.('storage', onStorage);
        getHostWin()?.addEventListener?.('douluo:genderbend-change', onGenderbendChange);
        getHostWin()?.addEventListener?.('douluo:open-user-sprite', onOpenUserSpriteEvent);
        root?.addEventListener?.('douluo:genderbend-change', onGenderbendChange);
        root?.addEventListener?.('douluo:open-user-sprite', onOpenUserSpriteEvent);

        syncThemeAndFont();
        const savedMode = getHostStorage()?.getItem?.(MODE_STORAGE_KEY);
        if (options.autoOpen === true || (options.autoOpen !== false && savedMode !== "0")) {
            open();
        }

        const openUserSpriteDrawer = () => {
            if (!isOpen) open();
            if (activeDrawer !== 'user-sprite') toggleDrawer('user-sprite');
        };

        const instanceApi = {
            open,
            close,
            getOrientation: viewport.preference,
            setOrientation: viewport.select,
            toggle,
            refresh,
            loadMessage,
            nextBeat,
            prevBeat,
            openOpening,
            closeOpening,
            openUserSpriteDrawer,
            fillInput,
            isOpeningOpen: () => isOpeningOpen,
            markUserTurnDispatched: () => {
                openingDismissedByUser = true;
                hasPlayedStoryTurn = true;
                if (isOpeningOpen) closeOpening(true);
            },
            resetChatSession: () => {
                manualOpeningRequested = false;
                openingDismissedByUser = false;
                hasPlayedStoryTurn = false;
                lastGoodSnapshot = null;
                lastMsgFingerprint = '';
                lastFloorKey = '';
                streamedFloorSig = '';
                lastFloorContentSig = '';
                lastReadBeatSig = '';
                beatIndex = 0;
                pendingNewTurnBaselineIndex = -1;
                lastScene = null;
                ++bgRequest;
                manualBgSlug = visibleBg = lastBgKey = '';
                clearTimeout(preloadTimer);
                for (const layer of [bgA,bgB]) {
                    layer.classList.remove('is-visible');
                    layer.style.backgroundImage = '';
                }
                rerollBaselineFp = '';
                sceneOutfitMap.clear();
                beats = [];
                choices = [];
                clearActors(true);
            },
            isOpen: () => isOpen,
            isGenerating: () => isGenerating,
            setGenerating,
            reroll: rerollSillyTavernMessage,
            getBeats: () => beats.slice(),
            setUpdateInfo: (info) => {
                latestUpdateInfo = info || null;
                if (settingsBtn) settingsBtn.classList.toggle('has-update', Boolean(info?.hasUpdate));
                if (activeDrawer === 'settings') renderSettingsDrawer('');
            },
            resetLauncherPos,
            getTheme: () => currentTheme,
            setTheme: (t) => { writeTheme(t); syncThemeAndFont(); },
            getUserSpriteConfig: () => getMergedUserSpriteConfig(),
            setUserSpriteConfig: (cfg) => {
                userSpriteCfg = writeUserSpriteConfig(cfg);
                if (beats.length > 0) {
                    clearActors(true);
                    buildTurnCast(getState(api));
                    renderBeat(beatIndex, true);
                }
                return userSpriteCfg;
            },
            getState: () => ({ isOpen, isOpeningOpen, beatIndex, totalBeats: beats.length, theme: currentTheme }),
            destroy: () => {
                destroyed = true;
                clearTimeout(preloadTimer);
                inFlightImages.clear();
                for (const url of Object.values(userBlobUrls)) URL.revokeObjectURL(url);
                cancelAuto();
                stopTyping();
                clearGenStartWatchdog();
                try { hostGenObserver?.disconnect?.(); } catch {}
                hostGenObserver = null;
                getHostDoc().removeEventListener('keydown', onKeyDown);
                getHostDoc().removeEventListener('keyup', onKeyUp);
                getHostDoc().removeEventListener('pointerdown', onHostHudPointerDown, true);
                getHostDoc().removeEventListener('pointermove', onHostHudPointerMove, true);
                getHostDoc().removeEventListener('pointerup', onHostHudPointerEnd, true);
                getHostDoc().removeEventListener('pointercancel', onHostHudPointerEnd, true);
                getHostDoc().removeEventListener('touchstart', onHostHudPointerDown, true);
                getHostDoc().removeEventListener('touchend', onHostHudPointerEnd, true);
                getHostDoc().removeEventListener('touchcancel', onHostHudPointerEnd, true);
                getHostWin()?.removeEventListener?.('message', onWindowMessage);
                getHostWin()?.removeEventListener?.('storage', onStorage);
                getHostWin()?.removeEventListener?.('douluo:genderbend-change', onGenderbendChange);
                getHostWin()?.removeEventListener?.('douluo:open-user-sprite', onOpenUserSpriteEvent);
                root?.removeEventListener?.('douluo:genderbend-change', onGenderbendChange);
                root?.removeEventListener?.('douluo:open-user-sprite', onOpenUserSpriteEvent);
                viewport.close();
                syncBodyActiveClass(false);
                stageEl.remove();
                toggleBtn.remove();
            },
        };
        stageApi._activeInstance = instanceApi;
        return instanceApi;
    }

    const stageApi = {
        mount,
        getActiveInstance: () => stageApi._activeInstance || null,
        extractBeats,
        sanitizeStreamingRawText,
        isLikelyCompleteTurnText,
        computeSlotLayout,
        openUserSpriteDrawer: () => stageApi._activeInstance?.openUserSpriteDrawer?.(),
    };
    return stageApi;
}

export const DouluoGalStage = createGalStageEngine();
export function mountGalStage(api, options = {}) {
    return DouluoGalStage.mount(api, options);
}
