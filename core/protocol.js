/**
 * Douluo Gal Engine — Plan-A Chinese Director Protocol Parser (Framework-Agnostic)
 *
 * Supported tags (case/punctuation tolerant):
 *   [背景:史莱克学院正门|时段=夜晚|纪元=D1|滤镜=柔光]
 *   [登场:小舞|位=中|情=开心|装=校服|阶=少年|镜=半身|画风=原版]
 *   [表情:小舞|情=害羞]       (alias: [神情:...])
 *   [换装:小舞|装=礼服|阶=青年]
 *   [退场:小舞]
 *   [清场]
 *   [特写:小舞]
 *   [镜效:震动]               (震动 / 闪白 / 渐暗 / 柔光 / 清除)
 *   [纪元:D2]
 *
 * Zero external dependencies. Safe for SillyTavern, standalone Web, or Electron/Tauri.
 */

const TAG_HEADS = new Set([
    '背景', '场景', 'BG',
    '登场', '立绘', '出场', '人物', '角色', 'CHAR',
    '表情', '神情', 'EXPR',
    '换装', '服装', '穿搭', 'OUTFIT',
    '退场', '离场', 'HIDE',
    '清场', 'CLEAR',
    '特写', '聚焦', 'FOCUS',
    '镜效', '镜头', '特效', 'FX',
    '纪元', '时代', 'ERA',
]);

const HEAD_TO_TYPE = {
    '背景': 'bg', '场景': 'bg', 'BG': 'bg',
    '登场': 'show', '立绘': 'show', '出场': 'show', '人物': 'show', '角色': 'show', 'CHAR': 'show',
    '表情': 'expr', '神情': 'expr', 'EXPR': 'expr',
    '换装': 'outfit', '服装': 'outfit', '穿搭': 'outfit', 'OUTFIT': 'outfit',
    '退场': 'hide', '离场': 'hide', 'HIDE': 'hide',
    '清场': 'clear', 'CLEAR': 'clear',
    '特写': 'focus', '聚焦': 'focus', 'FOCUS': 'focus',
    '镜效': 'fx', '镜头': 'fx', '特效': 'fx', 'FX': 'fx',
    '纪元': 'era', '时代': 'era', 'ERA': 'era',
};

const SLOT_MAP = {
    '左': 'left', '左侧': 'left', '左边': 'left', 'left': 'left', 'l': 'left',
    '中': 'center', '中央': 'center', '中间': 'center', 'center': 'center', 'c': 'center',
    '右': 'right', '右侧': 'right', '右边': 'right', 'right': 'right', 'r': 'right',
};

const STYLE_MAP = {
    '原版': 'standard', '标准': 'standard', '正版': 'standard', 'standard': 'standard',
    '漫画': 'comic', '漫版': 'comic', 'comic': 'comic',
    '自动': 'auto', 'auto': 'auto',
};

const KNOWN_MOODS = new Set([
    '平静', '微笑', '开心', '害羞', '生气', '委屈', '惊讶', '认真', '战斗', '得意', '深情',
    '冷漠', '严肃', '温柔', '羞涩', '脸红', '脸红害羞', '愤怒', '震惊', '悲伤', '难过', '苦笑', '冷笑', '思索', '警惕',
]);

const MOOD_SYNONYM_MAP = {
    '冷漠': '平静',
    '思索': '认真',
    '严肃': '认真',
    '警惕': '认真',
    '温柔': '深情',
    '羞涩': '害羞',
    '脸红': '害羞',
    '脸红害羞': '害羞',
    '愤怒': '生气',
    '冷笑': '得意',
    '震惊': '惊讶',
    '悲伤': '委屈',
    '难过': '委屈',
    '苦笑': '委屈',
};

const KNOWN_OUTFITS = new Set([
    '常服', '校服', '礼服', '古风', '军装', '战斗', '神装', '正装', '暗黑',
]);

// Chain-of-thought & system/meta tags that must never enter Gal narrative prose or trigger director tags
const COT_TAG_NAMES = 'Thought|thought|think|thinking|cot|reasoning|scratchpad|analysis|kcat|kcat_think|kcat_thought|think_nya|report_nya|思考|思维链|推演';
const CORE_META_TAG_NAMES = 'douluo_state|UpdateVariable|Memory_Update|memory_update|math|dl_start|realiez|wf|status_bar|status|memory|summary';
const CHOICE_META_TAG_NAMES = 'douluo_choices|parallel_world';
const META_TAG_NAMES = `${CORE_META_TAG_NAMES}|${CHOICE_META_TAG_NAMES}`;

const CLOSED_COT_RX = new RegExp(`<(${COT_TAG_NAMES})\\b[^>]*>[\\s\\S]*?<\\/\\1\\s*>`, 'gi');
// If an AI forgets to close </Thought> before starting the actual scene (<douluo_scene .../>), stop before <douluo_scene instead of eating the whole story!
const UNCLOSED_COT_RX = new RegExp(`<(${COT_TAG_NAMES})\\b[^>]*>(?:(?!(?:<douluo_scene\\b))[\\s\\S])*`, 'gi');
const ESCAPED_CLOSED_COT_RX = new RegExp(`&lt;(${COT_TAG_NAMES})\\b[^&]*&gt;[\\s\\S]*?&lt;\\/\\1\\s*&gt;`, 'gi');
const ESCAPED_UNCLOSED_COT_RX = new RegExp(`&lt;(${COT_TAG_NAMES})\\b[^&]*&gt;(?:(?!(?:<douluo_scene\\b))[\\s\\S])*`, 'gi');
const REASONING_DETAILS_RX = /<details\b[^>]*class=["'][^"']*(?:mes_reasoning|reasoning|thought|cot)[^"']*["'][^>]*>[\s\S]*?(?:<\/details\s*>|$)/gi;

const CLOSED_OR_UNCLOSED_META_RX = new RegExp(`<(${META_TAG_NAMES})\\b[^>]*>[\\s\\S]*?(?:<\\/\\1\\s*>|$)`, 'gi');
const CLOSED_OR_UNCLOSED_CORE_META_RX = new RegExp(`<(${CORE_META_TAG_NAMES})\\b[^>]*>[\\s\\S]*?(?:<\\/\\1\\s*>|$)`, 'gi');
const ESCAPED_META_RX = new RegExp(`&lt;(${META_TAG_NAMES})\\b[^&]*&gt;[\\s\\S]*?(?:&lt;\\/\\1\\s*&gt;|$)`, 'gi');
const ESCAPED_STYLE_RX = /&lt;style\b[^&]*&gt;[\s\S]*?(?:&lt;\/style\s*&gt;|$)/gi;
const CLOSED_STYLE_RX = /<style\b[^>]*>[\s\S]*?<\/style\s*>/gi;
const UNCLOSED_STYLE_RX = /<style\b[^>]*>[\s\S]*$/gi;
const FENCED_CODE_RX = /```(?:css|html|xml|json|js|javascript|ts|typescript|svg|yaml|yml|markdown|md)?\b[\s\S]*?(?:```|$)/gi;
const BARE_CSS_RULE_RX = /(?:^|\n)[ \t]*(?:@keyframes\s+[\w-]+\s*\{[\s\S]*?\}\s*\}|(?:\.[a-zA-Z_-][\w-]*|#[a-zA-Z_-][\w-]*|:[a-zA-Z-]+)(?:\s*[,>+~:\[\]="'.\w-]*){0,8}\s*\{[^{}]*(?:font-family|font-size|background(?:-clip|-size|-image)?|display\s*:|animation\s*:|filter\s*:|-webkit-text-fill-color|color\s*:|text-shadow|box-shadow|transform\s*:|linear-gradient|radial-gradient)[^{}]*\})/gi;
const STRAY_COT_META_TAG_RX = new RegExp(`<\\/?(?:${COT_TAG_NAMES}|${META_TAG_NAMES}|style|script)\\b[^>]*>|&lt;\\/?(?:${COT_TAG_NAMES}|${META_TAG_NAMES}|style|script)\\b[^&]*&gt;`, 'gi');
const STRAY_COT_CORE_META_TAG_RX = new RegExp(`<\\/?(?:${COT_TAG_NAMES}|${CORE_META_TAG_NAMES}|style|script)\\b[^>]*>|&lt;\\/?(?:${COT_TAG_NAMES}|${CORE_META_TAG_NAMES}|style|script)\\b[^&]*&gt;`, 'gi');
const TRAILING_PARTIAL_XML_COT_RX = new RegExp(`(?:<|&lt;)\\/?(?:${COT_TAG_NAMES}|${META_TAG_NAMES}|douluo_scene|style|script|T|Th|Tho|Thou|Thoug|Though|t|th|thi|thin|c|co|r|re|rea|d|do|dou|doul|doulu|douluo|s|st|sty|styl)[^>\\r\\n]*$`, 'i');

/**
 * Detect whether a plain text beat is leaked CSS, code, JSON, or raw XML/CoT boilerplate
 * that must never be displayed in the Gal dialogue box.
 */
export function isCodeOrCssNoise(text) {
    const s = String(text || '')
        .replace(/<douluo_scene\b[^>]*\/?>/gi, '')
        .trim();
    if (!s) return true;
    // Bare CSS rules (e.g. `.dl-wuhun { font-family: ...; background: linear-gradient(...); }`) or @keyframes
    if (/^(?:@keyframes|@media|@import|\/\*)/i.test(s)) return true;
    // Only treat as bare CSS if the beat itself is predominantly CSS (not a multi-sentence narrative containing a short mention)
    if (/(?:^|\s)[.#][a-zA-Z_-][\w-]*[^{]{0,80}\{[^}]*(?:font-family|font-size|background|display\s*:|animation\s*:|filter\s*:|-webkit-|linear-gradient|text-shadow|box-shadow|transform\s*:|border-radius|opacity\s*:)/i.test(s)) {
        const nonCssRemainder = s.replace(BARE_CSS_RULE_RX, '').replace(/<[^>]+>/g, '').trim();
        const cjkCount = (nonCssRemainder.match(/[\u4e00-\u9fff]/g) || []).length;
        if (cjkCount < 24) return true;
    }
    // Raw unclosed or stray XML/HTML/CoT tags (standalone boilerplate, not story prose)
    if (/^(?:<\/?(?:Thought|think|thinking|cot|style|script|douluo_state|douluo_choices|UpdateVariable|Memory_Update|parallel_world|kcat|think_nya)\b|&lt;\/?(?:Thought|style|douluo_state))/i.test(s)) {
        return true;
    }
    // Raw JSON state payload
    if (/^\{\s*"(?:era|time|location|player|relationships|souls|mainline|plotStage|memory|state)"\s*:/i.test(s)) {
        return true;
    }
    // Pure markdown code fence
    if (/^```/.test(s)) return true;
    return false;
}

/**
 * Strip all Chain-of-Thought (<Thought>, <think>, <thinking>, etc.), non-prose meta blocks
 * (<douluo_state>, <douluo_choices>, <parallel_world>, <UpdateVariable>, <math>), fenced code,
 * escaped <style>, and bare leaked CSS rules.
 * CRITICAL ORDER: Closed CoT blocks MUST be stripped BEFORE matching `<style>...</style>`,
 * otherwise mentioning `<style>` inside `<Thought>` matches across `</Thought>` into the real `</style>`
 * and destroys `</Thought>`, causing `UNCLOSED_COT_RX` to wipe the entire story!
 * Pass `keepStyleTag: true` when the caller wants to extract valid `<style>...</style>` separately after CoT removal.
 * Pass `keepChoices: true` when the caller wants to parse `<douluo_choices>` / `<parallel_world>` separately.
 */
export function stripNonProseBlocks(rawText, { streaming = true, keepStyleTag = false, keepChoices = false } = {}) {
    let s = String(rawText || '');
    if (!s) return '';

    // 1) ALWAYS strip Chain-of-Thought blocks FIRST before touching <style> or any other tags!
    s = s
        .replace(/<<<\|catgodml\|[\s\S]*?>>>/g, '')
        .replace(REASONING_DETAILS_RX, '')
        .replace(CLOSED_COT_RX, '')
        .replace(ESCAPED_CLOSED_COT_RX, '')
        .replace(UNCLOSED_COT_RX, '')
        .replace(ESCAPED_UNCLOSED_COT_RX, '');

    // 2) Now that CoT is completely gone, safely preserve real prose <style>...</style> if requested
    const keptStyles = [];
    if (keepStyleTag) {
        s = s.replace(CLOSED_STYLE_RX, (m) => {
            const idx = keptStyles.length;
            keptStyles.push(m);
            return `\n__DGE_KEPT_STYLE_${idx}__\n`;
        });
    }

    // 3) Strip system/meta blocks, fenced code, escaped/unclosed <style>, and bare CSS leaks
    s = s
        .replace(keepChoices ? CLOSED_OR_UNCLOSED_CORE_META_RX : CLOSED_OR_UNCLOSED_META_RX, '')
        .replace(ESCAPED_META_RX, '')
        .replace(ESCAPED_STYLE_RX, '')
        .replace(FENCED_CODE_RX, '');
    if (!keepStyleTag) {
        s = s.replace(CLOSED_STYLE_RX, '');
    }
    s = s
        .replace(UNCLOSED_STYLE_RX, '')
        .replace(BARE_CSS_RULE_RX, '\n')
        .replace(keepChoices ? STRAY_COT_CORE_META_TAG_RX : STRAY_COT_META_TAG_RX, '');
    if (streaming) {
        s = s.replace(TRAILING_PARTIAL_XML_COT_RX, '');
    }
    if (keepStyleTag && keptStyles.length) {
        s = s.replace(/__DGE_KEPT_STYLE_(\d+)__/g, (_, idx) => keptStyles[Number(idx)] || '');
    }
    return s;
}

// Matches both [...] and 【...】 director directives.
const DIRECTOR_TAG_RX = /[\[【]\s*(背景|场景|BG|登场|立绘|出场|人物|角色|CHAR|表情|神情|EXPR|换装|服装|穿搭|OUTFIT|退场|离场|HIDE|清场|CLEAR|特写|聚焦|FOCUS|镜效|镜头|特效|FX|纪元|时代|ERA)(?:\s*[:：]\s*([^\]】\r\n]*))?\s*[\]】]/gi;
const DIRECTOR_SCENE_RX = new RegExp(DIRECTOR_TAG_RX.source + '|<douluo_scene\\b([^>]*)>', 'gi');

// Streaming guard: strips an incomplete trailing director tag while tokens arrive,
// including bare opening bracket `[`, 1-char prefixes (`[背`, `[登`, `[表`...), or HTML-wrapped tail `<p>[背景:史莱克</p>`.
const TRAILING_PARTIAL_TAG_RX = /[\[【]\s*(?:(?:背景|场景|BG|登场|立绘|出场|人物|角色|CHAR|表情|神情|EXPR|换装|服装|穿搭|OUTFIT|退场|离场|HIDE|清场|CLEAR|特写|聚焦|FOCUS|镜效|镜头|特效|FX|纪元|时代|ERA)(?:[:：][^\]】\r\n<]*)?|(?:背|场|登|立|出|人|角|表|神|换|服|穿|退|离|清|特|聚|镜|纪|时|b|bg|c|ch|cha|cl|cle|clea|e|ex|exp|er|f|fo|foc|focu|fx|h|hi|hid|o|ou|out|outf|outfi)?)?(?=(?:\s*<\/(?:p|div|span|em|strong|i|b)>|\s*<br\s*\/?>)*\s*$)/i;

function normalizeKey(k) {
    const key = String(k || '').trim().toLowerCase();
    if (['位', '位置', '站位', '槽位', 'slot', 'pos'].includes(key)) return 'slot';
    if (['情', '表情', '神情', '情绪', 'mood', 'expr'].includes(key)) return 'mood';
    if (['装', '服装', '换装', '衣服', '服饰', '穿搭', 'outfit'].includes(key)) return 'outfit';
    if (['阶', '阶段', '时期', '年龄', '成长', 'stage', 'period'].includes(key)) return 'stage';
    if (['镜', '景别', '构图', 'framing'].includes(key)) return 'framing';
    if (['画风', '风格', 'style'].includes(key)) return 'artStyle';
    if (['取景', '景类', '场景类型', '背景类型', 'view'].includes(key)) return 'view';
    if (['时段', '时间', '天气', 'time'].includes(key)) return 'time';
    if (['纪元', '时代', 'era'].includes(key)) return 'era';
    if (['滤镜', '氛围', 'filter'].includes(key)) return 'filter';
    if (['主角', 'protagonist', 'mc'].includes(key)) return 'isProtagonist';
    if (['转', '镜像', 'mirror', 'flip'].includes(key)) return 'mirror';
    return key;
}

function parseBool(v) {
    const s = String(v ?? '').trim().toLowerCase();
    if (['1', 'true', 'yes', '是', '开启', '开'].includes(s)) return true;
    if (['0', 'false', 'no', '否', '关闭', '关'].includes(s)) return false;
    return undefined;
}

function classifyPositionalToken(seg, cmdType, posIndex, params) {
    const clean = String(seg || '').trim();
    if (!clean) return;
    const slotHit = SLOT_MAP[clean.toLowerCase()] || SLOT_MAP[clean];
    if (slotHit && !params.slot) {
        params.slot = slotHit;
        return;
    }
    if (/^(半身|七分身|全身)$/.test(clean) && !params.framing) {
        params.framing = clean;
        return;
    }
    if (/^(幼年|少年|青年|成年|巅峰)(?:期)?$/.test(clean) && !params.stage) {
        params.stage = clean.replace(/期$/, '');
        return;
    }
    if (/^(清晨|日间|白天|正午|黄昏|傍晚|夜晚|深夜|雨雪|雨天|雪天|微光|特殊)$/.test(clean) && !params.time) {
        params.time = clean === '白天' || clean === '正午'
            ? '日间'
            : clean === '傍晚'
                ? '黄昏'
                : clean === '深夜'
                    ? '夜晚'
                    : clean === '雨天' || clean === '雪天'
                        ? '雨雪'
                        : clean === '微光'
                            ? '特殊'
                            : clean;
        return;
    }
    if (/^(D1|D2|D3|D4|common|ai)$/i.test(clean) && !params.era) {
        params.era = clean.toUpperCase() === 'COMMON' ? 'common' : clean.toUpperCase();
        return;
    }
    const isKnownMood = KNOWN_MOODS.has(clean);
    const isKnownOutfit = KNOWN_OUTFITS.has(clean) || /(?:校服|常服|礼服|神装|军装|斗铠|正装|长裙|劲装|黑衣|铠甲|战甲|古风|暗黑)/.test(clean);

    // Ambiguous tokens like "战斗"/"战损" belong to BOTH outfit and mood.
    // In `[登场: 角色, 位, 装, 情]`, posIndex === 2 is the outfit slot!
    if (isKnownMood && isKnownOutfit) {
        if (cmdType === 'outfit' || (cmdType === 'show' && posIndex === 2 && !params.outfit)) {
            params.outfit = clean;
            return;
        }
        if (!params.mood) {
            params.mood = MOOD_SYNONYM_MAP[clean] || clean;
            return;
        }
        if (!params.outfit) {
            params.outfit = clean;
            return;
        }
        return;
    }

    if (isKnownMood) {
        // If an earlier ambiguous token (e.g. "战斗") landed in mood and a pure mood (e.g. "认真") arrives,
        // shift the ambiguous token to outfit and assign this pure mood cleanly!
        if (params.mood && !params.outfit && KNOWN_OUTFITS.has(params.mood)) {
            params.outfit = params.mood;
            params.mood = MOOD_SYNONYM_MAP[clean] || clean;
            return;
        }
        if (!params.mood) {
            params.mood = MOOD_SYNONYM_MAP[clean] || clean;
            return;
        }
        return;
    }
    if (isKnownOutfit && !params.outfit) {
        params.outfit = clean;
        return;
    }
    if (cmdType === 'bg') {
        if (!params.time) params.time = clean;
    } else if (cmdType === 'expr') {
        if (!params.mood) params.mood = MOOD_SYNONYM_MAP[clean] || clean;
    } else if (cmdType === 'outfit') {
        if (!params.outfit) params.outfit = clean;
        else if (!params.stage) params.stage = clean.replace(/期$/, '');
    } else if (cmdType === 'show') {
        if (posIndex === 2 && !params.outfit) params.outfit = clean;
        else if (!params.mood) params.mood = MOOD_SYNONYM_MAP[clean] || clean;
        else if (!params.outfit) params.outfit = clean;
        else if (!params.stage) params.stage = clean.replace(/期$/, '');
    } else if (!params.mood) {
        params.mood = MOOD_SYNONYM_MAP[clean] || clean;
    }
}

function parseParams(rawBody, cmdType = '') {
    const body = String(rawBody || '').trim();
    if (!body) return { primary: '', params: {} };

    // Support both pipe (`|` / `｜`) and comma (`,` / `，` / `;` / `；`) delimiters!
    if (cmdType === 'hide') {
        const names = body.split(/[、,，|｜;；]/).map(s=>s.trim()).filter(s=>s && !/[=＝]/.test(s));
        return { primary:names.join('、'), params:{} };
    }
    const segments = body.split(/[|｜,，;；]/).map((s) => s.trim()).filter(Boolean);
    const params = {};
    let primary = '';

    for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        const eqIdx = seg.search(/[=＝:：]/);
        if (eqIdx > 0) {
            const rawK = seg.slice(0, eqIdx).trim();
            const rawV = seg.slice(eqIdx + 1).trim();
            const k = normalizeKey(rawK);
            if (k && rawV) {
                params[k] = k === 'mood' && MOOD_SYNONYM_MAP[rawV] ? MOOD_SYNONYM_MAP[rawV] : rawV;
                continue;
            }
        }
        if (i === 0 && !primary) {
            primary = seg;
        } else {
            classifyPositionalToken(seg, cmdType, i, params);
        }
    }

    if (params.slot) {
        const mapped = SLOT_MAP[String(params.slot).toLowerCase()] || SLOT_MAP[params.slot];
        if (mapped) params.slot = mapped;
    }
    if (params.artStyle) {
        const mapped = STYLE_MAP[String(params.artStyle).toLowerCase()] || STYLE_MAP[params.artStyle];
        if (mapped) params.artStyle = mapped;
    }
    if (params.era) {
        const u = String(params.era).trim().toUpperCase();
        if (/^D[1-4]$/.test(u)) params.era = u;
        else if (u === 'COMMON') params.era = 'common';
        else if (u === 'AI') params.era = 'ai';
    }
    if (params.isProtagonist !== undefined) {
        params.isProtagonist = parseBool(params.isProtagonist);
    }
    if (params.mirror !== undefined) {
        params.mirror = parseBool(params.mirror);
    }

    return { primary, params };
}

/**
 * Parse a single message text into structured director commands + clean visible narrative text.
 * Also splits narrative into beat segments interleaved with director commands so a future
 * step-by-step VN clicker can advance beat-by-beat, while batch mode applies all commands cleanly.
 */
export function parseDirectorMessage(rawText, { commandsOnly = false, scenes = false, shotsOnly = false } = {}) {
    const text = stripNonProseBlocks(String(rawText || ''), { streaming: true });
    const commands = [];
    const beats = [];

    let lastIndex = 0;
    let pendingCommands = [];

    const tokens = scenes ? DIRECTOR_SCENE_RX : DIRECTOR_TAG_RX;
    tokens.lastIndex = 0;
    let m;
    while ((m = tokens.exec(text)) !== null) {
        const chunkBefore = !commandsOnly && text.slice(lastIndex, m.index).trim();
        if (chunkBefore) {
            if (!shotsOnly || pendingCommands.length) beats.push({
                commands: pendingCommands,
                text: shotsOnly ? '' : chunkBefore,
            });
            pendingCommands = [];
        }
        lastIndex = tokens.lastIndex;
        if (m[3] != null) {
            const value = key => m[3].match(new RegExp('\\b' + key + '\\s*=\\s*["\']([^"\']*)["\']', 'i'))?.[1]?.trim() || '';
            const location = value('location');
            if (location) {
                const cmd = { type:'bg', location, time:value('time') || value('weather'), fromScene:true };
                commands.push(cmd);
                if (!commandsOnly) pendingCommands.push(cmd);
            }
            continue;
        }
        const rawHead = String(m[1] || '').trim();
        const headUpper = rawHead.toUpperCase();
        const type = HEAD_TO_TYPE[rawHead] || HEAD_TO_TYPE[headUpper];
        if (type && (TAG_HEADS.has(rawHead) || TAG_HEADS.has(headUpper))) {
            const { primary, params } = parseParams(m[2] || '', type);
            const cmd = buildCommand(type, primary, params, m[0]);
            if (cmd) {
                commands.push(cmd);
                if (!commandsOnly) pendingCommands.push(cmd);
            }
        }
    }

    if (commandsOnly) return { commands };
    if (shotsOnly) {
        if (pendingCommands.length) beats.push({ commands: pendingCommands, text:'' });
        return { commands, beats };
    }
    const tail = text.slice(lastIndex).replace(TRAILING_PARTIAL_TAG_RX, '').trim();
    if (tail || pendingCommands.length) {
        beats.push({
            commands: pendingCommands,
            text: tail,
        });
    }

    const cleanText = stripDirectorTags(text);
    return {
        commands,
        beats,
        cleanText,
        hasDirectorTags: commands.length > 0,
    };
}

function buildCommand(type, primary, params, raw) {
    switch (type) {
        case 'bg':
            return {
                type: 'bg',
                location: primary || params.location || '',
                view: (params.view || '').slice(0, 32),
                time: params.time || '',
                era: params.era || '',
                filter: params.filter || '',
                raw,
            };
        case 'show':
            if (!primary) return null;
            return {
                type: 'show',
                character: primary,
                slot: params.slot || '',
                mood: params.mood || '',
                outfit: params.outfit || '',
                stage: params.stage || '',
                framing: params.framing || '',
                artStyle: params.artStyle || '',
                isProtagonist: params.isProtagonist === true,
                mirror: params.mirror,
                raw,
            };
        case 'expr':
            if (!primary) return null;
            return {
                type: 'expr',
                character: primary,
                mood: params.mood || '',
                raw,
            };
        case 'outfit':
            if (!primary) return null;
            return {
                type: 'outfit',
                character: primary,
                outfit: params.outfit || '',
                stage: params.stage || '',
                artStyle: params.artStyle || '',
                mood: params.mood || '',
                raw,
            };
        case 'hide':
            if (!primary) return null;
            return {
                type: 'hide',
                character: primary,
                raw,
            };
        case 'clear':
            return { type: 'clear', raw };
        case 'focus':
            if (!primary) return null;
            return { type: 'focus', character: primary, raw };
        case 'fx':
            return { type: 'fx', effect: primary || params.filter || '震动', raw };
        case 'era':
            return { type: 'era', era: primary.toUpperCase() || params.era || '', raw };
        default:
            return null;
    }
}

export function parseDirectorTag(rawTagText) {
    const parsed = parseDirectorMessage(String(rawTagText || ''));
    return parsed.commands[0] || null;
}

export function stripDirectorTags(rawText, options = {}) {
    const streaming = options?.streaming !== false;
    let out = String(rawText || '').replace(DIRECTOR_TAG_RX, '');
    if (streaming) {
        out = out.replace(TRAILING_PARTIAL_TAG_RX, '');
    }
    return out
        .replace(/<p>\s*(?:<br\s*\/?>\s*)*<\/p>/gi, '')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/**
 * Split clean narrative text into VN dialogue pages/beats for click-to-advance reading.
 * Detects explicit speaker prefixes (`小舞：「……」` or `小舞：“……”`) for speaker highlight.
 */
export function splitNarrativePages(cleanText, options = {}) {
    const maxCharsPerPage = options.maxCharsPerPage || 160;
    const text = String(cleanText || '').trim();
    if (!text) return [];

    // Strip common status-bar / XML wrappers so the Gal box stays clean prose.
    const proseOnly = text
        .replace(/<douluo_status>[\s\S]*?<\/douluo_status>/gi, '')
        .replace(/<status_bar>[\s\S]*?<\/status_bar>/gi, '')
        .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
        .replace(/<thought>[\s\S]*?<\/thought>/gi, '')
        .trim();

    if (!proseOnly) return [];

    const paragraphs = proseOnly.split(/\n+/).map((p) => p.trim()).filter(Boolean);
    const pages = [];

    for (const para of paragraphs) {
        const speakerMatch = para.match(/^([^\s「“"：:《》【】\[\]]{1,12})\s*[：:]\s*([「“"].*)$/)
            || para.match(/^([^\s「“"：:《》【】\[\]]{1,12})(?:轻声道|笑道|说道|道|问|冷声道|低声道|柔声道|喝道|惊呼|呢喃)[，,:：]?\s*([「“"].*)$/);
        const speaker = speakerMatch ? speakerMatch[1].trim() : '';

        if (para.length <= maxCharsPerPage) {
            pages.push({ speaker, text: para });
            continue;
        }

        // Split long paragraphs cleanly at sentence endings.
        const sentences = para.match(/[^。！？!?…]+[。！？!?…]*[」”"]?/g) || [para];
        let buf = '';
        for (const s of sentences) {
            if (buf && (buf.length + s.length) > maxCharsPerPage) {
                pages.push({ speaker, text: buf.trim() });
                buf = s;
            } else {
                buf += s;
            }
        }
        if (buf.trim()) {
            pages.push({ speaker, text: buf.trim() });
        }
    }

    return pages;
}
