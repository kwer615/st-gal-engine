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

function normalizeTime(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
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

export class AssetMatcher {
    constructor(catalog, options = {}) {
        this.catalog = catalog || { sprites: {}, backgrounds: {}, aliases: {}, npcFallbacks: [], cdnBases: [] };
        this.cdnBases = Array.isArray(options.cdnBases) && options.cdnBases.length
            ? options.cdnBases.slice()
            : (this.catalog.cdnBases || [
                'https://kwer615.github.io/douluo/',
                'https://raw.githubusercontent.com/kwer615/douluo/main/',
            ]);
        this.customBaseUrl = String(options.customBaseUrl || '').trim();
        this._charIndex = this._buildCharacterIndex();
    }

    setBaseUrl(url) {
        this.customBaseUrl = String(url || '').trim();
    }

    buildUrls(relPath) {
        const cleanRel = String(relPath || '').replace(/^\/+/, '');
        if (!cleanRel) return [];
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
        for (const [era, group] of Object.entries(spritesRoot)) {
            for (const [charName, record] of Object.entries(group || {})) {
                if (!byName.has(charName)) byName.set(charName, []);
                byName.get(charName).push({ era, record });
            }
        }
        return byName;
    }

    /**
     * Resolve character record strictly without hijacking unrelated characters.
     */
    resolveCharacterPool(rawName, preferredEra = 'D1') {
        const cleaned = cleanCharName(rawName);
        if (!cleaned) return null;

        const aliases = this.catalog.aliases || {};
        const canonical = aliases[cleaned] || cleaned;
        const candidates = this._charIndex.get(canonical) || this._charIndex.get(cleaned);
        if (!candidates || !candidates.length) return null;

        const eraUpper = String(preferredEra || 'D1').toUpperCase();
        const exactEra = candidates.find((c) => c.era.toUpperCase() === eraUpper);
        if (exactEra) return exactEra;

        // Deterministic era fallback order: preferred -> D1..D4 -> ai
        const order = ['D1', 'D2', 'D3', 'D4', 'ai'];
        const sorted = candidates.slice().sort((a, b) => {
            const ia = order.indexOf(a.era);
            const ib = order.indexOf(b.era);
            return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
        });
        return sorted[0];
    }

    /**
     * Deterministic sprite selection with full score breakdown for debug/inspector transparency.
     */
    matchSprite(query = {}) {
        const era = query.era || 'D1';
        const pool = this.resolveCharacterPool(query.character, era);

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
            const direct = entries.find((e) => e.file === query.exactFile);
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
        const slot = query.slot || 'center';

        let best = entries[0];
        let bestScore = -Infinity;
        let bestReasons = [];

        for (const entry of entries) {
            let score = 0;
            const reasons = [];

            // 1) Outfit / Period match (highest priority so [换装] is always respected!)
            if (rawOutfit) {
                if (entry.period.includes(rawOutfit) || entry.desc.includes(rawOutfit)) {
                    score += 130;
                    reasons.push(`细分页命中:${rawOutfit}`);
                } else if (canonOutfit && entry.outfits.includes(canonOutfit)) {
                    score += 90;
                    reasons.push(`服装标签:${canonOutfit}`);
                } else {
                    score -= 35;
                }
            }

            // 2) Age / Growth stage match
            if (rawStage) {
                if (entry.ageStage === rawStage) {
                    score += 75;
                    reasons.push(`阶段:${rawStage}`);
                } else if (entry.period.includes(rawStage)) {
                    score += 85;
                    reasons.push(`时期:${rawStage}`);
                } else {
                    score -= 20;
                }
            }

            // 3) Mood / Expression match
            if (rawMood) {
                if (entry.desc.includes(rawMood)) {
                    score += 70;
                    reasons.push(`神情直命中:${rawMood}`);
                } else if (canonMood && entry.moods.includes(canonMood)) {
                    score += 55;
                    reasons.push(`情绪标签:${canonMood}`);
                }
            } else if (entry.moods.includes('微笑') || entry.moods.includes('平静')) {
                // Default neutral/warm expression when no mood specified
                score += 10;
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
                // Slight tie-breaker favoring consistent standard art when 'auto'
                score += 6;
            }

            // 5) Framing preference (keep visual height consistent on stage)
            if (prefFraming) {
                if (entry.framing === prefFraming) {
                    score += 25;
                    reasons.push(`景别:${prefFraming}`);
                }
            } else {
                if (entry.framing === '半身') score += 8;
                else if (entry.framing === '七分身') score += 6;
                else if (entry.framing === '全身') score += 1;
            }

            // 6) Slot-aware facing preference (characters look inward toward center)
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
            // Left character looking left faces off-screen -> mirror inward to look right.
            // Right character looking right faces off-screen -> mirror inward to look left.
            if (slot === 'left' && entry.facing === 'left') autoMirror = true;
            if (slot === 'right' && entry.facing === 'right') autoMirror = true;
        }

        return {
            matched: true,
            isNpcFallback: false,
            character: pool.record.name,
            era: pool.era,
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
     * Deterministic background selection strictly scoped to current era + common
     * unless explicit target era is provided.
     */
    matchBackground(query = {}) {
        const location = String(query.location || '').trim();
        const canonTime = normalizeTime(query.time || location);
        const era = String(query.era || 'D1').trim();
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

        const primaryPool = (bgs[era] || []).map((b) => ({ ...b, _poolPriority: 2 }));
        const commonPool = (era === 'common' ? [] : (bgs.common || [])).map((b) => ({ ...b, _poolPriority: 1 }));
        const scopedPool = [...primaryPool, ...commonPool];

        if (!scopedPool.length) {
            return { matched: false, reason: '当前纪元背景库为空' };
        }

        if (!location) {
            // Pick time-matched common/era neutral backdrop if no location was provided
            const timed = scopedPool.find((b) => !canonTime || b.timeBucket === canonTime) || scopedPool[0];
            return { matched: true, entry: timed, urls: this.buildUrls(timed.path), reason: '默认纪元场景' };
        }

        const tokens = tokenizeLocation(location);
        let best = null;
        let bestScore = 0;

        for (const bg of scopedPool) {
            let score = 0;
            const hay = `${bg.location} ${bg.desc}`.toLowerCase();
            const locLower = location.toLowerCase();

            // Exact location / ID hit
            if (bg.id.toLowerCase() === locLower || bg.location.toLowerCase() === locLower) {
                score += 200;
            } else if (bg.location.toLowerCase().includes(locLower) || locLower.includes(bg.location.toLowerCase())) {
                score += 120;
            }

            // Keyword token overlap (weighted by token length so specific places beat generic words)
            for (const tok of tokens) {
                if (tok.length < 2) continue;
                if (bg.keywords.some((kw) => kw === tok)) {
                    score += 45 + tok.length * 6;
                } else if (hay.includes(tok.toLowerCase())) {
                    score += 22 + tok.length * 4;
                }
            }

            // Only score time/era bonus if there was an actual location relevance hit!
            if (score > 0) {
                if (bg._poolPriority === 2) score += 24;
                if (canonTime) {
                    if (bg.timeBucket === canonTime) score += 35;
                    else if (canonTime === '夜晚' && bg.timeBucket === '黄昏') score += 8;
                    else if (canonTime === '清晨' && bg.timeBucket === '日间') score += 10;
                    else score -= 12;
                }
            }

            if (score > bestScore) {
                bestScore = score;
                best = bg;
            }
        }

        // Strict threshold: never jump to an unrelated background on zero token match!
        if (!best || bestScore < 26) {
            return {
                matched: false,
                reason: `未在 ${era}+common 中命中「${location}」（严格保持原背景不乱切）`,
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

    listCharacterEntries(rawName, era = 'D1') {
        const pool = this.resolveCharacterPool(rawName, era);
        return pool ? pool.record : null;
    }

    listBackgrounds(era = 'D1') {
        const bgs = this.catalog.backgrounds || {};
        return [
            ...(bgs[era] || []),
            ...(era === 'common' ? [] : (bgs.common || [])),
        ];
    }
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
