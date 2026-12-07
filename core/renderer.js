/**
 * Douluo Gal Engine — Framework-Agnostic Frosted Liquid Glass Stage Renderer
 *
 * Mounts into any DOM container (SillyTavern overlay, standalone web app, Electron/Tauri).
 * Zero Tavern Helper or jQuery dependency.
 * All event listeners and DOM nodes are cleanly removed on `destroy()`.
 */

const ICONS = {
    protagonist: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-3.5 3.6-6 8-6s8 2.5 8 6"/></svg>`,
    wardrobe: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12l2 5-3 2v11H7V10L4 8l2-5z"/><path d="M9.5 3a2.5 2.5 0 0 0 5 0"/></svg>`,
    settings: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
    themeDark: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>`,
    themeLight: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`,
    hideUi: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>`,
    fullscreen: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/></svg>`,
    close: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>`,
    prev: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>`,
    next: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>`,
    send: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/></svg>`,
};

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function loadImgWithFallback(imgEl, urls, onDone) {
    const list = Array.isArray(urls) ? urls.filter(Boolean) : [];
    if (!list.length) {
        imgEl.removeAttribute('src');
        if (onDone) onDone(false);
        return;
    }

    const token = String((Number(imgEl.dataset.loadToken || '0') || 0) + 1);
    imgEl.dataset.loadToken = token;

    let idx = 0;
    const tryNext = () => {
        if (imgEl.dataset.loadToken !== token) return;
        if (idx >= list.length) {
            imgEl.classList.add('dge-img-failed');
            if (onDone) onDone(false);
            return;
        }
        const url = list[idx++];
        if (imgEl.dataset.loadedUrl === url && imgEl.complete && imgEl.naturalWidth > 0) {
            imgEl.classList.remove('dge-img-failed');
            if (onDone) onDone(true);
            return;
        }
        imgEl.onload = () => {
            if (imgEl.dataset.loadToken !== token) return;
            imgEl.dataset.loadedUrl = url;
            imgEl.classList.remove('dge-img-failed');
            if (onDone) onDone(true);
        };
        imgEl.onerror = () => {
            if (imgEl.dataset.loadToken !== token) return;
            tryNext();
        };
        imgEl.src = url;
    };
    tryNext();
}

export class GalStageRenderer {
    constructor(container, state, matcher, hooks = {}) {
        this.container = container;
        this.state = state;
        this.matcher = matcher;
        this.hooks = hooks; // { onSettingsChange, onSendInput, onClose }
        this.uiHidden = false;
        this.drawerOpen = false;
        this.drawerTab = 'wardrobe'; // 'wardrobe' | 'backgrounds'
        this._boundCleanup = [];
        this._lastBgPath = '';
        this._buildDom();
        this._bindEvents();
        this.render();
    }

    _on(el, evt, fn, opts) {
        if (!el) return;
        el.addEventListener(evt, fn, opts);
        this._boundCleanup.push(() => el.removeEventListener(evt, fn, opts));
    }

    _buildDom() {
        this.root = document.createElement('div');
        this.root.className = 'dge-stage';
        this.root.setAttribute('data-theme', this.state.settings.theme || 'dark');
        this.root.innerHTML = `
            <div class="dge-bg-layer">
                <img class="dge-bg-img dge-bg-back" alt="" decoding="async" />
                <img class="dge-bg-img dge-bg-front" alt="" decoding="async" />
                <div class="dge-bg-vignette"></div>
            </div>

            <div class="dge-sprites-layer" aria-label="角色立绘舞台">
                <div class="dge-slot dge-slot-left" data-slot="left"><img class="dge-sprite-img" alt="" decoding="async" /></div>
                <div class="dge-slot dge-slot-center" data-slot="center"><img class="dge-sprite-img" alt="" decoding="async" /></div>
                <div class="dge-slot dge-slot-right" data-slot="right"><img class="dge-sprite-img" alt="" decoding="async" /></div>
            </div>

            <div class="dge-top-bar">
                <div class="dge-scene-pill" title="当前纪元与场景">
                    <span class="dge-era-dot"></span>
                    <span class="dge-scene-label">斗罗纪元</span>
                </div>
                <div class="dge-icon-bar" role="toolbar" aria-label="舞台控制">
                    <button type="button" class="dge-icon-btn" data-action="toggle-protagonist" title="主角立绘（默认关闭）">${ICONS.protagonist}</button>
                    <button type="button" class="dge-icon-btn" data-action="toggle-drawer" title="衣橱与场景手调">${ICONS.wardrobe}</button>
                    <button type="button" class="dge-icon-btn" data-action="open-settings" title="舞台设置与图包">${ICONS.settings}</button>
                    <button type="button" class="dge-icon-btn" data-action="toggle-theme" title="切换明暗毛玻璃">${ICONS.themeLight}</button>
                    <button type="button" class="dge-icon-btn" data-action="toggle-ui" title="隐藏对话框（纯赏图）">${ICONS.hideUi}</button>
                    <button type="button" class="dge-icon-btn" data-action="toggle-fullscreen" title="全屏舞台">${ICONS.fullscreen}</button>
                    <button type="button" class="dge-icon-btn" data-action="close-stage" title="收起 Gal 舞台">${ICONS.close}</button>
                </div>
            </div>

            <button type="button" class="dge-restore-ui-btn" data-action="restore-ui" title="恢复界面">显示对话框</button>

            <div class="dge-dialogue-wrap">
                <div class="dge-dialogue-glass">
                    <div class="dge-dialogue-header">
                        <span class="dge-speaker-badge"></span>
                        <div class="dge-pager">
                            <button type="button" class="dge-mini-btn" data-action="prev-page" title="上一页">${ICONS.prev}</button>
                            <span class="dge-page-counter">1 / 1</span>
                            <button type="button" class="dge-mini-btn" data-action="next-page" title="下一页">${ICONS.next}</button>
                        </div>
                    </div>
                    <div class="dge-dialogue-body" data-action="advance-page"></div>
                    <div class="dge-quick-reply" style="display:none;">
                        <input type="text" class="dge-reply-input" placeholder="输入行动或台词，回车发送…" />
                        <button type="button" class="dge-send-btn" data-action="send-reply" title="发送">${ICONS.send}</button>
                    </div>
                </div>
            </div>

            <aside class="dge-drawer" aria-hidden="true">
                <div class="dge-drawer-head">
                    <div class="dge-drawer-tabs">
                        <button type="button" class="dge-tab is-active" data-tab="wardrobe">衣橱</button>
                        <button type="button" class="dge-tab" data-tab="backgrounds">场景</button>
                        <button type="button" class="dge-tab" data-tab="settings">设置</button>
                    </div>
                    <button type="button" class="dge-icon-btn dge-icon-btn-sm" data-action="close-drawer" title="关闭面板">${ICONS.close}</button>
                </div>
                <div class="dge-drawer-body"></div>
            </aside>
        `;

        this.container.appendChild(this.root);

        this.els = {
            bgBack: this.root.querySelector('.dge-bg-back'),
            bgFront: this.root.querySelector('.dge-bg-front'),
            sceneLabel: this.root.querySelector('.dge-scene-label'),
            slots: {
                left: this.root.querySelector('.dge-slot-left'),
                center: this.root.querySelector('.dge-slot-center'),
                right: this.root.querySelector('.dge-slot-right'),
            },
            speaker: this.root.querySelector('.dge-speaker-badge'),
            body: this.root.querySelector('.dge-dialogue-body'),
            pageCounter: this.root.querySelector('.dge-page-counter'),
            protagBtn: this.root.querySelector('[data-action="toggle-protagonist"]'),
            drawerBtn: this.root.querySelector('[data-action="toggle-drawer"]'),
            settingsBtn: this.root.querySelector('[data-action="open-settings"]'),
            themeBtn: this.root.querySelector('[data-action="toggle-theme"]'),
            drawer: this.root.querySelector('.dge-drawer'),
            drawerBody: this.root.querySelector('.dge-drawer-body'),
            quickReplyWrap: this.root.querySelector('.dge-quick-reply'),
            replyInput: this.root.querySelector('.dge-reply-input'),
        };

        if (typeof this.hooks.onSendInput === 'function') {
            this.els.quickReplyWrap.style.display = 'flex';
        }
    }

    _bindEvents() {
        this._on(this.root, 'click', (e) => {
            const btn = e.target.closest('[data-action]');
            if (!btn) return;
            const action = btn.dataset.action;

            if (action === 'toggle-protagonist') {
                const next = !this.state.settings.showProtagonistSprite;
                this.state.updateSettings({ showProtagonistSprite: next });
                this.hooks.onSettingsChange?.({ showProtagonistSprite: next });
                this.render();
            } else if (action === 'toggle-drawer') {
                if (this.drawerOpen && this.drawerTab !== 'settings') {
                    this.drawerOpen = false;
                } else {
                    this.drawerOpen = true;
                    if (this.drawerTab === 'settings') this.drawerTab = 'wardrobe';
                }
                this._renderDrawer();
            } else if (action === 'open-settings') {
                if (this.drawerOpen && this.drawerTab === 'settings') {
                    this.drawerOpen = false;
                } else {
                    this.drawerOpen = true;
                    this.drawerTab = 'settings';
                }
                this._renderDrawer();
            } else if (action === 'close-drawer') {
                this.drawerOpen = false;
                this._renderDrawer();
            } else if (action === 'toggle-theme') {
                const next = this.state.settings.theme === 'light' ? 'dark' : 'light';
                this.state.updateSettings({ theme: next });
                this.hooks.onSettingsChange?.({ theme: next });
                this.render();
            } else if (action === 'toggle-ui') {
                this.uiHidden = true;
                this.root.classList.add('is-ui-hidden');
            } else if (action === 'restore-ui') {
                this.uiHidden = false;
                this.root.classList.remove('is-ui-hidden');
            } else if (action === 'toggle-fullscreen') {
                this._toggleFullscreen();
            } else if (action === 'close-stage') {
                this.hooks.onClose?.();
            } else if (action === 'prev-page') {
                if (this.state.prevPage()) this.render();
            } else if (action === 'next-page' || action === 'advance-page') {
                if (this.state.nextPage()) this.render();
            } else if (action === 'send-reply') {
                this._submitReply();
            }
        });

        this._on(this.els.drawer, 'click', (e) => {
            const tabBtn = e.target.closest('[data-tab]');
            if (tabBtn) {
                this.drawerTab = tabBtn.dataset.tab;
                this._renderDrawer();
                return;
            }
            const outfitBtn = e.target.closest('[data-pick-outfit]');
            if (outfitBtn) {
                const ch = outfitBtn.dataset.char;
                const outfit = outfitBtn.dataset.pickOutfit;
                this.state.setManualWardrobe(ch, { outfit, exactFile: '', lockedByUser: true });
                this.render();
                this._renderDrawer();
                return;
            }
            const stageBtn = e.target.closest('[data-pick-stage]');
            if (stageBtn) {
                const ch = stageBtn.dataset.char;
                const stage = stageBtn.dataset.pickStage;
                this.state.setManualWardrobe(ch, { stage, exactFile: '', lockedByUser: true });
                this.render();
                this._renderDrawer();
                return;
            }
            const fileBtn = e.target.closest('[data-pick-file]');
            if (fileBtn) {
                const ch = fileBtn.dataset.char;
                const exactFile = fileBtn.dataset.pickFile;
                this.state.setManualWardrobe(ch, { exactFile, lockedByUser: true });
                this.render();
                this._renderDrawer();
                return;
            }
            const clearBtn = e.target.closest('[data-clear-wardrobe]');
            if (clearBtn) {
                this.state.clearManualWardrobe(clearBtn.dataset.clearWardrobe);
                this.render();
                this._renderDrawer();
                return;
            }
            const bgBtn = e.target.closest('[data-pick-bg]');
            if (bgBtn) {
                const targetPath = bgBtn.dataset.pickBg;
                const list = this.matcher.listBackgrounds(this.state.era);
                const hit = list.find((b) => b.path === targetPath);
                if (hit) {
                    this.state.setManualBackground(hit);
                    this.render();
                    this._renderDrawer();
                }
                return;
            }
            const loadPackBtn = e.target.closest('[data-action="load-external-pack"]');
            if (loadPackBtn) {
                const input = this.els.drawerBody.querySelector('[data-pack-url-input]');
                const url = String(input?.value || '').trim();
                if (url && typeof this.hooks.onLoadPackUrl === 'function') {
                    this._packStatusMsg = '正在加载外部图包…';
                    this._renderDrawer();
                    Promise.resolve(this.hooks.onLoadPackUrl(url)).then((res) => {
                        this._packStatusMsg = res?.ok ? `已切换图包：${res.name || url}` : `加载失败：${res?.error || '请检查 JSON 地址'}`;
                        this.render();
                        this._renderDrawer();
                    });
                }
                return;
            }
            const resetPackBtn = e.target.closest('[data-action="reset-builtin-pack"]');
            if (resetPackBtn && typeof this.hooks.onResetBuiltinPack === 'function') {
                Promise.resolve(this.hooks.onResetBuiltinPack()).then(() => {
                    this._packStatusMsg = '已切回内置斗罗纪元图包';
                    this.render();
                    this._renderDrawer();
                });
                return;
            }
            const reloadStageBtn = e.target.closest('[data-action="reload-stage"]');
            if (reloadStageBtn) {
                this.hooks.onReloadStage?.();
                return;
            }
            const reloadPageBtn = e.target.closest('[data-action="reload-page"]');
            if (reloadPageBtn) {
                globalThis.location?.reload?.();
            }
        });

        this._on(this.els.drawer, 'change', (e) => {
            const ctrl = e.target.closest('[data-gal-setting]');
            if (!ctrl) return;
            const key = ctrl.dataset.galSetting;
            const val = ctrl.type === 'checkbox' ? ctrl.checked : ctrl.value;
            const patch = { [key]: val };
            this.state.updateSettings(patch);
            this.hooks.onSettingsChange?.(patch);
            this.render();
            this._renderDrawer();
        });

        this._on(this.els.replyInput, 'keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this._submitReply();
            }
        });
    }

    _submitReply() {
        const text = String(this.els.replyInput?.value || '').trim();
        if (!text || typeof this.hooks.onSendInput !== 'function') return;
        this.els.replyInput.value = '';
        this.hooks.onSendInput(text);
    }

    _toggleFullscreen() {
        if (!document.fullscreenElement) {
            this.root.requestFullscreen?.().catch(() => {});
        } else {
            document.exitFullscreen?.().catch(() => {});
        }
    }

    render() {
        const snap = this.state.getSnapshot();
        this.root.setAttribute('data-theme', snap.theme || 'dark');

        // Toolbar active indicators
        this.els.protagBtn.classList.toggle('is-active', Boolean(snap.showProtagonistSprite));
        this.els.protagBtn.title = snap.showProtagonistSprite
            ? '主角立绘：已开启（点击关闭）'
            : '主角立绘：已关闭（默认，点击开启）';
        this.els.themeBtn.innerHTML = snap.theme === 'light' ? ICONS.themeDark : ICONS.themeLight;
        this.els.drawerBtn.classList.toggle('is-active', this.drawerOpen && this.drawerTab !== 'settings');
        if (this.els.settingsBtn) {
            this.els.settingsBtn.classList.toggle('is-active', this.drawerOpen && this.drawerTab === 'settings');
        }

        // Background cross-fade
        const bgMatch = snap.background?.match;
        const scopeBadge = (snap.era && snap.era !== 'auto') ? snap.era : (this.matcher.packMeta?.name?.replace(/（.*）$/, '') || 'Gal');
        if (bgMatch?.matched && bgMatch.entry) {
            const label = `${scopeBadge} · ${snap.background.location || bgMatch.entry.location}${snap.background.time ? ` (${snap.background.time})` : ''}`;
            this.els.sceneLabel.textContent = label;
            if (this._lastBgPath !== bgMatch.entry.path) {
                this._lastBgPath = bgMatch.entry.path;
                this.els.bgBack.src = this.els.bgFront.src || '';
                this.els.bgFront.classList.remove('is-loaded');
                loadImgWithFallback(this.els.bgFront, bgMatch.urls, (ok) => {
                    if (ok) this.els.bgFront.classList.add('is-loaded');
                });
            }
        } else {
            this.els.sceneLabel.textContent = `${scopeBadge} · 等待场景指令`;
        }

        // Camera effects
        this.root.classList.remove('dge-fx-shake', 'dge-fx-flash');
        if (snap.lastEffect === '震动') {
            void this.root.offsetWidth;
            this.root.classList.add('dge-fx-shake');
        } else if (snap.lastEffect === '闪白') {
            void this.root.offsetWidth;
            this.root.classList.add('dge-fx-flash');
        }

        // Sprites (3 slots)
        const activeList = ['left', 'center', 'right'].filter((k) => Boolean(snap.slots[k]));
        const hasMultiple = activeList.length > 1;

        for (const slotKey of ['left', 'center', 'right']) {
            const slotEl = this.els.slots[slotKey];
            const imgEl = slotEl.querySelector('.dge-sprite-img');
            const actor = snap.slots[slotKey];

            if (!actor || !actor.match?.matched) {
                slotEl.classList.remove('is-visible', 'is-speaking', 'is-dimmed', 'is-mirrored');
                slotEl.removeAttribute('data-framing');
                slotEl.removeAttribute('data-char');
                continue;
            }

            const isSpeaking = !hasMultiple || !snap.activeSpeaker || snap.activeSpeaker === actor.character;
            slotEl.classList.add('is-visible');
            slotEl.classList.toggle('is-speaking', isSpeaking);
            slotEl.classList.toggle('is-dimmed', hasMultiple && !isSpeaking);
            slotEl.classList.toggle('is-mirrored', Boolean(actor.match.autoMirror));
            slotEl.setAttribute('data-framing', actor.match.entry?.framing || '半身');
            slotEl.setAttribute('data-char', actor.character);
            imgEl.alt = actor.character;
            loadImgWithFallback(imgEl, actor.match.urls);
        }

        // Dialogue box
        const page = snap.currentPage || { speaker: '', text: '' };
        if (page.speaker) {
            this.els.speaker.textContent = page.speaker;
            this.els.speaker.style.display = 'inline-flex';
        } else {
            this.els.speaker.textContent = '';
            this.els.speaker.style.display = 'none';
        }

        this.els.body.textContent = page.text || '等待剧情输出…（支持 [背景:...] [登场:...] [换装:...] 指令）';
        const total = Math.max(1, snap.pageCount || 1);
        const cur = Math.min(total, (snap.pageIndex || 0) + 1);
        this.els.pageCounter.textContent = `${cur} / ${total}`;

        if (this.drawerOpen) {
            this._renderDrawer();
        }
    }

    _renderDrawer() {
        this.els.drawer.classList.toggle('is-open', this.drawerOpen);
        this.els.drawer.setAttribute('aria-hidden', String(!this.drawerOpen));
        this.els.drawerBtn.classList.toggle('is-active', this.drawerOpen && this.drawerTab !== 'settings');
        if (this.els.settingsBtn) {
            this.els.settingsBtn.classList.toggle('is-active', this.drawerOpen && this.drawerTab === 'settings');
        }

        const tabs = this.els.drawer.querySelectorAll('.dge-tab');
        tabs.forEach((t) => t.classList.toggle('is-active', t.dataset.tab === this.drawerTab));

        if (!this.drawerOpen) return;

        const snap = this.state.getSnapshot();
        if (this.drawerTab === 'settings') {
            this._renderSettingsTab(snap);
            return;
        }
        if (this.drawerTab === 'backgrounds') {
            const list = this.matcher.listBackgrounds(snap.era);
            const curPath = snap.background?.match?.entry?.path || '';
            const itemsHtml = list.map((bg) => `
                <button type="button" class="dge-bg-chip ${bg.path === curPath ? 'is-selected' : ''}" data-pick-bg="${escapeHtml(bg.path)}">
                    <span class="dge-bg-chip-name">${escapeHtml(bg.location || bg.id)}</span>
                    <span class="dge-bg-chip-meta">${escapeHtml(bg.era)} · ${escapeHtml(bg.timeBucket)}</span>
                </button>
            `).join('');
            const scopeDesc = snap.era === 'auto' ? '全部图包场景' : `${snap.era} + 通用`;
            this.els.drawerBody.innerHTML = `
                <div class="dge-drawer-note">当前范围：<strong>${escapeHtml(scopeDesc)}</strong>（共 ${list.length} 张可用背景）</div>
                <div class="dge-bg-grid">${itemsHtml}</div>
            `;
            return;
        }

        // Wardrobe tab
        const onStage = ['left', 'center', 'right'].map((s) => snap.slots[s]).filter(Boolean);
        const protagStatus = snap.showProtagonistSprite ? '已开启' : '已关闭（默认）';

        if (!onStage.length) {
            this.els.drawerBody.innerHTML = `
                <div class="dge-drawer-note">
                    主角立绘当前状态：<strong>${protagStatus}</strong>（点右上角人物图标随时切换）。<br/>
                    当前舞台暂无角色登场，收到 <code>[登场:角色名]</code> 指令后可在此一键换装与切换差分。
                </div>
            `;
            return;
        }

        const cardsHtml = onStage.map((actor) => {
            const record = this.matcher.listCharacterEntries(actor.character, snap.era);
            if (!record) return '';
            const w = snap.wardrobe[actor.character] || {};
            const currentFile = actor.match?.entry?.file || '';

            const outfitBtns = (record.availableOutfits || []).map((o) => `
                <button type="button" class="dge-pill ${w.outfit === o ? 'is-selected' : ''}" data-char="${escapeHtml(actor.character)}" data-pick-outfit="${escapeHtml(o)}">${escapeHtml(o)}</button>
            `).join('');

            const stageBtns = (record.availableStages || []).map((st) => `
                <button type="button" class="dge-pill ${w.stage === st ? 'is-selected' : ''}" data-char="${escapeHtml(actor.character)}" data-pick-stage="${escapeHtml(st)}">${escapeHtml(st)}</button>
            `).join('');

            const entryBtns = (record.entries || []).slice(0, 18).map((ent) => `
                <button type="button" class="dge-sprite-chip ${ent.file === currentFile ? 'is-selected' : ''}" data-char="${escapeHtml(actor.character)}" data-pick-file="${escapeHtml(ent.file)}" title="${escapeHtml(ent.period + ' · ' + ent.desc)}">
                    <span>${escapeHtml(ent.period || ent.ageStage)}</span>
                    <small>${escapeHtml(ent.moods.slice(0, 2).join('/'))}</small>
                </button>
            `).join('');

            return `
                <div class="dge-wardrobe-card">
                    <div class="dge-wardrobe-head">
                        <div>
                            <strong>${escapeHtml(actor.character)}</strong>
                            <span class="dge-wardrobe-sub">${escapeHtml(actor.match.entry?.period || '')} · ${record.entries.length}张</span>
                        </div>
                        ${w.lockedByUser ? `<button type="button" class="dge-link-btn" data-clear-wardrobe="${escapeHtml(actor.character)}">恢复自动</button>` : ''}
                    </div>
                    <div class="dge-wardrobe-row"><span>服装</span><div class="dge-pill-row">${outfitBtns}</div></div>
                    <div class="dge-wardrobe-row"><span>阶段</span><div class="dge-pill-row">${stageBtns}</div></div>
                    <div class="dge-wardrobe-row"><span>直选</span><div class="dge-sprite-list">${entryBtns}</div></div>
                </div>
            `;
        }).join('');

        this.els.drawerBody.innerHTML = `
            <div class="dge-drawer-note">
                主角立绘：<strong>${protagStatus}</strong> · 跨时代/全图包立绘均可识别；手动换装后自动锁定，点「恢复自动」交还指令控制。
            </div>
            ${cardsHtml}
        `;
    }

    _renderSettingsTab(snap) {
        const st = this.state.settings || {};
        const scopes = this.matcher.getScopes();
        const scopeLabelMap = {
            D1: 'D1 · 斗罗大陆',
            D2: 'D2 · 绝世唐门',
            D3: 'D3 · 龙王传说',
            D4: 'D4 · 终极斗罗',
            ai: 'AI 扩展池',
        };
        const scopeOpts = [
            `<option value="auto" ${snap.era === 'auto' ? 'selected' : ''}>自动（全时代 / 全分组互通）</option>`,
            ...scopes.map((sc) => `<option value="${escapeHtml(sc)}" ${snap.era === sc ? 'selected' : ''}>${escapeHtml(scopeLabelMap[sc] || sc)}</option>`),
        ].join('');

        const stats = this.matcher.catalog?.stats || {};
        const packSummary = `${this.matcher.packMeta?.name || '内置图包'}${stats.totalSprites ? ` · ${stats.totalSprites}立绘 / ${stats.totalBackgrounds || 0}背景` : ''}`;
        const presetAlreadyHasProtocol = Boolean(this.hooks.isProtocolProvidedByPreset?.());

        this.els.drawerBody.innerHTML = `
            <div class="dge-settings-group">
                <div class="dge-settings-title">画面与显示</div>
                <label class="dge-setting-item">
                    <div>
                        <strong>显示主角立绘</strong>
                        <small>默认关闭，开启后实时显示主角槽位</small>
                    </div>
                    <input type="checkbox" data-gal-setting="showProtagonistSprite" ${st.showProtagonistSprite ? 'checked' : ''} />
                </label>
                <label class="dge-setting-item">
                    <div>
                        <strong>毛玻璃主题</strong>
                        <small>适配明暗背景，保持清透质感</small>
                    </div>
                    <select class="dge-select" data-gal-setting="theme">
                        <option value="dark" ${st.theme !== 'light' ? 'selected' : ''}>暗色清透</option>
                        <option value="light" ${st.theme === 'light' ? 'selected' : ''}>亮色清透</option>
                    </select>
                </label>
                <label class="dge-setting-item">
                    <div>
                        <strong>立绘画风偏好</strong>
                        <small>同角色含多画风时优先选取</small>
                    </div>
                    <select class="dge-select" data-gal-setting="artStyle">
                        <option value="auto" ${!st.artStyle || st.artStyle === 'auto' ? 'selected' : ''}>自动</option>
                        <option value="standard" ${st.artStyle === 'standard' ? 'selected' : ''}>原版优先</option>
                        <option value="comic" ${st.artStyle === 'comic' ? 'selected' : ''}>漫画风优先</option>
                    </select>
                </label>
            </div>

            <div class="dge-settings-group">
                <div class="dge-settings-title">多图包与跨分组识别</div>
                <div class="dge-pack-badge">${escapeHtml(packSummary)}</div>
                <label class="dge-setting-item">
                    <div>
                        <strong>同角色优先分组</strong>
                        <small>仅作同名参考，绝不屏蔽跨时代人物</small>
                    </div>
                    <select class="dge-select" data-gal-setting="era">${scopeOpts}</select>
                </label>
                <div class="dge-pack-loader">
                    <input type="text" class="dge-pack-input" data-pack-url-input placeholder="外部通用图包 JSON URL（扩展非斗罗题材）" value="${escapeHtml(st.externalPackUrl || '')}" />
                    <div class="dge-pack-actions">
                        <button type="button" class="dge-btn-sm" data-action="load-external-pack">加载图包</button>
                        ${st.externalPackUrl ? `<button type="button" class="dge-btn-sm dge-btn-ghost" data-action="reset-builtin-pack">恢复内置</button>` : ''}
                    </div>
                    ${this._packStatusMsg ? `<div class="dge-pack-status">${escapeHtml(this._packStatusMsg)}</div>` : ''}
                </div>
            </div>

            <div class="dge-settings-group">
                <div class="dge-settings-title">协议与聊天区</div>
                <label class="dge-setting-item">
                    <div>
                        <strong>自动注入导演协议</strong>
                        <small>${presetAlreadyHasProtocol ? '检测到当前预设已内置协议，已自动防重复' : '非 v3.0 预设或任意卡时自动生效'}</small>
                    </div>
                    <input type="checkbox" data-gal-setting="autoInjectPrompt" ${st.autoInjectPrompt !== false ? 'checked' : ''} />
                </label>
                <label class="dge-setting-item">
                    <div>
                        <strong>聊天区隐藏指令标签</strong>
                        <small>在原聊天楼层中隐藏 [背景]/[登场] 标签</small>
                    </div>
                    <input type="checkbox" data-gal-setting="hideDirectorTagsInChat" ${st.hideDirectorTagsInChat !== false ? 'checked' : ''} />
                </label>
            </div>

            <div class="dge-settings-footer">
                <button type="button" class="dge-btn-sm" data-action="reload-stage">重载舞台状态</button>
                <button type="button" class="dge-btn-sm dge-btn-ghost" data-action="reload-page">刷新当前页面</button>
            </div>
        `;
    }

    destroy() {
        for (const fn of this._boundCleanup) {
            try { fn(); } catch {}
        }
        this._boundCleanup = [];
        if (this.root?.parentNode) {
            this.root.parentNode.removeChild(this.root);
        }
        this.root = null;
    }
}
