/**
 * Bridge connecting the deterministic 7D AssetMatcher + GalStageState + PackRegistry
 * to the DouluoGalStage renderer interface.
 */

const MOOD_RULES = [
    { mood: '战斗', rx: /魂技|武魂|蓄势|拔剑|挥锤|出鞘|杀气|迎战|斩|轰|炸裂|威压|冷喝|喝道|进攻/ },
    { mood: '生气', rx: /怒|冷笑|冷哼|斥道|瞪|气恼|烦躁|住口|放肆|冰冷|厌恶|皱眉|冷冽|哼/ },
    { mood: '害羞', rx: /脸红|耳尖|羞|绯红|别过脸|支吾|低头|心跳加速|发烫|不好意思|娇嗔/ },
    { mood: '委屈', rx: /眼眶|泪|委屈|哽咽|失落|黯然|叹气|低落|难过|哭|咬唇|孤单|疼/ },
    { mood: '惊讶', rx: /一愣|震惊|错愕|睁大|惊讶|怎么可能|竟然|居然|不可置信|倒吸|惊呼/ },
    { mood: '深情', rx: /温柔|轻声|凝视|依恋|倾心|心疼|拥抱|牵手|深情|陪伴|守着/ },
    { mood: '得意', rx: /得意|挑眉|自信|轻笑|玩味|坏笑|叉腰|哼哼|早就料到/ },
    { mood: '开心', rx: /开心|大笑|高兴|欢喜|雀跃|明媚|灿烂|哈哈|太好了|兴奋/ },
    { mood: '认真', rx: /沉思|思考|冷静|审视|认真|分析|思索|严肃|正色|提醒/ },
    { mood: '微笑', rx: /微笑|浅笑|含笑|笑了笑|笑着|笑意|眉眼弯弯/ },
];

const USER_SPRITE_META = {
    neutral: { label: '平静 / 默认', hint: '日常、微笑、常服' },
    serious: { label: '认真', hint: '冷静、严肃' },
    angry: { label: '生气', hint: '愤怒' },
    battle: { label: '战斗', hint: '迎战' },
    smug: { label: '得意', hint: '自信' },
    think: { label: '沉思', hint: '思索' },
    happy: { label: '开心', hint: '微笑、愉快' },
    surprised: { label: '惊讶 / 警觉', hint: '吃惊、挑眉、微怔' },
    shy: { label: '害羞 / 深情', hint: '脸红、微羞、温柔' },
    sad: { label: '委屈 / 低落', hint: '沉默、失落、受伤' },
};

function mapStageMoodToCanonical(mood) {
    const m = String(mood || '').trim().toLowerCase();
    const map = {
        neutral: '平静',
        happy: '微笑',
        smile: '微笑',
        joy: '开心',
        serious: '认真',
        battle: '战斗',
        angry: '生气',
        surprised: '惊讶',
        shy: '害羞',
        sad: '委屈',
        smug: '得意',
        affection: '深情',
    };
    return map[m] || String(mood || '');
}

function parseChineseOrArabicAge(raw) {
    const s = String(raw || '');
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

function mapAgeHintToStage(ageHint) {
    const a = String(ageHint || '').trim();
    if (!a) return '';
    const ageNum = parseChineseOrArabicAge(a);
    if (ageNum > 0) {
        if (ageNum <= 11) return '幼年';
        if (ageNum <= 18) return '少年';
        if (ageNum <= 35) return '青年';
        return '成年';
    }
    if (/child|幼|童/.test(a)) return '幼年';
    if (/teen|少年|少女|初/.test(a)) return '少年';
    if (/youth|青年|中/.test(a)) return '青年';
    if (/adult|成年|prime/.test(a)) return '成年';
    if (/peak|巅峰|神/.test(a)) return '巅峰';
    return a;
}

export function createAssetsBridge({ matcher, state, registry }) {
    const getCatalog = () => (registry ? registry.getActiveCatalog() : matcher.catalog);

    function detectMoodFromText(text) {
        const s = String(text || '');
        if (!s) return '平静';
        for (const rule of MOOD_RULES) {
            if (rule.rx.test(s)) return rule.mood;
        }
        return '平静';
    }

    function isCharacterGenderbent(name, gbMap, cardState) {
        if (!name) return false;
        if (typeof matcher?.isCharacterGenderbent === 'function') {
            return matcher.isCharacterGenderbent(name, gbMap, cardState);
        }
        if (/[（(]女[)）]|娘化|女装|性转/.test(String(name))) return true;
        if (gbMap && typeof gbMap === 'object' && gbMap[name]) return true;
        const map = cardState?.genderbends || cardState?.genderbendMap || cardState?.flags?.genderbendMap;
        if (map && typeof map === 'object' && map[name]) return true;
        return false;
    }

    function resolveSprite(rawName, opts = {}) {
        if (rawName && typeof rawName === 'object') {
            opts = rawName;
            rawName = opts.name || opts.character || '';
        }
        const era = String(opts.era || state?.era || 'D1').trim();
        const queryName = String(rawName || '').trim();
        if (!queryName) return null;

        const gbOpts = {
            genderbend: opts.genderbend,
            genderbendMap: opts.genderbendMap,
            state: opts.state,
        };
        const wantGenderbend = opts.genderbend !== false && (
            opts.genderbend === true
            || isCharacterGenderbent(queryName, opts.genderbendMap, opts.state)
        );

        // Pull persistent wardrobe memory (from [换装] or manual Wardrobe drawer lock)
        const pool = matcher.resolveCharacterPool(queryName, era, { ...gbOpts, genderbend: wantGenderbend ? true : opts.genderbend });
        const canonicalName = pool ? pool.record.name : queryName;
        const ward = state?.wardrobe?.get(canonicalName) || null;

        const facingHint = String(opts.facingHint || '').toLowerCase();
        const slot = facingHint === 'right' ? 'left'
            : facingHint === 'left' ? 'right'
            : 'center';

        const mood = mapStageMoodToCanonical(opts.mood || opts.moodHint || '');
        const stage = ward?.stage || mapAgeHintToStage(opts.ageStage || opts.stage || '');
        const outfit = ward?.outfit || opts.outfit || opts.preferredPeriod || opts.lockedPeriod || '';
        const exactFile = ward?.exactFile || opts.exactFile || '';

        const res = matcher.matchSprite({
            character: queryName,
            era,
            outfit,
            stage,
            mood,
            slot,
            text: opts.text || '',
            title: opts.title || '',
            genderbend: wantGenderbend ? true : opts.genderbend,
            genderbendMap: opts.genderbendMap,
            state: opts.state,
            preferredPeriod: ward?.outfit ? '' : (opts.preferredPeriod || opts.lockedPeriod || ''),
            framing: ward?.outfit ? '' : (opts.preferredFraming || opts.framing || ''),
            preferredSlug: ward?.outfit ? '' : (opts.preferredSlug || ''),
            artStyle: ward?.artStyle || state?.settings?.artStyle || 'auto',
            exactFile,
            allowNpcFallback: false, // Strict zero blind guessing
        });

        if (!res || !res.matched || !res.urls?.length) return null;

        return {
            url: res.urls[0],
            fallbacks: res.urls.slice(1),
            framing: res.entry?.framing || '半身',
            period: res.entry?.period || '',
            desc: res.entry?.desc || '',
            slug: res.entry?.file || canonicalName,
            canonicalName: res.canonicalName || canonicalName,
            autoMirror: Boolean(res.autoMirror),
            entry: res.entry,
        };
    }

    function resolveUserSpriteConfig(cfg, opts = {}) {
        if (!cfg?.enabled) return null;
        if (cfg.mode === 'custom' || cfg.mode === 'auto') {
            const mood = String(opts.mood || opts.moodHint || 'neutral').toLowerCase();
            const moodKey = USER_SPRITE_META[mood] ? mood : Object.keys(USER_SPRITE_META).find(k =>
                USER_SPRITE_META[k].label.split(' / ').includes(mood)) ||
                ({ 微笑:'happy', 认真:'serious', 愤怒:'angry', 深情:'shy', 低落:'sad', 警觉:'surprised', 战斗:'battle', 思考:'think' })[mood] || 'neutral';
            const age = String(opts.ageStage || '');
            const years = Number(age) || parseChineseOrArabicAge(age);
            const ageKey = years ? (years<=12 ? 'child' : years<=35 ? 'youth' : 'prime')
                : /child|幼年|儿童/.test(age) ? 'child' : /prime|成年|巅峰|白发/.test(age) ? 'prime'
                : /youth|少年|青年/.test(age) ? 'youth' : '';
            const get = (group,key) => opts.blobUrls?.[group+':'+key] ||
                (group === 'age' ? cfg.ageSprites : cfg.customSprites)?.[key] || '';
            const legacy = { angry:'serious', battle:'serious', smug:'happy', think:'serious' };
            const url = (moodKey !== 'neutral' && (get('mood',moodKey) || (legacy[moodKey] && get('mood',legacy[moodKey]))))
                || (ageKey && get('age',ageKey)) || get('mood','neutral');
            if (url) return {
                url,
                fallbacks: [],
                framing: cfg.framing || '七分身',
                period: '主角自定义',
                desc: '主角自定义立绘',
                slug: 'user-custom',
                autoMirror: false,
            };
        }
        if (cfg.mode !== 'custom' && cfg.proxyCharacter) {
            return resolveSprite(cfg.proxyCharacter, opts);
        }
        return null;
    }

    function resolveBackground(opts = {}) {
        const era = String(opts.era || state?.era || 'D1').trim();
        const location = String(opts.location || '').trim();
        const time = String(opts.time || opts.timeOfDay || '').trim();
        const exactPath = String(opts.exactPath || opts.path || '').trim();

        // If caller passed no explicit path/location and the director state already holds a matched [背景:...], use it directly
        if (!exactPath && !location && state?.background?.match?.matched && state.background.match.urls?.length) {
            const bm = state.background.match;
            return {
                url: bm.urls[0],
                fallbacks: bm.urls.slice(1),
                id: bm.entry?.id || '',
                path: bm.entry?.path || '',
                label: bm.entry?.location || state.background.location || bm.entry?.desc || era,
                era: bm.entry?.era || era,
            };
        }

        const res = matcher.matchBackground({
            location,
            time,
            era,
            exactPath,
        });

        if (!res || !res.matched || !res.urls?.length) {
            // If no explicit location matched AND caller asks for fallback (e.g. initial open with no bg yet),
            // pick a clean era default backdrop so the stage is never an empty black void!
            if (opts.allowEraDefault) {
                const def = matcher.matchBackground({ location: '', time, era });
                if (def?.matched && def.urls?.length) {
                    return {
                        url: def.urls[0],
                        fallbacks: def.urls.slice(1),
                        id: def.entry?.id || '',
                        path: def.entry?.path || '',
                        label: def.entry?.location || def.entry?.desc || era,
                        era: def.entry?.era || era,
                    };
                }
            }
            return null;
        }

        return {
            url: res.urls[0],
            fallbacks: res.urls.slice(1),
            id: res.entry?.id || '',
            path: res.entry?.path || '',
            label: res.entry?.location || res.entry?.desc || location || era,
            era: res.entry?.era || era,
        };
    }

    function listBackgrounds(era = 'D1') {
        const list = matcher.listBackgrounds(era);
        return list.map((b) => {
            const urls = matcher.buildUrls(b.path);
            return {
                id: b.id,
                slug: b.id,
                path: b.path,
                era: b.era,
                space: b.space,
                location: b.location,
                timeBucket: b.timeBucket,
                timeOfDay: b.timeBucket,
                label: `${b.location || b.desc} · ${b.timeBucket}`,
                desc: b.desc,
                url: urls[0] || '',
                fallbacks: urls.slice(1),
            };
        });
    }

    function listSpriteCharacters(era = 'D1') {
        const cat = getCatalog();
        const out = [];
        const seen = new Set();
        const order = new Set([era, ...Object.keys(cat?.sprites || {})]);
        for (const e of order) {
            const group = cat?.sprites?.[e];
            if (!group) continue;
            for (const [name, rec] of Object.entries(group)) {
                if (seen.has(name)) continue;
                seen.add(name);
                out.push({
                    name,
                    bucket: e,
                    era: e,
                    count: rec.entries?.length || 0,
                    availableOutfits: rec.availableOutfits || [],
                    availableStages: rec.availableStages || [],
                });
            }
        }
        return out;
    }

    function findMentionedCharacters(text, era = 'D1') {
        const s = String(text || '');
        if (!s) return [];
        const cat = getCatalog();
        const hitsByCanon = new Map();
        const scopes = Object.keys(cat?.sprites || {});
        const orderedScopes = [
            ...(scopes.includes(era) ? [era] : []),
            ...scopes.filter((sc) => sc !== era),
        ];

        const recordHit = (canonName, token, pos) => {
            if (!canonName || !token || pos < 0) return;
            const prev = hitsByCanon.get(canonName);
            if (!prev || pos > prev.pos || (pos === prev.pos && token.length > prev.matchedToken.length)) {
                hitsByCanon.set(canonName, { name: canonName, matchedToken: token, pos });
            }
        };

        for (const sc of orderedScopes) {
            const group = cat?.sprites?.[sc];
            if (!group) continue;
            for (const name of Object.keys(group)) {
                if (name.length < 2) continue;
                const idx = s.lastIndexOf(name);
                if (idx >= 0) recordHit(name, name, idx);
            }
        }
        for (const [alias, target] of Object.entries(cat?.aliases || {})) {
            if (alias.length < 2) continue;
            const idx = s.lastIndexOf(alias);
            if (idx < 0) continue;
            const hasTarget = orderedScopes.some((sc) => Boolean(cat?.sprites?.[sc]?.[target]));
            if (hasTarget) recordHit(target, alias, idx);
        }
        return [...hitsByCanon.values()].sort((a, b) => a.pos - b.pos);
    }

    function matchUserSpriteSlotByFilename(filename) {
        const f = String(filename || '').toLowerCase();
        const ages = { child:/child|幼年|儿童/, youth:/youth|少年|青年/, prime:/adult|prime|成年|巅峰/ };
        const moods = {
            angry:/angry|生气|愤怒/, battle:/battle|战斗/, smug:/smug|得意/, think:/think|沉思|思考/,
            serious:/serious|严肃|认真/, surprised:/surprise|shock|惊讶|警觉/, shy:/shy|blush|害羞|脸红/,
            sad:/sad|cry|委屈|哭|受伤|低落/, happy:/happy|smile|微笑|开心/, neutral:/neutral|default|默认|日常|平静|基础/,
        };
        for (const [key,re] of Object.entries(ages)) if (re.test(f)) return {kind:'age',key};
        for (const [key,re] of Object.entries(moods)) if (re.test(f)) return {kind:'custom',key};
        return null;
    }

    return {
        USER_SPRITE_META,
        detectMoodFromText,
        isCharacterGenderbent,
        resolveSprite,
        resolveUserSpriteConfig,
        resolveBackground,
        listBackgrounds,
        listSpriteCharacters,
        findMentionedCharacters,
        matchUserSpriteSlotByFilename,
    };
}
