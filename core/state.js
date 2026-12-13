/**
 * Douluo Gal Engine — Deterministic Stage State Machine & Wardrobe Memory
 *
 * Key guarantees:
 * 1) Protagonist sprite is OFF by default (`showProtagonistSprite: false`) and can be
 *    toggled ON/OFF live at any moment without AI regeneration.
 * 2) Character outfits (`[换装]`) and manual wardrobe overrides persist deterministically
 *    across turns until changed or cleared.
 * 3) Max 3 stage slots (`left`, `center`, `right`); auto-placement keeps 1 char centered,
 *    2 chars balanced (`left` + `right`), 3 chars (`left` + `center` + `right`).
 * 4) Full replay from chat transcript restores exact background, cast, and outfits.
 */

import { parseDirectorMessage, splitNarrativePages } from './protocol.js';

// Turn metadata is a fallback for missing director backgrounds. Use the same
// grouping for live messages and replay so a previous room cannot pin the next.
function parseShots(raw, shotsOnly = false) {
    const result = parseDirectorMessage(raw, { scenes: true, shotsOnly });
    result.shots = result.beats.map(b=>b.commands).filter(group=>group.length);
    return result;
}

const changedLocation = (before, after) => {
    const normalize = x => String(x || '').replace(/[·\s\-_—/]/g,'');
    const a = normalize(before), b = normalize(after);
    return a && b && a!==b && !a.endsWith(b) && !b.endsWith(a);
};

const DEFAULT_SETTINGS = {
    enabled: true,
    era: 'auto', // 'auto' (cross-era / cross-scope) or any pack-defined scope like 'D1'..'D4'
    theme: 'dark', // 'dark' | 'light'
    showProtagonistSprite: false, // Explicitly OFF by default per user spec
    protagonistNames: [], // Auto-populated with {{user}} name + optional manual aliases
    artStyle: 'auto', // 'auto' | 'standard' | 'comic'
    allowNpcFallback: false, // Zero blind guessing by default
    hideDirectorTagsInChat: true,
    autoInjectPrompt: true,
    customBaseUrl: '',
    typewriterSpeed: 0, // 0 = instant crisp render (zero lag), >0 = ms per char
};

export class GalStageState {
    constructor(matcher, initialSettings = {}) {
        this.matcher = matcher;
        this._historyTags = new WeakMap();
        this.settings = { ...DEFAULT_SETTINGS, ...initialSettings };
        this.reset();
    }

    reset() {
        this.era = this.settings.era || 'auto';
        this.background = null; // { location, time, filter, match }
        this.slots = { left: null, center: null, right: null };
        this.hiddenProtagonist = null; // Stored when protagonist is on scene while toggle is OFF
        this.wardrobe = new Map(); // canonicalName -> { outfit, stage, artStyle, exactFile, lockedByUser }
        this.activeSpeaker = '';
        this.departed = new Set();
        this.focusCharacter = '';
        this.lastEffect = '';
        this.effectSeq = 0;
        this.pages = [];
        this.pageIndex = 0;
        this.lastRawText = '';
        this.lastCleanText = '';
        this.lastCommands = [];
        this.preTurnState = null;
        this.diagnostics = [];
    }

    _captureStageCheckpoint() {
        const cloneActor = (a) => (a ? { ...a } : null);
        const clonedWardrobe = new Map();
        for (const [k, v] of this.wardrobe.entries()) {
            clonedWardrobe.set(k, v ? { ...v } : v);
        }
        return {
            era: this.era,
            background: this.background ? { ...this.background } : null,
            slots: {
                left: cloneActor(this.slots.left),
                center: cloneActor(this.slots.center),
                right: cloneActor(this.slots.right),
            },
            hiddenProtagonist: cloneActor(this.hiddenProtagonist),
            wardrobe: clonedWardrobe,
            activeSpeaker: this.activeSpeaker,
            departed: [...this.departed],
            focusCharacter: this.focusCharacter,
            hadActivity: Boolean(
                this.background
                || this.slots.left
                || this.slots.center
                || this.slots.right
                || this.hiddenProtagonist
                || this.lastCommands.length > 0
            ),
        };
    }

    /**
     * Build a deterministic per-beat stage timeline so every single beat (0..N-1) renders
     * the exact [背景]/[登场]/[换装]/[表情]/[退场]/[清场]/[镜效] active at THAT beat —
     * never leaking later-beat characters or backgrounds onto earlier beats!
     */
    buildBeatTimeline(beats = [], fallbackEra = '') {
        if (!Array.isArray(beats) || beats.length === 0) return [];

        const sim = new GalStageState(this.matcher, {
            ...this.settings,
            era: fallbackEra || this.era || this.settings.era || 'auto',
        });

        // Seed from pre-turn checkpoint (previous turns' carry-over background, cast & wardrobe)
        const base = this.preTurnState;
        if (base) {
            sim.era = base.era || sim.era;
            sim.background = base.background ? { ...base.background } : null;
            sim.slots = {
                left: base.slots?.left ? { ...base.slots.left } : null,
                center: base.slots?.center ? { ...base.slots.center } : null,
                right: base.slots?.right ? { ...base.slots.right } : null,
            };
            sim.hiddenProtagonist = base.hiddenProtagonist ? { ...base.hiddenProtagonist } : null;
            sim.activeSpeaker = base.activeSpeaker || '';
            sim.departed = new Set(base.departed || []);
            sim.focusCharacter = base.focusCharacter || '';
            if (base.wardrobe instanceof Map) {
                for (const [k, v] of base.wardrobe.entries()) {
                    sim.wardrobe.set(k, v ? { ...v } : v);
                }
            }
        }
        // Always apply user's live manual wardrobe locks & manual background override on top
        for (const [k, v] of this.wardrobe.entries()) {
            if (v?.lockedByUser) {
                sim.wardrobe.set(k, { ...v });
                sim._refreshCharacterOnStage(k);
            }
        }
        if (this.background?.lockedByUser) {
            sim.background = { ...this.background };
        }
        // Re-sync protagonist visibility in case toggle changed since pre-turn
        sim._syncProtagonistVisibility();

        let hasActivity = Boolean(base?.hadActivity);
        let hasCharActivity = Boolean(
            sim.slots.left || sim.slots.center || sim.slots.right || sim.hiddenProtagonist
            || beats.some(b => b?.directorCommands?.some(c => ['show', 'hide', 'clear'].includes(c.type)))
        );
        const timeline = new Array(beats.length);

        for (let i = 0; i < beats.length; i++) {
            const beat = beats[i];
            const cmds = Array.isArray(beat?.directorCommands) ? beat.directorCommands : [];
            const scene = beat?.scene;
            const freshScene = scene && (!i || beat.sceneBreak ||
                scene.location !== beats[i-1]?.scene?.location || scene.time !== beats[i-1]?.scene?.time);
            const autoBg = freshScene && scene.location && !cmds.some(c=>c.type==='bg')
                ? { type:'bg', location:scene.location, time:scene.time || scene.weather, era:scene.era } : null;
            let beatFx = '';
            for (const cmd of cmds) {
                if (cmd.type === 'fx') beatFx = cmd.effect || '震动';
                if (['show','hide','clear','outfit','expr','focus'].includes(cmd.type)) hasCharActivity = true;
            }
            if (cmds.length) hasActivity = true;
            sim._applyShot(autoBg ? [autoBg, ...cmds] : cmds);
            // A missing entrance can be recovered only from a live speaking part.
            // Never promote a name mentioned in prose, a thought or a remote voice.
            if (hasCharActivity && beat.kind==='talk' && beat.speaker &&
                !cmds.some(c=>c.type==='hide' || c.type==='clear') &&
                !/(?:电话|通讯器|魂导通讯|传音|回忆中|画外音|录音|远程|广播)/.test(beat.speaker+' '+beat.text)) {
                const name = sim._canonicalName(beat.speaker);
                if (!sim._isCharacterTracked(name) && !sim.departed.has(name) &&
                    (beat.isUser || sim.matcher.resolveCharacterPool(name,sim.era))) {
                    sim._handleShow({character:beat.speaker, isProtagonist:beat.isUser});
                }
            }
            timeline[i] = {
                era: sim.era,
                background: sim.background ? { ...sim.background } : null,
                slots: {
                    left: sim.slots.left ? { ...sim.slots.left } : null,
                    center: sim.slots.center ? { ...sim.slots.center } : null,
                    right: sim.slots.right ? { ...sim.slots.right } : null,
                },
                hiddenProtagonist: sim.hiddenProtagonist ? { ...sim.hiddenProtagonist } : null,
                focusCharacter: sim.focusCharacter,
                activeSpeaker: sim.activeSpeaker,
                hasDirectorActivity: hasActivity,
                hasCharacterDirectorActivity: hasCharActivity,
                fx: beatFx || beat?.fx || '',
            };
        }

        return timeline;
    }

    updateSettings(patch = {}) {
        const prevShowProtag = this.settings.showProtagonistSprite;
        this.settings = { ...this.settings, ...patch };
        if (patch.era !== undefined) {
            const cleanedScope = String(patch.era || 'auto').trim();
            this.era = cleanedScope || 'auto';
        }
        if (patch.customBaseUrl !== undefined) {
            this.matcher.setBaseUrl(patch.customBaseUrl);
        }
        if (patch.showProtagonistSprite !== undefined && patch.showProtagonistSprite !== prevShowProtag) {
            this._syncProtagonistVisibility();
        }
    }

    setProtagonistNames(names = []) {
        const clean = [...new Set(names.map((n) => String(n || '').trim()).filter(Boolean))];
        this.settings.protagonistNames = clean;
    }

    isProtagonist(characterName, cmdFlag = false) {
        if (cmdFlag) return true;
        const name = String(characterName || '').trim();
        if (!name) return false;
        if (name === '主角' || name === '{{user}}' || name === '我') return true;
        return this.settings.protagonistNames.some((p) => p === name);
    }

    /**
     * Manual user override from the Wardrobe drawer: locks a character's outfit/stage/file.
     */
    setManualWardrobe(characterName, override = {}) {
        const pool = this.matcher.resolveCharacterPool(characterName, this.era);
        const key = pool ? pool.record.name : String(characterName || '').trim();
        if (!key) return;

        const prev = this.wardrobe.get(key) || {};
        const next = {
            ...prev,
            outfit: override.outfit !== undefined ? override.outfit : prev.outfit,
            stage: override.stage !== undefined ? override.stage : prev.stage,
            artStyle: override.artStyle !== undefined ? override.artStyle : prev.artStyle,
            exactFile: override.exactFile !== undefined ? override.exactFile : '',
            lockedByUser: override.lockedByUser !== undefined ? override.lockedByUser : true,
        };
        this.wardrobe.set(key, next);
        this._refreshCharacterOnStage(key);
    }

    clearManualWardrobe(characterName) {
        const pool = this.matcher.resolveCharacterPool(characterName, this.era);
        const key = pool ? pool.record.name : String(characterName || '').trim();
        if (!key) return;
        this.wardrobe.delete(key);
        this._refreshCharacterOnStage(key);
    }

    setManualBackground(bgEntry) {
        if (!bgEntry) return;
        const match = this.matcher.matchBackground({ exactPath: bgEntry.path, era: bgEntry.era });
        if (match.matched) {
            this.background = {
                location: bgEntry.location,
                time: bgEntry.timeBucket,
                filter: '',
                match,
                lockedByUser: true,
            };
        }
    }

    /**
     * Replay an ordered list of chat messages (assistant + optional system/user)
     * so reload / chat switch restores exact scene, outfits, and cast.
     */
    replayTranscript(messages = []) {
        const preservedUserWardrobe = new Map();
        for (const [k, v] of this.wardrobe.entries()) {
            if (v?.lockedByUser) preservedUserWardrobe.set(k, v);
        }

        this.reset();
        for (const [k, v] of preservedUserWardrobe.entries()) {
            this.wardrobe.set(k, v);
        }

        const list = Array.isArray(messages) ? messages : [];
        let lastAssistantIdx = -1;
        for (let i = list.length - 1; i >= 0; i--) {
            if (list[i] && !list[i].isUser) {
                lastAssistantIdx = i;
                break;
            }
        }

        for (let i = 0; i < list.length; i++) {
            const msg = list[i];
            if (!msg || msg.isUser) continue;
            if (i === lastAssistantIdx) {
                this.preTurnState = this._captureStageCheckpoint();
                return this.applyMessage(msg.text || '', { isLatest: true, speakerHint: msg.name || '' });
            }

            // Historical turns contribute director commands only. Keep the raw
            // string by reference, never attach parsed data to a saved message.
            const source = msg.source && typeof msg.source === 'object' ? msg.source : msg;
            const raw = String(msg.text || '');
            let entry = this._historyTags.get(source);
            if (!entry || entry.raw !== raw) {
                const shots = /[\[【]|<douluo_scene\b/i.test(raw) ? parseShots(raw, true).shots : [];
                entry = { raw, shots, commands:shots.flat() };
                if (source && typeof source === 'object') this._historyTags.set(source, entry);
            }
            this.lastCommands = entry.commands;
            this.lastEffect = '';
            for (const shot of entry.shots) this._applyShot(shot);
        }

        return this.getSnapshot();
    }

    /**
     * Apply one assistant message (supports both finalized and streaming updates).
     */
    applyMessage(rawText, options = {}) {
        const parsed = parseShots(rawText);
        this.lastRawText = String(rawText || '');
        this.lastCleanText = parsed.cleanText;
        this.lastCommands = parsed.commands;
        this.lastEffect = '';

        for (const shot of parsed.shots) this._applyShot(shot);

        if (options.isLatest !== false) {
            this.pages = splitNarrativePages(parsed.cleanText);
            this.pageIndex = Math.max(0, this.pages.length - 1);
            const currentPage = this.pages[this.pageIndex];
            if (currentPage?.speaker) {
                this.activeSpeaker = this._canonicalName(currentPage.speaker);
            } else if (this.focusCharacter) {
                this.activeSpeaker = this.focusCharacter;
            }
        }

        return this.getSnapshot();
    }

    nextPage() {
        if (this.pageIndex < this.pages.length - 1) {
            this.pageIndex++;
            this._syncSpeakerFromCurrentPage();
            return true;
        }
        return false;
    }

    prevPage() {
        if (this.pageIndex > 0) {
            this.pageIndex--;
            this._syncSpeakerFromCurrentPage();
            return true;
        }
        return false;
    }

    goToPage(idx) {
        if (!this.pages.length) return;
        this.pageIndex = Math.max(0, Math.min(this.pages.length - 1, idx));
        this._syncSpeakerFromCurrentPage();
    }

    _syncSpeakerFromCurrentPage() {
        const cur = this.pages[this.pageIndex];
        if (cur?.speaker) {
            this.activeSpeaker = this._canonicalName(cur.speaker);
        }
    }

    _canonicalName(rawName) {
        const pool = this.matcher.resolveCharacterPool(rawName, this.era);
        return pool ? pool.record.name : String(rawName || '').trim();
    }

    _applyShot(commands) {
        if (!commands.length) return;
        const bg = commands.findLast(c => c.type === 'bg' && !c.fromScene)
            || commands.findLast(c => c.type === 'bg');
        const move = changedLocation(this.background?.location, bg?.location);
        if (move) {
            // Keep only participants explicitly continued into the new place.
            const carry = new Set(commands.filter(c=>['expr','outfit','focus','show'].includes(c.type))
                .map(c=>this._canonicalName(c.character)));
            for (const slot of ['left','center','right']) {
                if (!carry.has(this.slots[slot]?.character)) this.slots[slot] = null;
            }
            if (!carry.has(this.hiddenProtagonist?.character)) this.hiddenProtagonist = null;
            this.focusCharacter = this.activeSpeaker = '';
            this.departed.clear();
        }
        for (const cmd of commands) {
            if (cmd.type === 'bg' && cmd !== bg) continue;
            this._executeCommand(cmd);
        }
    }

    _executeCommand(cmd) {
        switch (cmd.type) {
            case 'era':
                if (/^D[1-4]$/.test(cmd.era)) this.era = cmd.era;
                break;

            case 'bg': {
                const targetEra = cmd.era || this.era;
                let match = this.matcher.matchBackground({
                    location: cmd.location,
                    time: cmd.time,
                    era: targetEra,
                });
                if (!match.matched && targetEra !== 'auto') {
                    match = this.matcher.matchBackground({
                        location: cmd.location,
                        time: cmd.time,
                        era: 'auto',
                    });
                }
                if (this.background?.lockedByUser) break;
                if (match.matched) {
                    this.background = {
                        location: cmd.location || match.entry.location,
                        time: cmd.time || match.entry.timeBucket,
                        filter: cmd.filter || '',
                        match,
                    };
                } else {
                    if (cmd.location) this.background = { location:cmd.location, time:cmd.time || '', match:null };
                    this.diagnostics.push(match.reason);
                }
                break;
            }

            case 'clear':
                for (const actor of [...Object.values(this.slots),this.hiddenProtagonist]) {
                    if (actor) this.departed.add(actor.character);
                }
                this.activeSpeaker = '';
                this.slots = { left: null, center: null, right: null };
                this.hiddenProtagonist = null;
                this.focusCharacter = '';
                break;

            case 'hide': {
                for (const name of cmd.character.split('、')) {
                    const canon = this._canonicalName(name);
                    const isTarget = a => a && (a.character === canon || (a.isProtagonist && this.isProtagonist(name)));
                    this.departed.add(canon);
                    for (const s of ['left','center','right']) {
                        if (isTarget(this.slots[s])) this.slots[s] = null;
                    }
                    if (isTarget(this.hiddenProtagonist)) this.hiddenProtagonist = null;
                    if (this.focusCharacter === canon) this.focusCharacter = '';
                    if (this.activeSpeaker === canon) this.activeSpeaker = '';
                }
                break;
            }

            case 'outfit': {
                const canon = this._canonicalName(cmd.character);
                const prev = this.wardrobe.get(canon) || {};
                // Respect user manual lock unless user clears it
                if (!prev.lockedByUser) {
                    this.wardrobe.set(canon, {
                        ...prev,
                        outfit: cmd.outfit || prev.outfit || '',
                        stage: cmd.stage || prev.stage || '',
                        artStyle: cmd.artStyle || prev.artStyle || '',
                        exactFile: '',
                        lockedByUser: false,
                    });
                }
                const onStage = this._isCharacterTracked(canon);
                if (onStage) {
                    this._refreshCharacterOnStage(canon, cmd.mood);
                }
                break;
            }

            case 'expr': {
                const canon = this._canonicalName(cmd.character);
                const onStage = this._isCharacterTracked(canon);
                if (onStage) {
                    this._refreshCharacterOnStage(canon, cmd.mood);
                    this.activeSpeaker = canon;
                }
                break;
            }

            case 'focus':
                this.focusCharacter = this._canonicalName(cmd.character);
                this.activeSpeaker = this.focusCharacter;
                break;

            case 'fx':
                this.lastEffect = cmd.effect || '震动';
                this.effectSeq = (this.effectSeq || 0) + 1;
                break;

            case 'show':
                this._handleShow(cmd);
                break;
        }
    }

    _handleShow(cmd) {
        const canon = this._canonicalName(cmd.character);
        const isProtag = this.isProtagonist(cmd.character, cmd.isProtagonist) || this.isProtagonist(canon, cmd.isProtagonist);

        // Update persisted wardrobe if command specifies outfit/stage (unless locked by user)
        const existingWardrobe = this.wardrobe.get(canon) || {};
        if (!existingWardrobe.lockedByUser && (cmd.outfit || cmd.stage || cmd.artStyle)) {
            this.wardrobe.set(canon, {
                ...existingWardrobe,
                outfit: cmd.outfit || existingWardrobe.outfit || '',
                stage: cmd.stage || existingWardrobe.stage || '',
                artStyle: cmd.artStyle || existingWardrobe.artStyle || '',
                exactFile: '',
                lockedByUser: false,
            });
        }

        const w = this.wardrobe.get(canon) || {};
        // A hidden protagonist or failed lookup must not move visible actors.
        if (!isProtag && !this.settings.allowNpcFallback && !this.matcher.resolveCharacterPool(canon,this.era)) return;
        const desiredSlot = isProtag && !this.settings.showProtagonistSprite
            ? cmd.slot || 'left' : this._chooseSlot(canon, cmd.slot, isProtag);

        const match = this.matcher.matchSprite({
            character: canon,
            era: this.era,
            outfit: w.outfit || cmd.outfit || '',
            stage: w.stage || cmd.stage || '',
            mood: cmd.mood || '',
            framing: cmd.framing || '',
            artStyle: w.artStyle || cmd.artStyle || this.settings.artStyle || 'auto',
            slot: desiredSlot,
            mirror: cmd.mirror,
            exactFile: w.exactFile || '',
            allowNpcFallback: this.settings.allowNpcFallback,
        });

        if (!match.matched && !isProtag) {
            this.diagnostics.push(match.reason);
            return;
        }

        const effName = match.matched ? match.character : (canon || cmd.character);
        const effMatch = match.matched ? match : {
            matched: false,
            character: effName,
            canonicalName: effName,
            urls: [],
            entry: {
                framing: cmd.framing || '半身',
                period: w.outfit || cmd.outfit || '',
                desc: '',
            },
        };

        const actor = {
            character: effName,
            slot: desiredSlot,
            mood: cmd.mood || '',
            outfit: w.outfit || cmd.outfit || '',
            stage: w.stage || cmd.stage || '',
            framing: cmd.framing || effMatch.entry?.framing || '半身',
            isProtagonist: isProtag,
            match: effMatch,
        };

        this.departed.delete(canon);
        this.departed.delete(effName);
        if (isProtag && !this.settings.showProtagonistSprite) {
            // Buffer protagonist cleanly so toggling ON renders immediately!
            this.hiddenProtagonist = actor;
            return;
        }

        // Remove duplicate if character moved slots
        for (const s of ['left', 'center', 'right']) {
            if (this.slots[s]?.character === actor.character && s !== desiredSlot) {
                this.slots[s] = null;
            }
        }
        this.slots[desiredSlot] = actor;
        this.activeSpeaker = actor.character;
    }

    _chooseSlot(canon, requestedSlot, isProtag) {
        if (requestedSlot && ['left', 'center', 'right'].includes(requestedSlot)) {
            return requestedSlot;
        }
        // Keep existing slot if already on stage
        for (const s of ['left', 'center', 'right']) {
            if (this.slots[s]?.character === canon) return s;
        }
        // If protagonist is manually turned ON and no slot specified, put on left edge
        if (isProtag && !this.slots.left) return 'left';

        const occupied = ['left', 'center', 'right'].filter((s) => Boolean(this.slots[s]));
        if (occupied.length === 0) return 'center';
        if (occupied.length === 1 && occupied[0] === 'center') {
            // Rebalance 2 characters symmetrically: move existing center -> left, place new -> right
            const moved = this.slots.center;
            this.slots.left = { ...moved, slot: 'left' };
            this.slots.center = null;
            this._recomputeSlotFacing('left');
            return 'right';
        }
        if (!this.slots.center) return 'center';
        if (!this.slots.right) return 'right';
        if (!this.slots.left) return 'left';
        return 'right';
    }

    _recomputeSlotFacing(slotKey) {
        const actor = this.slots[slotKey];
        if (!actor) return;
        const w = this.wardrobe.get(actor.character) || {};
        actor.match = this.matcher.matchSprite({
            character: actor.character,
            era: this.era,
            outfit: w.outfit || actor.outfit || '',
            stage: w.stage || actor.stage || '',
            mood: actor.mood || '',
            framing: actor.framing || '',
            artStyle: w.artStyle || this.settings.artStyle || 'auto',
            slot: slotKey,
            exactFile: w.exactFile || '',
            allowNpcFallback: this.settings.allowNpcFallback,
        });
    }

    _isCharacterTracked(canon) {
        if (!canon) return false;
        if (this.hiddenProtagonist?.character === canon) return true;
        return ['left', 'center', 'right'].some((s) => this.slots[s]?.character === canon);
    }

    _refreshCharacterOnStage(canon, newMood) {
        const w = this.wardrobe.get(canon) || {};
        for (const s of ['left', 'center', 'right']) {
            const actor = this.slots[s];
            if (actor && actor.character === canon) {
                const mood = newMood || actor.mood || '';
                const match = this.matcher.matchSprite({
                    character: canon,
                    era: this.era,
                    outfit: w.outfit || actor.outfit || '',
                    stage: w.stage || actor.stage || '',
                    mood,
                    framing: actor.framing || '',
                    artStyle: w.artStyle || this.settings.artStyle || 'auto',
                    slot: s,
                    exactFile: w.exactFile || '',
                    allowNpcFallback: this.settings.allowNpcFallback,
                });
                if (match.matched) {
                    this.slots[s] = {
                        ...actor,
                        mood,
                        outfit: w.outfit || actor.outfit || '',
                        stage: w.stage || actor.stage || '',
                        match,
                    };
                }
            }
        }
        if (this.hiddenProtagonist && this.hiddenProtagonist.character === canon) {
            const mood = newMood || this.hiddenProtagonist.mood || '';
            const match = this.matcher.matchSprite({
                character: canon,
                era: this.era,
                outfit: w.outfit || this.hiddenProtagonist.outfit || '',
                stage: w.stage || this.hiddenProtagonist.stage || '',
                mood,
                slot: this.hiddenProtagonist.slot || 'left',
                exactFile: w.exactFile || '',
                allowNpcFallback: this.settings.allowNpcFallback,
            });
            if (match.matched) {
                this.hiddenProtagonist = { ...this.hiddenProtagonist, mood, match };
            }
        }
    }

    _syncProtagonistVisibility() {
        if (this.settings.showProtagonistSprite) {
            if (this.hiddenProtagonist) {
                const actor = this.hiddenProtagonist;
                this.hiddenProtagonist = null;
                const slot = this.slots[actor.slot] ? this._chooseSlot(actor.character, '', true) : actor.slot;
                this.slots[slot] = { ...actor, slot };
                this._recomputeSlotFacing(slot);
            }
        } else {
            for (const s of ['left', 'center', 'right']) {
                if (this.slots[s]?.isProtagonist) {
                    this.hiddenProtagonist = this.slots[s];
                    this.slots[s] = null;
                }
            }
        }
    }

    getSnapshot() {
        const currentPage = this.pages[this.pageIndex] || { speaker: this.activeSpeaker, text: this.lastCleanText };
        return {
            era: this.era,
            theme: this.settings.theme,
            showProtagonistSprite: this.settings.showProtagonistSprite,
            background: this.background,
            slots: { ...this.slots },
            hasHiddenProtagonist: Boolean(this.hiddenProtagonist),
            activeSpeaker: currentPage.speaker || this.activeSpeaker || '',
            focusCharacter: this.focusCharacter,
            lastEffect: this.lastEffect,
            effectSeq: this.effectSeq || 0,
            currentPage,
            pageIndex: this.pageIndex,
            pageCount: this.pages.length,
            wardrobe: Object.fromEntries(this.wardrobe.entries()),
            diagnostics: this.diagnostics.slice(-8),
        };
    }
}
