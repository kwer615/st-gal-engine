import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXT_ROOT = path.resolve(__dirname, '..');
const SOURCE_ASSETS_PATH = path.resolve(EXT_ROOT, '../../src/runtime/gal-assets.js');
const OUT_JSON_PATH = path.resolve(EXT_ROOT, 'data/catalog.json');
const OUT_SUMMARY_PATH = path.resolve(EXT_ROOT, 'data/catalog-summary.md');

const AGE_STAGE_RULES = [
    {
        tag: '巅峰',
        rx: /神装|海神|神女|女神|神王|神明|情绪之神|金龙王|银龙王|龙神|大供奉|兽神|罗刹|天使圣|修罗|九彩神女|暗夜女神|星神剑圣|深红之母|生命女神|毁灭/,
    },
    {
        tag: '幼年',
        rx: /幼年|童年|初入|萝莉|幼童|小女孩|小学|初级|傲来城|白虎公爵府/,
    },
    {
        tag: '成年',
        rx: /成年|教皇|女皇|宗主|塔主|副塔主|阁主|院长|皇后|皇帝|战神|门主|斗罗|导师|老师|慈母|龙骑士|主宰|圣主|帝皇|元帅|将军|统帅|前辈|冕下/,
    },
    {
        tag: '青年',
        rx: /青年|内院|少宗主|少主|皇太子|太子|圣女|御姐|成熟|重逢|决选|招亲|拍卖|求婚|血神|作战|阵前|海神缘|冰火重逢|星战|联邦|舰队/,
    },
    {
        tag: '少年',
        rx: /少年|少女|学园|学院|新生|外院|校服|JK|东海|诺丁|零班|初遇|青涩|学生|工读生/,
    },
];

const OUTFIT_RULES = [
    { tag: '神装', rx: /神装|海神|神女|女神盛装|圣装|天使|龙神|银冠|圣洁|仙裙|羽翼|收翼/ },
    { tag: '礼服', rx: /礼服|礼装|礼裙|盛装|宴会|拍卖|招亲|花海|公主|丝缎|露肩|长裙|晚礼|舞会|高开叉|丝绒|白裙|紫裙|红裙|蓝裙|长礼/ },
    { tag: '校服', rx: /校服|学园|JK|白丝|零班|外院|内院|新生|学院|水手服/ },
    { tag: '军装', rx: /军装|军礼|血神|作战|阵前|骑士|战甲|铠甲|联邦|舰队|制服/ },
    { tag: '古风', rx: /古风|广袖|玉簪|汉服|仙裙|紫裳|长袍|云纹|侠客|古装|道袍/ },
    { tag: '战斗', rx: /斗铠|战斗|武魂|黑翼|邪火|剑圣|阵前|临战|战损|罗刹|威压|拔剑|执剑|蓄势|挥锤|凌厉|实战|备战|武裙/ },
    { tag: '正装', rx: /教皇|女皇|宗主|塔主|副塔主|少宗主|皇太子|太子|圣女|大供奉|议事|掌柜|礼仪|冕下|皇室|贵族/ },
    { tag: '暗黑', rx: /圣灵教|黑化|邪火|堕落|暗夜|深渊|魔|杀戮|地狱|暗黑|深红/ },
    { tag: '日常', rx: /日常|常服|居家|失忆相伴|女仆|猫娘|短裙|休闲|便装|家居|温柔|慈母|原版复刻|表情差分/ },
];

const MOOD_RULES = [
    { tag: '战斗', rx: /凌厉|决绝|蓄势|拔剑|执剑|战损|紫极魔瞳|威压|杀气|迎战|盛怒|备战|实战|挥锤|出鞘|肃杀|战斗|临战/ },
    { tag: '生气', rx: /生气|鼓腮|盛怒|冷冽|冷艳|冷笑|冷酷|怒|气恼|炸毛|抗议|斥|瞪|冷峻|傲慢|冰寒|轻嗔|嗔/ },
    { tag: '害羞', rx: /害羞|脸红|耳红|微红|捏裙|捂脸|挡脸|傲娇|羞|拢发|娇羞|摇尾|破例|护尾/ },
    { tag: '委屈', rx: /委屈|泪目|泪光|流泪|揉眼|落寞|孤寂|叹息|悲伤|伤心|垂眸|低眸|垂耳|黯然|失落|忧/ },
    { tag: '惊讶', rx: /惊讶|捂嘴|微怔|错愕|睁大|惊愕|惊|愣|呆萌|停扇|竖耳|吃惊/ },
    { tag: '深情', rx: /深情|抚心|捧戒|轻按心口|回眸|宠溺|含情|倾心|柔情|相伴/ },
    { tag: '得意', rx: /得意|玩味|坏笑|抱臂|挑眉|洞察|叉腰|自信|邪魅|挑衅|精明|慧黠|逞强/ },
    { tag: '开心', rx: /大笑|欢喜|明媚|灿烂|雀跃|俏皮|眨眼|甜美|甜笑|点腮|邀约|起舞|比框|欢呼|开朗/ },
    { tag: '认真', rx: /认真|思考|沉思|托腮|审视|持卷|沉吟|专注|冷静|托平板|翻典|抱典|执笔|执笛|算帐|听报|致辞|思考|端庄|锐利/ },
    { tag: '微笑', rx: /微笑|浅笑|温柔|淡笑|温和|含笑|轻笑|柔声|礼貌|慈母|展颜|温润|笑/ },
];

const TIME_BUCKET_MAP = {
    清晨: '清晨', 晨光: '清晨', 晨雾: '清晨',
    日间: '日间', 晴昼: '日间', 午后: '日间', 海风: '日间', 行进: '日间', 静谧: '日间',
    黄昏: '黄昏', 傍晚: '黄昏', 暮色: '黄昏',
    夜晚: '夜晚', 深夜: '夜晚', 星夜: '夜晚',
    雨夜: '雨雪', 雨景: '雨雪', 雪景: '雨雪',
    微光: '特殊', 阴昼: '特殊', 阴暮: '特殊', 暗红: '特殊', 炉火: '特殊', 雾气: '特殊',
};

function classifyFacing(desc) {
    const d = String(desc || '').trim();
    if (/^朝左|向左/.test(d)) return 'left';
    if (/^朝右|向右/.test(d)) return 'right';
    return 'front';
}

function classifyAgeStage(period, desc) {
    const text = `${period || ''} ${desc || ''}`;
    for (const rule of AGE_STAGE_RULES) {
        if (rule.rx.test(text)) return rule.tag;
    }
    return '青年';
}

function classifyOutfits(period, desc) {
    const text = `${period || ''} ${desc || ''}`;
    const matched = [];
    for (const rule of OUTFIT_RULES) {
        if (rule.rx.test(text)) matched.push(rule.tag);
    }
    if (!matched.length) matched.push('常服');
    else if (matched.length === 1 && matched[0] === '日常') matched[0] = '常服';
    return [...new Set(matched.map((t) => (t === '日常' ? '常服' : t)))];
}

function classifyMoods(period, desc) {
    const text = `${desc || ''} ${period || ''}`;
    const matched = [];
    for (const rule of MOOD_RULES) {
        if (rule.rx.test(text)) matched.push(rule.tag);
    }
    if (!matched.length) matched.push('平静');
    return [...new Set(matched)];
}

function classifyArtStyle(period) {
    return /漫画/.test(String(period || '')) ? 'comic' : 'standard';
}

function normalizeFraming(framing) {
    const f = String(framing || '').trim();
    if (f === '全身' || f === '七分身' || f === '半身') return f;
    return '半身';
}

function extractBgTime(desc) {
    const parts = String(desc || '').split('_');
    const last = parts[parts.length - 1] || '';
    if (TIME_BUCKET_MAP[last]) {
        return { timeRaw: last, timeBucket: TIME_BUCKET_MAP[last] };
    }
    if (/星夜|月夜|夜晚|灯火|夜景|深夜/.test(desc)) return { timeRaw: '夜晚', timeBucket: '夜晚' };
    if (/黄昏|傍晚|夕阳|落日|残阳|暮/.test(desc)) return { timeRaw: '黄昏', timeBucket: '黄昏' };
    if (/清晨|晨光|晨雾/.test(desc)) return { timeRaw: '清晨', timeBucket: '清晨' };
    if (/雨|雪/.test(desc)) return { timeRaw: '雨雪', timeBucket: '雨雪' };
    if (/微光|暗红|阴|地牢|幽暗|密室|地宫/.test(desc)) return { timeRaw: '微光', timeBucket: '特殊' };
    return { timeRaw: '日间', timeBucket: '日间' };
}

function extractBgKeywords(era, desc) {
    const parts = String(desc || '').split('_').filter(Boolean);
    const space = (era !== 'common' && ['室内', '外景', '细分'].includes(parts[0])) ? parts[0] : '通用';
    const bodyParts = (space !== '通用') ? parts.slice(1) : parts.slice();
    if (bodyParts.length > 1 && TIME_BUCKET_MAP[bodyParts[bodyParts.length - 1]]) {
        bodyParts.pop();
    }
    const rawLocation = bodyParts.join('_');
    const tokens = new Set();
    for (const p of bodyParts) {
        tokens.add(p);
        for (const sub of p.split(/[与和、·\s]+/).filter((x) => x.length >= 2)) {
            tokens.add(sub);
        }
    }
    return { space, location: rawLocation, keywords: [...tokens] };
}

function main() {
    const srcCode = fs.readFileSync(SOURCE_ASSETS_PATH, 'utf8');
    const sandbox = { window: {}, globalThis: {} };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    vm.runInNewContext(srcCode, sandbox, { filename: 'gal-assets.js' });

    const api = sandbox.DouluoGalAssets;
    if (!api?.SPRITE_CATALOG || !api?.BG_CATALOG) {
        throw new Error('Failed to load SPRITE_CATALOG / BG_CATALOG from src/runtime/gal-assets.js');
    }

    const catalog = {
        schemaVersion: 1,
        generatedAt: new Date().toISOString(),
        cdnBases: api.DEFAULT_BASES || [
            'https://kwer615.github.io/douluo/',
            'https://raw.githubusercontent.com/kwer615/douluo/main/',
        ],
        vocabularies: {
            eras: ['D1', 'D2', 'D3', 'D4', 'ai'],
            slots: ['left', 'center', 'right'],
            ageStages: ['幼年', '少年', '青年', '成年', '巅峰'],
            outfits: ['常服', '校服', '礼服', '古风', '军装', '战斗', '神装', '正装', '暗黑'],
            moods: ['平静', '微笑', '开心', '害羞', '生气', '委屈', '惊讶', '认真', '战斗', '得意', '深情'],
            framings: ['半身', '七分身', '全身'],
            timeBuckets: ['清晨', '日间', '黄昏', '夜晚', '雨雪', '特殊'],
        },
        aliases: {
            // D1 斗罗大陆
            '三哥': '唐三', '唐小三': '唐三', '千手修罗': '唐三', '海神唐三': '唐三', '海神': '唐三',
            '小舞姐': '小舞', '柔骨魅兔': '小舞', '柔骨兔': '小舞', '十万年柔骨兔': '小舞',
            '荣荣': '宁荣荣', '七宝小公主': '宁荣荣', '九宝琉璃': '宁荣荣',
            '竹清': '朱竹清', '幽冥灵猫': '朱竹清',
            '沐白': '戴沐白', '戴老大': '戴沐白', '邪眸白虎': '戴沐白',
            '小奥': '奥斯卡', '红俊': '马红俊',
            '香香': '白沉香', '沉香': '白沉香', '雁雁': '独孤雁', '雁子': '独孤雁',
            '玉大师': '玉小刚', '小刚': '玉小刚', '二龙': '柳二龙', '二龙老师': '柳二龙', '二龙院长': '柳二龙',
            '雪儿': '千仞雪', '天使圣女': '千仞雪', '天使神': '千仞雪', '六翼天使': '千仞雪',
            '清河': '雪清河', '雪清河太子': '雪清河',
            '教皇冕下': '比比东', '武魂殿教皇': '比比东', '罗刹神': '比比东',
            '列娜': '胡列娜', '武魂殿圣女': '胡列娜', '妖狐圣女': '胡列娜',
            '大供奉': '千道流', '天使斗罗': '千道流',
            '大祭司': '波塞西', '海神大祭司': '波塞西', '海神斗罗': '波塞西',
            '毒斗罗': '独孤博', '老毒物': '独孤博',
            '剑斗罗': '尘心', '剑爷爷': '尘心', '骨斗罗': '古榕', '骨爷爷': '古榕',
            '宁宗主': '宁风致', '昊天斗罗': '唐昊', '杀戮之王': '唐晨', '昊天老祖': '唐晨',
            '蓝银皇': '阿银', '蓝银皇阿银': '阿银',
            '菊斗罗': '月关', '菊花关': '月关', '鬼斗罗': '鬼魅',
            // D2 绝世唐门（含三眼金猊 / 帝皇瑞兽 / 魂兽真身名）
            '雨浩': '霍雨浩', '灵冰斗罗': '霍雨浩', '戴雨浩': '霍雨浩', '情绪之神': '霍雨浩',
            '冬儿': '王冬儿', '舞桐': '唐舞桐',
            '秋儿': '王秋儿', '三眼金猊': '王秋儿', '帝皇瑞兽': '王秋儿', '瑞兽': '王秋儿',
            '金猊': '王秋儿', '命运神兽': '王秋儿', '命运瑞兽': '王秋儿', '星斗瑞兽': '王秋儿', '三眼金猊兽': '王秋儿',
            '冰碧帝皇蝎': '冰帝', '冰碧蝎': '冰帝', '冰蝎': '冰帝',
            '冰天雪女': '雪帝', '雪女': '雪帝', '小雪女': '雪帝',
            '天梦': '天梦冰蚕', '天梦哥': '天梦冰蚕', '冰蚕': '天梦冰蚕', '百万年冰蚕': '天梦冰蚕',
            '兽神': '帝天', '金眼黑龙王': '帝天', '黑龙王': '帝天', '兽神帝天': '帝天',
            '翡翠天鹅': '碧姬',
            '死灵圣法神': '伊莱克斯', '亡灵天灾': '伊莱克斯', '伊老': '伊莱克斯',
            '穆老': '穆恩', '龙神斗罗': '穆恩',
            '玄老': '玄子', '饕餮斗罗': '玄子',
            '龙皇斗罗': '龙逍遥', '黑暗圣龙': '龙逍遥', '死神斗罗': '叶夕水',
            '孔老': '孔德明', '银月斗罗': '孔德明',
            '小雅': '唐雅', '小雅老师': '唐雅', '蓝银圣女': '唐雅',
            '楠楠': '江楠楠', '三石': '徐三石', '菜头': '和菜头',
            '小桃': '马小桃', '小桃姐': '马小桃', '邪火凤凰': '马小桃',
            '乐萱': '张乐萱', '乐萱姐': '张乐萱', '大师姐': '张乐萱',
            '落宸': '凌落宸', '小梦': '梦红尘', '白虎公爵': '戴浩',
            // D3 龙王传说
            '舞麟': '唐舞麟', '金龙王唐舞麟': '唐舞麟',
            '银龙王': '古月娜', '银龙公主': '古月娜', '魂兽共主': '古月娜', '万兽共主': '古月娜',
            '天凤斗罗': '冷遥茱', '冷副塔主': '冷遥茱', '遥茱': '冷遥茱',
            '圣灵斗罗': '雅莉', '圣灵冕下': '雅莉',
            '擎天斗罗': '云冥', '云阁主': '云冥',
            '舞老师': '舞长空', '冷傲男神': '舞长空', '天冰斗罗': '舞长空',
            '光暗斗罗': '龙夜月', '瀚海斗罗': '陈新杰', '无情斗罗': '曹德智', '多情斗罗': '臧鑫',
            '云儿': '戴云儿', '星罗公主': '戴云儿', '雨雪': '龙雨雪',
            '小言': '许小言', '星澜': '叶星澜', '夜辉': '原恩夜辉', '笠智': '徐笠智',
            '正宇': '乐正宇', '丝朵': '舞丝朵', '梓晨': '凌梓晨',
            // D4 终极斗罗
            '轩宇': '蓝轩宇', '小轩宇': '蓝轩宇', '蓝小姐': '蓝轩宇',
            '秀秀': '白秀秀', '魔魂大白鲨': '白秀秀',
            '千秋': '冻千秋', '梦琴': '蓝梦琴',
            '辉辉': '原恩辉辉', '雨格': '唐雨格',
            '乐公子': '唐乐', '乐叔叔': '唐乐', '钱胖子': '钱磊',
            '娜娜老师': '娜娜', '卿灵': '乐卿灵', '天养': '龙天养', '深红之母': '深红之母',
            // 性转别名
            '唐珊': '唐三（女）', '唐三妹妹': '唐三（女）', '唐三姐': '唐三（女）', '三姐': '唐三（女）',
            '戴沐雪': '戴沐白（女）', '沐白姐': '戴沐白（女）', '奥黛丽': '奥斯卡（女）', '马红翎': '马红俊（女）',
            '霍雨瞳': '霍雨浩（女）', '霍雨柔': '霍雨浩（女）', '霍雨儿': '霍雨浩（女）', '雨浩妹妹': '霍雨浩（女）',
            '天梦姐': '天梦冰蚕（女）',
            '唐舞琳': '唐舞麟（女）', '唐舞灵': '唐舞麟（女）', '唐麟儿': '唐舞麟（女）', '舞麟妹妹': '唐舞麟（女）', '舞麟姐': '唐舞麟（女）',
            '乐姐': '唐乐（女）', '乐小姐': '唐乐（女）',
            '舞姐': '舞长空（女）', '舞师姐': '舞长空（女）',
            '蓝萱羽': '蓝轩宇（女）', '蓝妹': '蓝轩宇（女）', '蓝姐': '蓝轩宇（女）', '蓝仙子': '蓝轩宇（女）', '轩宇姐': '蓝轩宇（女）', '轩宇妹妹': '蓝轩宇（女）',
        },
        genderbendKeyMap: api.GENDERBEND_CHAR_MAP || {},
        sprites: {},
        npcFallbacks: [],
        backgrounds: {},
        stats: {},
    };

    const stats = {
        totalSprites: 0,
        totalCharacters: 0,
        totalBackgrounds: 0,
        byEraSprites: {},
        byAgeStage: {},
        byOutfit: {},
        byMood: {},
        byFraming: {},
        byFacing: {},
        byArtStyle: {},
        byBgTime: {},
    };

    const inc = (obj, k) => { obj[k] = (obj[k] || 0) + 1; };

    // 1) Process sprites
    for (const [era, group] of Object.entries(api.SPRITE_CATALOG)) {
        if (era === 'npc' && Array.isArray(group)) {
            catalog.npcFallbacks = group.map((file) => ({
                file,
                path: `sp/${file}`,
                framing: '半身',
                facing: 'front',
            }));
            continue;
        }
        catalog.sprites[era] = {};
        stats.byEraSprites[era] = { characters: 0, sprites: 0 };

        for (const [charName, items] of Object.entries(group)) {
            const genderbent = /[（(]女[)）]|娘化|女装|性转/.test(charName);
            const entries = items.map(([file, period, framing, desc]) => {
                const ageStage = classifyAgeStage(period, desc);
                const outfits = classifyOutfits(period, desc);
                const moods = classifyMoods(period, desc);
                const normFraming = normalizeFraming(framing);
                const facing = classifyFacing(desc);
                const artStyle = classifyArtStyle(period);

                stats.totalSprites++;
                stats.byEraSprites[era].sprites++;
                inc(stats.byAgeStage, ageStage);
                outfits.forEach((o) => inc(stats.byOutfit, o));
                moods.forEach((m) => inc(stats.byMood, m));
                inc(stats.byFraming, normFraming);
                inc(stats.byFacing, facing);
                inc(stats.byArtStyle, artStyle);

                return {
                    file,
                    path: `sp/${file}`,
                    period: String(period || ''),
                    ageStage,
                    outfits,
                    moods,
                    framing: normFraming,
                    facing,
                    artStyle,
                    desc: String(desc || ''),
                };
            });

            const uniqueOutfits = [...new Set(entries.flatMap((e) => e.outfits))];
            const uniqueStages = [...new Set(entries.map((e) => e.ageStage))];
            const uniquePeriods = [...new Set(entries.map((e) => e.period))];

            catalog.sprites[era][charName] = {
                name: charName,
                era,
                genderbent,
                defaultOutfit: uniqueOutfits[0] || '常服',
                availableOutfits: uniqueOutfits,
                availableStages: uniqueStages,
                availablePeriods: uniquePeriods,
                entries,
            };

            stats.totalCharacters++;
            stats.byEraSprites[era].characters++;
        }
    }

    // 2) Process backgrounds
    for (const [era, list] of Object.entries(api.BG_CATALOG)) {
        catalog.backgrounds[era] = list.map(([file, desc]) => {
            const { timeRaw, timeBucket } = extractBgTime(desc);
            const { space, location, keywords } = extractBgKeywords(era, desc);
            stats.totalBackgrounds++;
            inc(stats.byBgTime, timeBucket);
            return {
                id: file.replace(/\.[^.]+$/, ''),
                file,
                path: `bg/${file}`,
                era,
                space,
                location,
                timeRaw,
                timeBucket,
                keywords,
                desc: String(desc || ''),
            };
        });
    }

    catalog.stats = stats;
    fs.writeFileSync(OUT_JSON_PATH, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');

    // 3) Generate human-auditable summary markdown
    const lines = [
        '# 斗罗 Gal 引擎 · 图库结构化分类总表',
        '',
        `- 生成时间：${catalog.generatedAt}`,
        `- 立绘总数：**${stats.totalSprites} 张**（覆盖 **${stats.totalCharacters} 个角色池** + ${catalog.npcFallbacks.length} 张通用 NPC 剪影）`,
        `- 背景总数：**${stats.totalBackgrounds} 张**（common + D1~D4 四纪元）`,
        '',
        '## 一、立绘七维分类分布',
        '',
        `- **按纪元**：${Object.entries(stats.byEraSprites).map(([k, v]) => `${k}(${v.characters}人/${v.sprites}张)`).join(' · ')}`,
        `- **按成长阶段（5档）**：${Object.entries(stats.byAgeStage).map(([k, v]) => `${k}:${v}`).join(' · ')}`,
        `- **按服装标签（9档，支持多标签）**：${Object.entries(stats.byOutfit).map(([k, v]) => `${k}:${v}`).join(' · ')}`,
        `- **按神情情绪（11档，支持多标签）**：${Object.entries(stats.byMood).map(([k, v]) => `${k}:${v}`).join(' · ')}`,
        `- **按景别（3档）**：${Object.entries(stats.byFraming).map(([k, v]) => `${k}:${v}`).join(' · ')}`,
        `- **按朝向（3档）**：${Object.entries(stats.byFacing).map(([k, v]) => `${k}:${v}`).join(' · ')}`,
        `- **按画风（2档）**：${Object.entries(stats.byArtStyle).map(([k, v]) => `${k}:${v}`).join(' · ')}`,
        '',
        '## 二、背景四维分类分布',
        '',
        `- **按标准时段（6档）**：${Object.entries(stats.byBgTime).map(([k, v]) => `${k}:${v}`).join(' · ')}`,
        '',
        '## 三、多立绘核心角色分组清单（≥ 5 张）',
        '',
        '| 纪元 | 角色 | 张数 | 成长阶段 | 服装分类 | 原始细分页（可精准直呼） |',
        '| :--- | :--- | ---: | :--- | :--- | :--- |',
    ];

    for (const era of ['D1', 'D2', 'D3', 'D4', 'ai']) {
        const chars = Object.values(catalog.sprites[era] || {})
            .filter((c) => c.entries.length >= 5)
            .sort((a, b) => b.entries.length - a.entries.length);
        for (const c of chars) {
            lines.push(
                `| ${era} | ${c.name} | ${c.entries.length} | ${c.availableStages.join('/')} | ${c.availableOutfits.join('/')} | ${c.availablePeriods.slice(0, 6).join('、')}${c.availablePeriods.length > 6 ? '…' : ''} |`
            );
        }
    }

    fs.writeFileSync(OUT_SUMMARY_PATH, `${lines.join('\n')}\n`, 'utf8');
    console.log('Catalog built:', JSON.stringify(stats, null, 2));
}

main();
