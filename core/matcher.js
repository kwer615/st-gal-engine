/**
 * Douluo Gal Engine — Deterministic Multi-Dimensional Asset Matcher (Framework-Agnostic)
 *
 * Strictly zero blind guessing:
 * - Resolves character names via Exact -> Alias -> Genderbend -> Era priority.
 * - Scores sprites inside the resolved character pool by:
 *   1) Outfit / Period exact or tag match
 *   2) Age Stage match
 *   3) Mood / Expression match
 *   4) Art Style preference
 *   5) Framing preference
 *   6) Slot-aware Facing direction (+ auto-mirror hint when facing outward)
 * - Resolves backgrounds strictly within current Era + common (unless cross-era explicitly requested).
 */

import { indexViews, viewFor } from './background-views.js';

const MOOD_SYNONYMS = {
    '平静': ['平静', '自然', '淡定', '常驻', '站姿', '温和'],
    '微笑': ['微笑', '笑', '浅笑', '轻笑', '温柔', '含笑', '淡笑', '礼貌'],
    '开心': ['开心', '高兴', '欢喜', '大笑', '明媚', '灿烂', '雀跃', '俏皮', '甜笑'],
    '害羞': ['害羞', '羞', '脸红', '耳红', '微红', '娇羞', '傲娇', '不好意思'],
    '生气': ['生气', '愤怒', '怒', '冷冽', '冷艳', '冷笑', '不悦', '气恼', '冷峻', '傲慢'],
    '委屈': ['委屈', '难过', '伤心', '悲伤', '落寞', '哭', '泪目', '流泪', '失落', '低落'],
    '惊讶': ['惊讶', '吃惊', '震惊', '错愕', '愣', '惊愕', '捂嘴', '微怔'],
    '认真': ['认真', '思考', '沉思', '专注', '冷静', '审视', '严肃', '端庄'],
    '战斗': ['战斗', '临战', '肃杀', '凌厉', '决绝', '蓄势', '拔剑', '执剑', '威压', '战损'],
    '得意': ['得意', '自信', '玩味', '坏笑', '挑眉', '叉腰', '邪魅', '挑衅'],
    '深情': ['深情', '柔情', '宠溺', '含情', '回眸', '倾心', '温柔相伴'],
};

const OUTFIT_SYNONYMS = {
    '常服': ['常服', '日常', '便装', '休闲', '居家'],
    '校服': ['校服', '学园', '学院', 'jk', '白丝', '外院', '内院', '零班'],
    '礼服': ['礼服', '盛装', '礼裙', '晚礼', '宴会', '舞会', '长裙', '公主'],
    '古风': ['古风', '汉服', '仙裙', '广袖', '长袍', '古装'],
    '军装': ['军装', '制服', '战甲', '铠甲', '联邦', '血神', '骑士'],
    '战斗': ['战斗', '斗铠', '武魂', '实战', '备战', '作战', '战损', '武裙'],
    '神装': ['神装', '海神', '神女', '女神', '圣装', '天使', '龙神'],
    '正装': ['正装', '教皇', '女皇', '宗主', '塔主', '皇室', '贵族', '圣女', '太子'],
    '暗黑': ['暗黑', '黑化', '邪火', '圣灵教', '暗夜', '深渊', '罗刹', '堕落'],
};

const TIME_SYNONYMS = {
    '清晨': ['清晨', '早晨', '晨', '拂晓', '破晓', '日出'],
    '日间': ['日间', '白天', '晴昼', '午后', '中午', '上午', '下午', '晴天'],
    '黄昏': ['黄昏', '傍晚', '夕阳', '落日', '残阳', '暮色', '薄暮'],
    '夜晚': ['夜晚', '夜', '晚上', '深夜', '夜幕', '星夜', '月夜', '子夜', '午夜'],
    '雨雪': ['雨', '雨夜', '雨景', '雪', '雪景', '暴雨', '风雪'],
    '特殊': ['微光', '幽暗', '阴', '暗红', '秘境', '地牢', '密室', '地宫', '炉火'],
};

function normalizeMood(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    for (const [canon, words] of Object.entries(MOOD_SYNONYMS)) {
        if (s === canon || words.some((w) => s.includes(w))) return canon;
    }
    return s;
}

function normalizeOutfit(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    const lower = s.toLowerCase();
    for (const [canon, words] of Object.entries(OUTFIT_SYNONYMS)) {
        if (s === canon || words.some((w) => lower.includes(w))) return canon;
    }
    return s;
}

// Match the room before the surrounding campus/city, including generic interiors.
const ROOM_TYPES = [
    [/医务室|病房|诊所|医院|医疗室/, /医务室|病房|医院|医疗室/],
    [/客房|卧房|卧室|套房/, /卧室|卧房|客房|套房/],
    [/宿舍|寝室/, /宿舍|寝室/],
    [/教室|课堂|讲堂/, /教室|课堂|讲堂/],
    [/食堂|餐厅/, /食堂|餐厅/],
    [/图书馆|藏书室/, /图书馆|藏书室/],
    [/街道|街头|主街|商业街/, /街道|街区|商业大道|街巷|主街|商业街/],
];

export function normalizeTime(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    const clock = s.match(/(?:^|[^\d])([01]?\d|2[0-3])[:：][0-5]\d(?!\d)/);
    if (clock) {
        const h = Number(clock[1]);
        return h < 5 || h >= 19 ? '夜晚' : h < 9 ? '清晨' : h < 17 ? '日间' : '黄昏';
    }
    if (/凌晨/.test(s)) return '夜晚';
    for (const [canon, words] of Object.entries(TIME_SYNONYMS)) {
        if (s === canon || words.some((w) => s.includes(w))) return canon;
    }
    return '';
}

function cleanCharName(raw) {
    return String(raw || '')
        .trim()
        .replace(/^[「“"【\[]+|[」”"】\]]+$/g, '')
        .replace(/\s+/g, '');
}

function extractAgeNumFromText(text) {
    const s = String(text || '');
    const mNum = s.match(/(\d{1,3})\s*岁/);
    if (mNum) return Number(mNum[1]);
    const mZh = s.match(/([一二三四五六七八九十两]{1,3})\s*岁/);
    if (mZh) {
        const map = { '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10 };
        const w = mZh[1];
        if (w.length === 1) return map[w] || 0;
        if (w.startsWith('十') && w.length === 2) return 10 + (map[w[1]] || 0);
        if (w.endsWith('十') && w.length === 2) return (map[w[0]] || 1) * 10;
        if (w.length === 3 && w[1] === '十') return (map[w[0]] || 1) * 10 + (map[w[2]] || 0);
    }
    return 0;
}

const FLASHBACK_PERIOD_RE = /早年|年轻时|昔年|少女期|少年期|童年|幼年|前尘|往昔/;
const PRESENT_ELDER_PERIOD_RE = /教皇|宗主|院长|阁主|长老|大祭司|大供奉|极限斗罗|冕下|供奉|塔主|副阁主|巅峰|成熟/;
const EVENT_ONLY_PERIOD_RE = /大典|婚服|新娘|庆典|中秋|七夕|春节|端午|花灯|泳装|比基尼|浴池|泡汤|温泉|睡衣|睡裙|晚礼|宴会|舞会/;
const GOD_PERIOD_RE = /成神|神装|神王|神位|海神|修罗神|天使神|罗刹神|龙神|情绪之神|蝶神|百级/;
const CHILD_PERIOD_RE = /幼年|童年|孩童|年幼|萝莉|正太/;
const TEEN_SCHOOL_RE = /少年|少女|学园|校服|学院|外院|内院|零班|史莱克|诺丁|天斗|武魂殿学院|七怪/;
const ADULT_GROWTH_RE = /青年|成年|蓝银皇|神装|海神|杀戮|婚后|成年期|成神|封号|极限斗罗|后期|长老|宗主|教皇|院长|阁主|塔主/;
const FEMALE_VARIANT_RE = /[（(]女[)）]|女体|娘化|女装|性转|精灵女神形态|娘化少女/;

const NICHE_SCENE_RULES = [
    { queryRe: /海神缘|相亲/, bgRe: /海神缘|相亲大会/, penalty: -95 },
    { queryRe: /浴池|澡堂|沐浴|洗澡|泡澡|温泉|汤池/, bgRe: /浴池|澡堂|沐浴|温泉|汤池/, penalty: -95 },
    { queryRe: /洗漱|盥洗|厕所|卫生间|洗手间/, bgRe: /洗漱|盥洗|厕所/, penalty: -95 },
    { queryRe: /水井|打水|晒衣|晾衣|杂役/, bgRe: /水井|晾衣|晒衣/, penalty: -75 },
    { queryRe: /地牢|禁闭|审讯|牢房|储藏库/, bgRe: /机密储藏库|地牢|禁闭/, penalty: -75 },
    { queryRe: /帅帐|军营|军帐|营房|战壕|哨所/, bgRe: /帅帐|军营|营房|战壕/, penalty: -65 },
    { queryRe: /食堂|饭堂|餐厅|用餐|吃饭|早餐|午餐|晚餐/, bgRe: /大食堂|食堂/, penalty: -55 },
];

const BG_SYNONYM_BOOSTS = [
    { q: /白虎公爵府.*外院|公爵府外院/, b: /白虎公爵府.*外院/, bonus: 95 },
    { q: /白虎公爵府/, b: /白虎公爵府/, bonus: 55 },
    { q: /海神阁/, b: /海神阁/, bonus: 115 },
    { q: /海神湖畔|海神湖(?!.*海神缘|.*相亲)/, b: /海神湖.*(?:垂柳|步道|碧波|栈道|远景)/, bonus: 95 },
    { q: /诺丁.*学院|诺丁初级/, b: /诺丁学院/, bonus: 80 },
    { q: /七舍/, b: /七舍/, bonus: 90 },
    { q: /生命之湖/, b: /生命之湖/, bonus: 95 },
    { q: /明德堂/, b: /明德堂/, bonus: 95 },
    { q: /东海学院/, b: /东海学院/, bonus: 75 },
    { q: /龙谷/, b: /龙谷/, bonus: 90 },
    { q: /宿舍/, b: /宿舍/, bonus: 95 },
    { q: /食堂|餐厅|饭堂/, b: /食堂|餐厅/, bonus: 65 },
];

export class AssetMatcher {
    constructor(catalog, options = {}) {
        this.customBaseUrl = String(options.customBaseUrl || '').trim();
        this.customAliases = {};
        if (options.customAliases && typeof options.customAliases === 'object') {
            this.setCustomAliases(options.customAliases);
        }
        this.genderbendProvider = typeof options.genderbendProvider === 'function' ? options.genderbendProvider : null;
        this.packMeta = {
            id: options.packId || 'douluo',
            name: options.packName || '斗罗纪元',
        };
        this.setCatalog(catalog, this.packMeta);
    }

    setGenderbendProvider(fn) {
        this.genderbendProvider = typeof fn === 'function' ? fn : null;
    }

    // Only shared within one synchronous render. Never pin a save between events.
    withSceneState(state, run) {
        const previous = this._scene;
        this._scene = { state, sprites: new Map() };
        try { return run(); }
        finally { this._scene = previous; }
    }

    getActiveGenderbendMap(explicitMap = null, cardState = null) {
        const batch = !explicitMap && !cardState && this._scene;
        if (batch && batch.gender) return batch.gender;
        const merged = {};
        const absorb = (obj) => {
            if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return;
            for (const [k, v] of Object.entries(obj)) {
                if (typeof v === 'boolean') merged[k] = v;
                else if (v) merged[k] = true;
            }
        };
        const wins = [];
        try { if (typeof globalThis !== 'undefined') wins.push(globalThis); } catch {}
        try { if (typeof window !== 'undefined' && !wins.includes(window)) wins.push(window); } catch {}
        try { if (typeof window !== 'undefined' && window.parent && !wins.includes(window.parent)) wins.push(window.parent); } catch {}

        // 1) localStorage fallback
        for (const w of wins) {
            try {
                const raw = w?.localStorage?.getItem?.('douluo_genderbend_v1');
                if (raw) { absorb(JSON.parse(raw)); break; }
            } catch {}
        }
        // 2) Live DouluoStateStore / DouluoRuntime state.genderbends
        for (const w of wins) {
            try {
                const st = this._scene && w === globalThis ? this._scene.state : w?.DouluoRuntime?.getState?.() || w?.DouluoStateStore?.loadChatState?.();
                if (st?.genderbends) absorb(st.genderbends);
                if (st?.genderbendMap) absorb(st.genderbendMap);
                if (st?.flags?.genderbendMap) absorb(st.flags.genderbendMap);
            } catch {}
        }
        // 3) Live DouluoEraSwitch.getGenderbend()
        for (const w of wins) {
            try {
                if (typeof w?.DouluoEraSwitch?.getGenderbend === 'function') {
                    absorb(w.DouluoEraSwitch.getGenderbend());
                }
            } catch {}
        }
        // 4) Injected provider (e.g. from sillytavern adapter)
        if (typeof this.genderbendProvider === 'function') {
            try { absorb(this.genderbendProvider()); } catch {}
        }
        // 5) Explicit cardState / explicitMap passed by caller
        if (cardState && typeof cardState === 'object') {
            absorb(cardState.genderbends);
            absorb(cardState.genderbendMap);
            absorb(cardState.flags?.genderbendMap);
        }
        if (explicitMap && typeof explicitMap === 'object') {
            absorb(explicitMap);
        }
        if (batch) batch.gender = merged;
        return merged;
    }

    resolveGenderbendKey(rawName, resolvedRecordName = '') {
        const keyMap = this.catalog?.genderbendKeyMap || {};
        const aliases = this.catalog?.aliases || {};
        const candidates = [];
        const push = (v) => {
            const c = cleanCharName(v);
            if (!c) return;
            if (!candidates.includes(c)) candidates.push(c);
            const noFem = c.replace(/[（(]女[)）]$/, '').trim();
            if (noFem && !candidates.includes(noFem)) candidates.push(noFem);
            const noParen = noFem.replace(/[（(][^）)]{1,14}[）)]$/, '').trim();
            if (noParen && !candidates.includes(noParen)) candidates.push(noParen);
        };
        push(rawName);
        push(resolvedRecordName);
        for (const c of [...candidates]) {
            if (aliases[c]) push(aliases[c]);
        }
        for (const c of candidates) {
            if (keyMap[c]) return keyMap[c];
        }
        return '';
    }

    isCharacterGenderbent(rawName, explicitMap = null, cardState = null, resolvedRecordName = '') {
        const cleaned = cleanCharName(rawName);
        if (!cleaned) return false;
        if (/[（(]女[)）]|娘化|女装|性转/.test(cleaned)) return true;

        const gbMap = this.getActiveGenderbendMap(explicitMap, cardState);
        const gbKey = this.resolveGenderbendKey(cleaned, resolvedRecordName);
        if (gbKey && gbMap[gbKey]) return true;
        if (gbMap[cleaned]) return true;
        const baseRec = cleanCharName(resolvedRecordName).replace(/[（(]女[)）]$/, '');
        if (baseRec && gbMap[baseRec]) return true;

        // Fallback: check live cardState.relationships gender field when character has a known female/genderbend variant
        const hasKnownFemVariant = Boolean(
            gbKey
            || (baseRec && (this._charIndex.has(`${baseRec}（女）`) || this._charIndex.has(`${baseRec}(女)`)))
            || this._charIndex.has(`${cleaned}（女）`)
        );
        if (hasKnownFemVariant) {
            let st = cardState || this._scene?.state;
            if (!st && !this._scene) {
                try {
                    const w = (typeof window !== 'undefined' && (window.DouluoRuntime ? window : window.parent)) || globalThis;
                    st = w?.DouluoRuntime?.getState?.() || w?.DouluoStateStore?.loadChatState?.() || null;
                } catch {}
            }
            const rels = Array.isArray(st?.relationships) ? st.relationships : [];
            for (const r of rels) {
                if (!r || typeof r !== 'object') continue;
                const rn = cleanCharName(r.name);
                if (!rn) continue;
                const rnNoFem = rn.replace(/[（(]女[)）]$/, '');
                if (rn === cleaned || rnNoFem === cleaned || (baseRec && (rn === baseRec || rnNoFem === baseRec))) {
                    const g = String(r.gender || '').trim();
                    if ((/[（(]女[)）]/.test(rn)) || (g.includes('女') && !g.includes('男'))) {
                        return true;
                    }
                }
            }
        }
        return false;
    }

    setCustomAliases(map = {}) {
        const next = {};
        if (map && typeof map === 'object') {
            for (const [k, v] of Object.entries(map)) {
                const ck = cleanCharName(k);
                const cv = cleanCharName(v);
                if (ck && cv) next[ck] = cv;
            }
        }
        this.customAliases = next;
    }

    getCustomAliases() {
        return { ...this.customAliases };
    }

    listAllCharacterNames() {
        return [...this._charIndex.keys()].sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
    }

    setCatalog(catalog, packMeta = null) {
        this.catalog = catalog || { sprites: {}, backgrounds: {}, aliases: {}, npcFallbacks: [], cdnBases: [] };
        if (packMeta) {
            this.packMeta = { ...this.packMeta, ...packMeta };
        } else if (this.catalog.packName || this.catalog.packId) {
            this.packMeta = {
                id: this.catalog.packId || this.packMeta.id,
                name: this.catalog.packName || this.packMeta.name,
            };
        }
        this.cdnBases = Array.isArray(this.catalog.cdnBases) && this.catalog.cdnBases.length
            ? this.catalog.cdnBases.slice()
            : [
                'https://kwer615.github.io/douluo/',
                'https://raw.githubusercontent.com/kwer615/douluo/main/',
            ];
        this._charIndex = this._buildCharacterIndex();
        this._viewIndex = indexViews(this.catalog.backgrounds);
        this.backgroundViews = [...this._viewIndex.keys()];
        this._backgroundResults = new Map();
        this._backgroundInfo = new WeakMap();
    }

    getScopes() {
        const spriteScopes = Object.keys(this.catalog.sprites || {}).filter((k) => k !== 'npc');
        const bgScopes = Object.keys(this.catalog.backgrounds || {}).filter((k) => k !== 'common');
        return [...new Set([...spriteScopes, ...bgScopes])];
    }

    setBaseUrl(url) {
        this.customBaseUrl = String(url || '').trim();
    }

    buildUrls(relPath) {
        const cleanRel = String(relPath || '').replace(/^\/+/, '');
        if (!cleanRel) return [];
        if (/^https?:\/\//i.test(cleanRel) || cleanRel.startsWith('data:')) {
            return [cleanRel];
        }
        const encoded = cleanRel.split('/').map((seg) => encodeURIComponent(seg)).join('/');
        const bases = [];
        if (this.customBaseUrl) {
            const b = this.customBaseUrl.endsWith('/') ? this.customBaseUrl : `${this.customBaseUrl}/`;
            bases.push(b);
        }
        for (const base of this.cdnBases) {
            const b = base.endsWith('/') ? base : `${base}/`;
            if (!bases.includes(b)) bases.push(b);
        }
        return bases.map((b) => `${b}${encoded}`);
    }

    _buildCharacterIndex() {
        const byName = new Map();
        const spritesRoot = this.catalog.sprites || {};
        for (const [scope, group] of Object.entries(spritesRoot)) {
            for (const [charName, record] of Object.entries(group || {})) {
                if (!byName.has(charName)) {
                    byName.set(charName, {
                        name: charName,
                        scopes: [],
                        availableOutfits: new Set(),
                        availableStages: new Set(),
                        availablePeriods: new Set(),
                        entries: [],
                    });
                }
                const merged = byName.get(charName);
                if (!merged.scopes.includes(scope)) merged.scopes.push(scope);
                for (const o of record.availableOutfits || []) merged.availableOutfits.add(o);
                for (const s of record.availableStages || []) merged.availableStages.add(s);
                for (const p of record.availablePeriods || []) merged.availablePeriods.add(p);
                for (const ent of record.entries || []) {
                    merged.entries.push({ ...ent, _scope: scope });
                }
            }
        }
        // Finalize sets to arrays for fast consumption
        for (const [, merged] of byName.entries()) {
            merged.availableOutfits = [...merged.availableOutfits];
            merged.availableStages = [...merged.availableStages];
            merged.availablePeriods = [...merged.availablePeriods];
        }
        return byName;
    }

    /**
     * Cross-era / cross-scope unified character lookup (zero era wall).
     * Resolution priority:
     * 1) User custom alias mapping (explicit override, highest priority)
     * 2) Exact character match in active catalog
     * 3) Built-in catalog aliases (e.g. 三眼金猊 / 帝皇瑞兽 -> 王秋儿)
     * 4) Stripped parenthetical annotation (e.g. 三眼金猊（化形） -> 三眼金猊 -> 王秋儿, preserving （女）)
     * 5) Live DouluoIdentityMapV3 / state.relationships alias bridge (if mounted on host)
     */
    resolveCharacterPool(rawName, preferredScope = 'auto', opts = {}) {
        const cleaned = cleanCharName(rawName);
        if (!cleaned) return null;

        const stripParen = (s) => (/[（(]女[)）]$/.test(s) ? s : s.replace(/[（(][^）)]{1,14}[）)]$/, '').trim());
        const stripped = stripParen(cleaned);
        const aliases = this.catalog.aliases || {};
        const custom = this.customAliases || {};

        const lookupByTarget = (targetName) => {
            const t = cleanCharName(targetName);
            if (!t) return null;
            return this._charIndex.get(t)
                || (aliases[t] ? this._charIndex.get(aliases[t]) : null)
                || null;
        };

        let record = null;
        // 1) User custom alias mapping (highest priority — can even remap an existing character)
        const userTarget = custom[cleaned] || (stripped && custom[stripped]) || '';
        if (userTarget) {
            const hop2 = (custom[userTarget] && custom[userTarget] !== cleaned) ? custom[userTarget] : userTarget;
            record = lookupByTarget(hop2) || lookupByTarget(userTarget);
        }
        // 2) Exact match in catalog
        if (!record) record = this._charIndex.get(cleaned) || null;
        // 3) Built-in catalog alias
        if (!record && aliases[cleaned]) record = this._charIndex.get(aliases[cleaned]) || null;
        // 4) Annotation-stripped match (e.g. 三眼金猊（化形）)
        if (!record && stripped && stripped !== cleaned) {
            record = this._charIndex.get(stripped)
                || (aliases[stripped] ? this._charIndex.get(aliases[stripped]) : null)
                || null;
        }
        // 5) Live DouluoIdentityMapV3 / card state relationship aliases fallback
        if (!record) {
            try {
                const idMap = (typeof globalThis !== 'undefined' && globalThis.DouluoIdentityMapV3)
                    || (typeof window !== 'undefined' && (window.DouluoIdentityMapV3 || window.parent?.DouluoIdentityMapV3))
                    || null;
                if (idMap && typeof idMap.resolve === 'function') {
                    const cardState = this._scene ? this._scene.state : (typeof window !== 'undefined' && (window.DouluoRuntime?.getState?.() || window.DouluoStateStore?.loadChatState?.())) || null;
                    const resolved = idMap.resolve(cleaned, { state: cardState, knownTargets: this._charIndex });
                    if (resolved?.mapped && resolved.target) {
                        record = lookupByTarget(resolved.target);
                    }
                }
            } catch {}
        }

        if (!record || !record.entries.length) return null;

        // 6) Automatic Genderbend redirect: when genderbend switch is ON for this character
        //    (e.g. 霍雨浩 -> huoYuhao: true), transparently resolve to the dedicated `霍雨浩（女）` female pool!
        if (opts?.genderbend !== false && !/[（(]女[)）]$/.test(record.name)) {
            const wantFemPool = opts?.genderbend === true
                || this.isCharacterGenderbent(cleaned, opts?.genderbendMap, opts?.state, record.name);
            if (wantFemPool) {
                const femRecord = this._charIndex.get(`${record.name}（女）`)
                    || this._charIndex.get(`${record.name}(女)`)
                    || null;
                if (femRecord && femRecord.entries.length) {
                    record = femRecord;
                }
            }
        }

        const normPref = String(preferredScope || 'auto').trim();
        const hasPref = normPref && normPref.toLowerCase() !== 'auto';
        const effectiveEra = hasPref && record.scopes.some((s) => s.toLowerCase() === normPref.toLowerCase())
            ? normPref
            : (record.scopes[0] || 'auto');

        return { era: effectiveEra, preferredScope: normPref || 'auto', record };
    }

    /**
     * Deterministic cross-scope sprite selection with full score breakdown.
     */
    matchSprite(query = {}) {
        // History repeats the same character, position and outfit many times.
        // Contextual, live queries may contain the whole card, so bypass them.
        if (!this._scene || query.state || query.genderbendMap || query.text) return this._matchSprite(query);
        const cache = this._scene.sprites;
        const key = JSON.stringify(query);
        if (!cache.has(key)) cache.set(key, this._matchSprite(query));
        return cache.get(key);
    }

    _matchSprite(query) {
        const preferredScope = String(query.era || query.scope || 'auto').trim();
        const pool = this.resolveCharacterPool(query.character, preferredScope, {
            genderbend: query.genderbend,
            genderbendMap: query.genderbendMap,
            state: query.state,
        });

        if (!pool) {
            if (query.allowNpcFallback && Array.isArray(this.catalog.npcFallbacks) && this.catalog.npcFallbacks.length) {
                const idx = hashString(query.character || 'npc') % this.catalog.npcFallbacks.length;
                const npc = this.catalog.npcFallbacks[idx];
                return {
                    matched: true,
                    isNpcFallback: true,
                    character: cleanCharName(query.character),
                    era: 'npc',
                    entry: npc,
                    urls: this.buildUrls(npc.path),
                    autoMirror: false,
                    reason: '通用NPC剪影回退',
                };
            }
            return {
                matched: false,
                isNpcFallback: false,
                character: cleanCharName(query.character),
                reason: '图库无该角色（严格零盲猜，已跳过）',
            };
        }

        const { record } = pool;
        const entries = record.entries || [];
        if (!entries.length) {
            return { matched: false, character: record.name, reason: '角色立绘池为空' };
        }

        // Exact file override (from user manual picker / wardrobe lock)
        if (query.exactFile) {
            const direct = entries.find((e) => e.file === query.exactFile || e.path === query.exactFile);
            if (direct) {
                return this._finalizeSpriteResult(pool, direct, query, '手动锁定立绘');
            }
        }

        const rawOutfit = String(query.outfit || '').trim();
        const canonOutfit = normalizeOutfit(rawOutfit);
        const rawStage = String(query.stage || '').trim();
        const rawMood = String(query.mood || '').trim();
        const canonMood = normalizeMood(rawMood);
        const prefStyle = query.artStyle || 'auto';
        const prefFraming = query.framing || '';
        const prefPeriod = String(query.preferredPeriod || '').trim();
        const prefSlug = String(query.preferredSlug || '').trim();
        const slot = query.slot || 'center';
        const hasScopeHint = preferredScope && preferredScope.toLowerCase() !== 'auto';
        const scopeHintLower = preferredScope.toLowerCase();
        const fullCtxText = `${query.text || ''} ${rawStage} ${rawOutfit} ${query.title || ''}`.trim();

        const hasElderPeriod = entries.some((e) => PRESENT_ELDER_PERIOD_RE.test(String(e.period || '')));
        const hasFlashbackPeriod = entries.some((e) => FLASHBACK_PERIOD_RE.test(String(e.period || '')));
        const wantsFlashback = /回忆|当年|早年|年轻时|昔日|昔年|往昔|初恋|少女期/.test(fullCtxText);
        const ageNum = extractAgeNumFromText(rawStage || query.text || '');
        const wantsChild = rawStage === '幼年'
            || CHILD_PERIOD_RE.test(fullCtxText)
            || (ageNum >= 1 && ageNum <= 11);
        const wantsTeen = !wantsChild && (
            rawStage === '少年'
            || /少年|少女|初入学院|初级学院/.test(fullCtxText)
            || (ageNum >= 12 && ageNum <= 18)
        );
        const wantsAdult = !wantsChild && !wantsTeen && (
            rawStage === '青年' || rawStage === '成年' || rawStage === '巅峰'
            || /青年|成年|成熟|杀戮之都|海神岛|海神阁|成神|神王|极限斗罗/.test(fullCtxText)
            || (ageNum >= 19)
        );
        const wantsEventPeriod = EVENT_ONLY_PERIOD_RE.test(fullCtxText);
        const wantsGodPeriod = GOD_PERIOD_RE.test(fullCtxText);
        const wantsSwim = /泳装|比基尼|沙滩|海滩|戏水|游泳|浴/.test(fullCtxText);
        const wantsSleep = /睡衣|睡裙|寝衣|就寝|睡觉|入睡|床上|被窝|晨起/.test(fullCtxText);
        const wantsDark = /黑化|堕落|邪魂师|圣灵教|魔皇|深渊|罗刹/.test(fullCtxText);
        const wantsMilitary = /军装|军服|血神军团|军营|前线|统帅|元帅|将军/.test(fullCtxText);
        const wantsFormalGown = /礼服|礼裙|晚礼|盛装|宴会|舞会|晚宴/.test(fullCtxText);
        const wantFem = query.genderbend !== false && (
            Boolean(query.genderbend)
            || this.isCharacterGenderbent(query.character, query.genderbendMap, query.state, record.name)
            || FEMALE_VARIANT_RE.test(`${query.character || ''} ${record.name || ''} ${fullCtxText}`)
        );
        const hasNonFullBody = entries.some((e) => e.framing && e.framing !== '全身');
        const isNeutralMood = !rawMood || rawMood === '平静' || rawMood === '默认' || rawMood === 'neutral';

        let best = entries[0];
        let bestScore = -Infinity;
        let bestReasons = [];

        for (const entry of entries) {
            let score = 0;
            const reasons = [];
            const periodStr = String(entry.period || '');
            const descStr = String(entry.desc || '');
            const periodAndDesc = `${periodStr} ${descStr}`;

            // 0) Soft scope preference (only a gentle tie-breaker for multi-era characters; never blocks cross-era!)
            if (hasScopeHint && String(entry._scope || '').toLowerCase() === scopeHintLower) {
                score += 14;
                reasons.push(`分组优先:${entry._scope}`);
            }

            // 0.5) Genderbend variant safety
            if (!wantFem && FEMALE_VARIANT_RE.test(periodAndDesc)) {
                score -= 200;
            } else if (wantFem && FEMALE_VARIANT_RE.test(periodAndDesc)) {
                score += 120;
            }

            // 1) Outfit / Period match (highest priority so [换装] works even across eras!)
            if (rawOutfit) {
                if (periodStr.includes(rawOutfit) || descStr.includes(rawOutfit)) {
                    score += 130;
                    reasons.push(`细分页命中:${rawOutfit}`);
                } else if (canonOutfit && entry.outfits.includes(canonOutfit)) {
                    score += 90;
                    reasons.push(`服装标签:${canonOutfit}`);
                } else {
                    score -= 35;
                }
            } else {
                // 未指定换装时，优先常服/默认日常装扮，避免误抽泳装/婚纱/黑化/战损等极端特殊差分
                if (entry.outfits.includes('常服') || /常服|日常|默认|校服/.test(periodAndDesc)) {
                    score += 18;
                }
                if (/泳装|比基尼|婚纱|新娘|战损|重伤|黑化|堕落|睡衣|浴巾|内衣/.test(periodAndDesc)) {
                    score -= 35;
                }
                if (prefPeriod) {
                    if (periodStr === prefPeriod) {
                        score += 85;
                        reasons.push(`延续时期:${prefPeriod}`);
                    } else if (periodStr && periodStr !== '表情差分') {
                        score -= 65;
                    }
                }
            }

            // 1.5) Elder vs Flashback & Event/Special Costume Guardrails
            if (hasElderPeriod && hasFlashbackPeriod && !wantsFlashback) {
                if (FLASHBACK_PERIOD_RE.test(periodStr)) score -= 110;
                else if (PRESENT_ELDER_PERIOD_RE.test(periodStr)) score += 65;
            }
            if (!wantsEventPeriod && EVENT_ONLY_PERIOD_RE.test(periodStr)) score -= 90;
            if (!wantsGodPeriod && GOD_PERIOD_RE.test(periodStr)) score -= 75;
            if (!wantsSwim && /泳装|比基尼/.test(periodAndDesc)) score -= 90;
            if (!wantsSleep && /睡衣|睡裙|寝衣/.test(periodAndDesc)) score -= 85;
            if (!wantsDark && /黑化|堕落|圣灵教/.test(periodAndDesc)) score -= 75;
            if (!wantsMilitary && /血神军团|军装期/.test(periodStr)) score -= 65;
            if (!wantsFormalGown && /晚礼服|婚纱|礼服期/.test(periodStr)) score -= 60;

            // 2) Age / Growth stage match (handles explicit stages, numeric ages, and non-child guard)
            if (rawStage) {
                if (entry.ageStage === rawStage) {
                    score += 75;
                    reasons.push(`阶段:${rawStage}`);
                } else if (periodStr.includes(rawStage)) {
                    score += 85;
                    reasons.push(`时期:${rawStage}`);
                } else {
                    score -= 20;
                }
            }
            if (wantsChild) {
                if (entry.ageStage === '幼年' || CHILD_PERIOD_RE.test(periodAndDesc)) score += 95;
                else if (ADULT_GROWTH_RE.test(periodAndDesc)) score -= 95;
                else if (TEEN_SCHOOL_RE.test(periodAndDesc)) score -= 30;
            } else if (wantsTeen) {
                if (entry.ageStage === '少年' || TEEN_SCHOOL_RE.test(periodAndDesc)) score += 65;
                if (entry.ageStage === '幼年' || CHILD_PERIOD_RE.test(periodAndDesc)) score -= 75;
                if (entry.ageStage === '成年' || /神装|神王|婚后|极限斗罗/.test(periodStr)) score -= 55;
            } else if (wantsAdult) {
                if (entry.ageStage === '青年' || entry.ageStage === '成年' || /青年|成年|蓝银皇|杀戮之都|内院|神装|成熟/.test(periodAndDesc)) score += 65;
                if (entry.ageStage === '幼年' || CHILD_PERIOD_RE.test(periodAndDesc)) score -= 95;
                if (entry.ageStage === '少年' && /幼|小学|初入|六岁|诺丁/.test(periodAndDesc)) score -= 45;
            } else if (!rawStage) {
                // 未指定幼年/童年阶段时，避免默认错抽成幼年版立绘
                if (entry.ageStage === '幼年' || CHILD_PERIOD_RE.test(periodAndDesc)) {
                    score -= 40;
                } else if (entry.ageStage === '青年' || entry.ageStage === '成年' || entry.ageStage === '少年') {
                    score += 8;
                }
            }

            // 3) Mood / Expression match
            if (rawMood) {
                if (descStr.includes(rawMood)) {
                    score += 70;
                    reasons.push(`神情直命中:${rawMood}`);
                } else if (canonMood && entry.moods.includes(canonMood)) {
                    score += 55;
                    reasons.push(`情绪标签:${canonMood}`);
                }
            } else if (entry.moods.includes('微笑') || entry.moods.includes('平静')) {
                score += 10;
            }
            if (prefSlug && entry.file === prefSlug && isNeutralMood && !rawOutfit) {
                score += 18;
            }

            // 4) Art style preference
            if (prefStyle === 'standard' || prefStyle === 'comic') {
                if (entry.artStyle === prefStyle) {
                    score += 30;
                    reasons.push(`画风:${prefStyle}`);
                } else {
                    score -= 15;
                }
            } else if (entry.artStyle === 'standard') {
                score += 6;
            }

            // 5) Framing preference
            if (prefFraming) {
                if (entry.framing === prefFraming) {
                    score += 25;
                    reasons.push(`景别:${prefFraming}`);
                }
            } else {
                if (entry.framing === '半身') score += 8;
                else if (entry.framing === '七分身') score += 6;
                else if (entry.framing === '全身') score += hasNonFullBody ? -45 : 1;
            }

            // 6) Slot-aware facing preference
            if (slot === 'left') {
                if (entry.facing === 'right') score += 18;
                else if (entry.facing === 'front') score += 12;
            } else if (slot === 'right') {
                if (entry.facing === 'left') score += 18;
                else if (entry.facing === 'front') score += 12;
            } else {
                if (entry.facing === 'front') score += 16;
            }

            if (score > bestScore) {
                bestScore = score;
                best = entry;
                bestReasons = reasons;
            }
        }

        return this._finalizeSpriteResult(pool, best, query, bestReasons.join(' · ') || '默认匹配');
    }

    _finalizeSpriteResult(pool, entry, query, reason) {
        const slot = query.slot || 'center';
        let autoMirror = false;
        if (typeof query.mirror === 'boolean') {
            autoMirror = query.mirror;
        } else {
            if (slot === 'left' && entry.facing === 'left') autoMirror = true;
            if (slot === 'right' && entry.facing === 'right') autoMirror = true;
        }

        return {
            matched: true,
            isNpcFallback: false,
            character: pool.record.name,
            era: entry._scope || pool.era,
            availableOutfits: pool.record.availableOutfits || [],
            availableStages: pool.record.availableStages || [],
            availablePeriods: pool.record.availablePeriods || [],
            totalPoolCount: (pool.record.entries || []).length,
            entry,
            urls: this.buildUrls(entry.path),
            autoMirror,
            reason,
        };
    }

    /**
     * Deterministic background selection:
     * - When scope === 'auto': searches all backgrounds in the active pack cleanly.
     * - When a specific scope is chosen: prioritizes scope + common (+24 bonus),
     *   and allows high-confidence explicit hits from other scopes while still
     *   rejecting zero/low matches (never randomly jumping scenes).
     */
    matchBackground(query = {}) {
        // Cache only short, context-free director requests. URL overrides remain live.
        if (query.exactPath || query.text || String(query.location || '').length > 160) {
            return this._matchBackground(query);
        }
        const key = JSON.stringify([query.location || '', query.view || '', query.time || '', query.era || query.scope || 'auto']);
        let found = this._backgroundResults.get(key);
        if (!found) {
            found = this._matchBackground(query);
            if (this._backgroundResults.size >= 128) this._backgroundResults.delete(this._backgroundResults.keys().next().value);
            this._backgroundResults.set(key, found);
        }
        if (!found.matched) return { ...found };
        return { ...found, entry: { ...found.entry }, urls: this.buildUrls(found.entry.path) };
    }

    _matchBackground(query) {
        const location = String(query.location || '').trim();
        const canonTime = normalizeTime(query.time || location);
        const rawScope = String(query.era || query.scope || 'auto').trim();
        const isAuto = !rawScope || rawScope.toLowerCase() === 'auto';
        const bgs = this.catalog.backgrounds || {};

        // Exact file override
        if (query.exactPath) {
            for (const list of Object.values(bgs)) {
                const hit = list.find((b) => b.path === query.exactPath || b.file === query.exactPath);
                if (hit) {
                    return { matched: true, entry: hit, urls: this.buildUrls(hit.path), reason: '手动锁定背景' };
                }
            }
        }

        const candidatePool = [];
        for (const [scopeKey, list] of Object.entries(bgs)) {
            if (!Array.isArray(list)) continue;
            const priority = isAuto
                ? (scopeKey === 'common' ? 1 : 2)
                : (scopeKey.toLowerCase() === rawScope.toLowerCase() ? 3 : (scopeKey === 'common' ? 2 : 0));
            for (const bg of list) {
                candidatePool.push({ bg, priority });
            }
        }

        if (!candidatePool.length) {
            return { matched: false, reason: '当前图包背景库为空' };
        }

        if (!location && !this._viewIndex.has(query.view)) {
            const preferred = candidatePool.filter((b) => b.priority >= 1);
            const pool = preferred.length ? preferred : candidatePool;
            const chosen = pool.find((b) => !canonTime || b.bg.timeBucket === canonTime) || pool[0];
            const timed = { ...chosen.bg, _poolPriority: chosen.priority };
            return { matched: true, entry: timed, urls: this.buildUrls(timed.path), reason: '默认场景' };
        }

        const tokens = tokenizeLocation(location);
        const rawSegments = location.split(/[·•\-—_\\/\s()（）【】\[\]]+/).map((s) => s.trim()).filter(Boolean);
        const leafSegment = rawSegments.length > 0 ? rawSegments[rawSegments.length - 1].toLowerCase() : '';
        const macroPrefixSegs = rawSegments.length >= 2
            ? new Set(rawSegments.slice(0, -1).map((s) => s.toLowerCase()).filter((s) => s && s !== leafSegment))
            : new Set();
        // A real place name stays on the HUD. Use the closest visual class only
        // for artwork selection, never as a replacement for the story location.
        const view = viewFor(this._viewIndex, query.view, leafSegment);
        const options = this._viewIndex.get(view);
        const queryCtxText = `${location} ${view} ${query.text || ''}`.trim();
        const queryGroups = detectBgSemanticGroups(location);
        const isModernOrSciFiQuery = /(?:现代|都市|城市|十字路口|马路|高楼|霓虹|街区|商业广场|商业街|商业大道|咖啡厅|公寓|地铁|公交|红绿灯|星际|战舰|舰桥|太空|机甲|飞船|联邦|列车|高铁)/.test(location);
        const querySpace = detectSpaceType(location);
        const room = !options && !/(门口|门外|窗外|走廊|楼下|楼顶|外面|外)$/.test(leafSegment)
            && ROOM_TYPES.find(([intent]) => intent.test(leafSegment))?.[1];
        let best = null;
        let bestScore = 0;

        const locLower = location.toLowerCase();
        const sortedTokens = tokens.slice().sort((a, b) => b.length - a.length);
        const applicableBoosts = BG_SYNONYM_BOOSTS.filter((sb) => sb.q.test(location));
        const specificTerms = [
            '废墟', '冰原', '冰洋', '极北', '操场', '湖畔', '海神湖', '海神缘', '海神阁',
            '教室', '食堂', '图书馆', '宿舍', '卧室', '小屋', '出租屋', '小院',
            '傲来城', '东海学院', '东海城', '红山学院', '血神军团', '魔鬼岛', '升灵台',
            '万兽台', '龙谷', '深渊', '星斗', '明都', '传灵塔', '唐门', '星罗', '天斗', '天海',
            '擂台', '斗魂场', '工坊', '锻造', '实验室', '拍卖', '皇宫', '议会', '列车', '街道', '广场', '商业',
        ].filter((term) => location.includes(term));
        for (const { bg, priority } of candidatePool) {
            let info = this._backgroundInfo.get(bg);
            if (!info) {
                const bgLocLower = String(bg.location || '').toLowerCase();
                const bgDescStr = `${bg.location || ''} ${bg.desc || ''}`;
                const hay = `${bgLocLower} ${String(bg.desc || '').toLowerCase()} ${(bg.keywords || []).join(' ').toLowerCase()}`;
                info = { bgLocLower, bgDescStr, hay };
                this._backgroundInfo.set(bg, info);
            }
            const { bgLocLower, bgDescStr, hay } = info;

            const exact = location && (String(bg.id || '').toLowerCase() === locLower || bgLocLower === locLower);
            if (options && !exact && !options.has(bg)) continue;
            let locScore = options ? 220 : 0;
            if (exact) {
                locScore += 1600;
            } else if (locLower && bgLocLower && (bgLocLower.includes(locLower) || locLower.includes(bgLocLower))) {
                locScore += 130;
            }

            // Hierarchical leaf landmark boost: the final segment (e.g. 海神湖畔 / 白虎公爵府外院 / 海神阁)
            // identifies the actual room/spot, whereas macro prefix (史莱克学院 / 星罗帝国) is only context.
            if (leafSegment && leafSegment.length >= 2) {
                if (bgLocLower === leafSegment) locScore += 150;
                else if (bgLocLower.includes(leafSegment) || hay.includes(leafSegment)) locScore += 95;
            }

            // Score tokens WITHOUT letting overlapping 2/3-char n-grams inflate a single phrase infinitely:
            // track matched spans in locLower so each distinct semantic chunk contributes fairly.
            const matchedSpans = new Set();
            let tokenBonus = 0;
            for (const tok of sortedTokens) {
                if (tok.length < 2) continue;
                const tokLow = tok.toLowerCase();
                // Skip sub-token if a longer token containing it already matched this bg
                let covered = false;
                for (const prev of matchedSpans) {
                    if (prev.includes(tokLow)) { covered = true; break; }
                }
                if (covered) continue;

                // Weight down macro-prefix tokens (e.g. 史莱克学院 / 星罗帝国) when a distinct leaf segment exists
                const hasMultiSeg = rawSegments.length >= 2;
                const isLeafTok = hasMultiSeg && leafSegment && (tokLow === leafSegment || leafSegment.includes(tokLow));
                const isMacroOnly = !isLeafTok && macroPrefixSegs.size > 0 && [...macroPrefixSegs].some((m) => m.includes(tokLow));
                const mult = isLeafTok ? 1.45 : (isMacroOnly ? 0.45 : 1.0);

                const isExactKw = Array.isArray(bg.keywords) && bg.keywords.some((kw) => kw === tok);
                if (isExactKw) {
                    tokenBonus += Math.round((48 + Math.min(tok.length, 6) * 8) * mult);
                    matchedSpans.add(tokLow);
                } else if (bgLocLower.includes(tokLow)) {
                    tokenBonus += Math.round((34 + Math.min(tok.length, 6) * 6) * mult);
                    matchedSpans.add(tokLow);
                } else if (hay.includes(tokLow)) {
                    tokenBonus += Math.round((18 + Math.min(tok.length, 6) * 4) * mult);
                    matchedSpans.add(tokLow);
                }
            }
            locScore += Math.min(tokenBonus, 240);

            // High-specificity landmark & terrain bonuses (prevent generic "史莱克"/"城" from beating "废墟"/"冰原"/"操场"/"湖畔")
            for (const term of specificTerms) {
                if (bgLocLower.includes(term) || hay.includes(term)) locScore += 62;
            }

            for (const sb of applicableBoosts) {
                if (sb.b.test(bgDescStr)) {
                    locScore += sb.bonus;
                }
            }

            // Semantic scene category overlap (e.g. 十字路口/城市街头 -> 商业广场/大道/街巷/夜市)
            if (queryGroups.length > 0) {
                const bgGroups = info.groups ??= detectBgSemanticGroups(bgDescStr);
                let shared = 0;
                for (const g of queryGroups) {
                    if (bgGroups.includes(g)) shared++;
                }
                if (shared > 0) {
                    locScore += shared * 44;
                }
            }

            if (options) {
                if ([...macroPrefixSegs].some(part => bgLocLower.includes(part))) locScore += 225;
                if (!isAuto && priority === 2) locScore += 35;
                // An ordinary school corridor or inn should not look like a divine
                // palace, a starship or a private box at an auction.
                if (/神界|神宫|星际战舰|拍卖场|高速列车/.test(bgLocLower)
                    && !/神界|神宫|星际|舰队|战舰|拍卖|列车|高铁/.test(queryCtxText)) locScore -= 140;
            } else if (room) {
                if (room.test(bgLocLower)) {
                    locScore += 290;
                    if ([...macroPrefixSegs].some(part => bgLocLower.includes(part))) locScore += 225;
                    // A generic interior is a safer fallback than a named venue from another era.
                    if (!isAuto && priority === 0 && !bgLocLower.includes(leafSegment)) locScore -= 105;
                    if (!isAuto && priority === 2) locScore += 65;
                } else {
                    locScore -= 180;
                }
            }
            if (locScore <= 0) continue;

            let totalScore = locScore;

            // Niche / event-only scene guardrails (e.g. 海神缘相亲大会 / 浴池 / 帅帐 / 大食堂 must NOT hijack normal scenes)
            for (const rule of NICHE_SCENE_RULES) {
                if (rule.bgRe.test(bgDescStr) && !rule.queryRe.test(queryCtxText)) {
                    totalScore += rule.penalty;
                }
            }

            // Strong Indoor vs Outdoor coherence: never put an indoor bedroom/dorm when query asks for outdoor lakeside/street/plaza/ruins!
            const bgSpace = info.space ??= detectBgSpaceType(bg);
            if (!options && querySpace && bgSpace) {
                if (querySpace === bgSpace) {
                    totalScore += 42;
                } else {
                    totalScore -= 78;
                }
            }

            // Strong Era fidelity: prefer active era (+95) and common (+40), penalize wrong era (-55)
            // unless the query is explicitly modern/sci-fi and matched a modern/sci-fi backdrop.
            if (priority === 3) totalScore += 95;
            else if (priority === 2) totalScore += 40;
            else if (priority === 0) {
                if (isModernOrSciFiQuery && /(?:现代|商业|大道|广场|都市|咖啡|公寓|星际|战舰|舰桥|机甲|列车|实验室)/.test(hay)) {
                    totalScore += 18;
                } else {
                    totalScore -= 55;
                }
            }

            if (canonTime) {
                if (bg.timeBucket === canonTime) totalScore += 34;
                else if (canonTime === '夜晚' && bg.timeBucket === '黄昏') totalScore += 8;
                else if (canonTime === '清晨' && bg.timeBucket === '日间') totalScore += 10;
                else totalScore -= 10;
            }

            if (totalScore > bestScore) {
                bestScore = totalScore;
                best = { ...bg, _poolPriority: priority };
            }
        }

        if (!best || bestScore < 18) {
            return {
                matched: false,
                reason: `未命中「${location}」（严格保持原背景不乱切）`,
            };
        }

        return {
            matched: true,
            entry: best,
            urls: this.buildUrls(best.path),
            score: bestScore,
            reason: `${best.era}/${best.location}(${best.timeBucket})`,
        };
    }

    listCharacterEntries(rawName, scope = 'auto') {
        const pool = this.resolveCharacterPool(rawName, scope);
        return pool ? pool.record : null;
    }

    listBackgrounds(scope = 'auto') {
        const bgs = this.catalog.backgrounds || {};
        const norm = String(scope || 'auto').trim();
        if (!norm || norm.toLowerCase() === 'auto') {
            return Object.values(bgs).flat();
        }
        return [
            ...(bgs[norm] || []),
            ...(norm === 'common' ? [] : (bgs.common || [])),
        ];
    }
}

const BG_SEMANTIC_GROUPS = [
    ['modern_city', ['现代', '都市', '城市', '十字路口', '路口', '马路', '红绿灯', '霓虹', '商业广场', '商业街', '商业大道', '街头', '高楼', '街区', '步行街', '大街']],
    ['town_street', ['古镇', '城镇', '主街', '街巷', '街道', '集市', '夜市', '长街', '石街', '石桥', '小镇', '村口', '村庄', '村子', '驿站']],
    ['bedroom_home', ['卧室', '房间', '宿舍', '寝室', '公寓', '套房', '小屋', '客厅', '家中', '家里', '屋里', '屋内', '木屋', '出租屋', '床']],
    ['school_class', ['教室', '讲堂', '学院', '校园', '教学楼', '校门', '林荫道', '操场', '走廊', '楼梯间', '外院', '内院']],
    ['forest_wild', ['森林', '树林', '林间', '小路', '山路', '官道', '草地', '山坡', '荒野', '野外', '郊外', '松林', '红枫', '石阶', '山谷', '悬崖', '云海']],
    ['food_tavern', ['酒馆', '客栈', '包厢', '餐厅', '食堂', '厨房', '咖啡厅', '茶馆', '饭店', '烤鱼', '长桌', '餐桌']],
    ['palace_hall', ['皇宫', '宫殿', '大殿', '议政', '议事厅', '大厅', '正厅', '正堂', '宴会厅', '舞会', '供奉殿', '海神殿', '海神阁', '斗罗殿', '会场', '议会', '府邸', '会客厅']],
    ['arena_battle', ['擂台', '比武', '演武场', '斗魂场', '试炼', '训练场', '广场', '战场', '防线', '要塞', '校场']],
    ['medical', ['医院', '病房', '医务室', '药房', '诊所', '疗伤']],
    ['forge_lab', ['铁匠铺', '锻造', '工坊', '实验室', '试验室', '研发', '炼药', '铸造', '魂导', '机甲', '斗铠']],
    ['water_sea', ['海滨', '海边', '沙滩', '海面', '海船', '甲板', '船舱', '海神湖', '湖畔', '湖心', '瀑布', '水潭', '长廊', '大桥', '公园', '河边', '码头', '冰洋', '海岸', '礁石']],
    ['snow_ice', ['极北', '冰原', '冰洋', '雪原', '雪山', '风雪', '冰川', '雪地', '冰岩']],
    ['ruins_disaster', ['废墟', '残骸', '焦土', '遗址', '重建', '新芽']],
    ['cave_dungeon', ['山洞', '洞穴', '遗迹', '石廊', '地牢', '禁闭室', '密室', '地底', '地宫', '储藏库', '古庙', '山神庙', '破庙', '柴房', '仓库']],
    ['study_library', ['书房', '图书馆', '藏书室', '办公室', '会客室', '休息室', '静室', '冥想', '修炼室']],
    ['bath_onsen', ['温泉', '汤池', '浴场', '浴室', '盥洗间', '厕所']],
    ['transit', ['列车', '车厢', '马车', '战舰', '舰桥', '飞船', '星际', '机库', '舱室']],
    ['market_auction', ['拍卖场', '拍卖行', '商行', '杂货铺', '商店', '聚宝阁', '酒店', '旅馆']],
    ['military', ['军营', '营房', '血神', '军团', '指挥', '会议室', '哨所']],
];

const OUTDOOR_HINT_RE = /(?:外景|操场|湖畔|海神湖|广场|废墟|高空|天空|街道|街头|十字路口|马路|路口|商业大道|林荫道|步道|大道|小路|山路|官道|小院|院子|门外|门口|校门|宿舍外|屋顶|海边|海滨|海岸|海面|沙滩|礁石|冰原|冰洋|雪原|雪山|森林|树林|林间|山谷|荒野|荒原|野外|郊外|原野|悬崖|擂台|港口|公园|石桥|码头|战场|防线|营地|前线)/;
const INDOOR_HINT_RE = /(?:室内|出租屋|卧室|房间|宿舍(?!外|门)|寝室|公寓|套房|客厅|屋内|屋里|木屋|教室|讲堂|食堂|餐厅|图书馆|藏书室|大厅|大殿|厅堂|正殿|议事|包厢|办公室|实验室|工坊|锻造室|密室|地牢|病房|医务室|车厢|书房|酒馆|客栈|咖啡厅|营房|会议室|觉醒室|储物|仓库|柴房)/;

function detectSpaceType(str) {
    const s = String(str || '');
    if (!s) return '';
    // Check explicit suffix modifiers like "宿舍外"/"校门口"/"屋顶" as outdoor first
    if (/(?:外|门口|门前|广场|操场|湖畔|街道|街头|高空|废墟|冰原|冰洋|雪原|森林|树林|海岸)$/.test(s)) {
        return 'outdoor';
    }
    const isOut = OUTDOOR_HINT_RE.test(s);
    const isIn = INDOOR_HINT_RE.test(s);
    if (isOut && !isIn) return 'outdoor';
    if (isIn && !isOut) return 'indoor';
    return '';
}

function detectBgSpaceType(bg) {
    if (!bg) return '';
    if (bg.space === '室内') return 'indoor';
    if (bg.space === '外景') return 'outdoor';
    return detectSpaceType(`${bg.location || ''} ${bg.desc || ''}`);
}

function detectBgSemanticGroups(str) {
    const s = String(str || '');
    if (!s) return [];
    const hits = [];
    for (const [group, words] of BG_SEMANTIC_GROUPS) {
        if (words.some((w) => s.includes(w))) hits.push(group);
    }
    return hits;
}

function tokenizeLocation(str) {
    const clean = String(str || '')
        .replace(/[·•\-—_\s/\\()（）【】\[\]]+/g, ' ')
        .trim();
    const rawParts = clean.split(' ').filter(Boolean);
    const out = new Set();
    for (const part of rawParts) {
        out.add(part);
        // Generate 2-char and 3-char CJK n-grams for clean Chinese place matching
        // e.g. "史莱克学院宿舍" -> "史莱克", "学院", "宿舍"
        if (part.length >= 4 && /[\u4e00-\u9fff]/.test(part)) {
            for (let len = 3; len >= 2; len--) {
                for (let i = 0; i <= part.length - len; i++) {
                    out.add(part.slice(i, i + len));
                }
            }
        }
    }
    return [...out];
}

function hashString(str) {
    let h = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return Math.abs(h);
}
