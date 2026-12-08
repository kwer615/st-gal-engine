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
    '登场', '立绘', '出场', 'CHAR',
    '表情', '神情', 'EXPR',
    '换装', '服装', '穿搭', 'OUTFIT',
    '退场', '离场', 'HIDE',
    '清场', 'CLEAR',
    '特写', '聚焦', 'FOCUS',
    '镜效', '特效', 'FX',
    '纪元', '时代', 'ERA',
]);

const HEAD_TO_TYPE = {
    '背景': 'bg', '场景': 'bg', 'BG': 'bg',
    '登场': 'show', '立绘': 'show', '出场': 'show', 'CHAR': 'show',
    '表情': 'expr', '神情': 'expr', 'EXPR': 'expr',
    '换装': 'outfit', '服装': 'outfit', '穿搭': 'outfit', 'OUTFIT': 'outfit',
    '退场': 'hide', '离场': 'hide', 'HIDE': 'hide',
    '清场': 'clear', 'CLEAR': 'clear',
    '特写': 'focus', '聚焦': 'focus', 'FOCUS': 'focus',
    '镜效': 'fx', '特效': 'fx', 'FX': 'fx',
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

// Matches both [...] and 【...】 director directives.
const DIRECTOR_TAG_RX = /[\[【]\s*(背景|场景|BG|登场|立绘|出场|CHAR|表情|神情|EXPR|换装|服装|穿搭|OUTFIT|退场|离场|HIDE|清场|CLEAR|特写|聚焦|FOCUS|镜效|特效|FX|纪元|时代|ERA)(?:\s*[:：]\s*([^\]】\r\n]*))?\s*[\]】]/gi;

// Streaming guard: strips an incomplete trailing director tag while tokens arrive,
// including bare opening bracket `[`, 1-char prefixes (`[背`, `[登`, `[表`...), or HTML-wrapped tail `<p>[背景:史莱克</p>`.
const TRAILING_PARTIAL_TAG_RX = /[\[【]\s*(?:(?:背景|场景|BG|登场|立绘|出场|CHAR|表情|神情|EXPR|换装|服装|穿搭|OUTFIT|退场|离场|HIDE|清场|CLEAR|特写|聚焦|FOCUS|镜效|特效|FX|纪元|时代|ERA)(?:[:：][^\]】\r\n<]*)?|(?:背|场|登|立|出|表|神|换|服|穿|退|离|清|特|聚|镜|纪|时|b|bg|c|ch|cha|cl|cle|clea|e|ex|exp|er|f|fo|foc|focu|fx|h|hi|hid|o|ou|out|outf|outfi)?)?(?=(?:\s*<\/(?:p|div|span|em|strong|i|b)>|\s*<br\s*\/?>)*\s*$)/i;

function normalizeKey(k) {
    const key = String(k || '').trim().toLowerCase();
    if (['位', '位置', '站位', 'slot', 'pos'].includes(key)) return 'slot';
    if (['情', '表情', '神情', '情绪', 'mood', 'expr'].includes(key)) return 'mood';
    if (['装', '服装', '换装', '衣服', '服饰', '穿搭', 'outfit'].includes(key)) return 'outfit';
    if (['阶', '阶段', '时期', '年龄', '成长', 'stage', 'period'].includes(key)) return 'stage';
    if (['镜', '景别', '构图', 'framing'].includes(key)) return 'framing';
    if (['画风', '风格', 'style'].includes(key)) return 'artStyle';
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

function parseParams(rawBody) {
    const body = String(rawBody || '').trim();
    if (!body) return { primary: '', params: {} };

    const segments = body.split(/[|｜]/).map((s) => s.trim()).filter(Boolean);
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
                params[k] = rawV;
                continue;
            }
        }
        if (i === 0 && !primary) {
            primary = seg;
        } else {
            // Positional shorthand support:
            // e.g. [登场:小舞|左|害羞|校服]
            const slotHit = SLOT_MAP[seg.toLowerCase()] || SLOT_MAP[seg];
            if (slotHit && !params.slot) {
                params.slot = slotHit;
            } else if (/^(半身|七分身|全身)$/.test(seg) && !params.framing) {
                params.framing = seg;
            } else if (/^(幼年|少年|青年|成年|巅峰)$/.test(seg) && !params.stage) {
                params.stage = seg;
            } else if (/^(常服|校服|礼服|古风|军装|战斗|神装|正装|暗黑)$/.test(seg) && !params.outfit) {
                params.outfit = seg;
            } else if (/^(清晨|日间|黄昏|夜晚|雨雪|特殊)$/.test(seg) && !params.time) {
                params.time = seg;
            } else if (/^(D1|D2|D3|D4|common|ai)$/i.test(seg) && !params.era) {
                params.era = seg.toUpperCase() === 'COMMON' ? 'common' : seg.toUpperCase();
            } else if (!params.mood) {
                params.mood = seg;
            }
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
export function parseDirectorMessage(rawText) {
    const text = String(rawText || '');
    const commands = [];
    const beats = [];

    let lastIndex = 0;
    let pendingCommands = [];

    DIRECTOR_TAG_RX.lastIndex = 0;
    let m;
    while ((m = DIRECTOR_TAG_RX.exec(text)) !== null) {
        const chunkBefore = text.slice(lastIndex, m.index).trim();
        if (chunkBefore) {
            beats.push({
                commands: pendingCommands,
                text: chunkBefore,
            });
            pendingCommands = [];
        }

        const rawHead = String(m[1] || '').trim();
        const headUpper = rawHead.toUpperCase();
        const type = HEAD_TO_TYPE[rawHead] || HEAD_TO_TYPE[headUpper];
        if (type && (TAG_HEADS.has(rawHead) || TAG_HEADS.has(headUpper))) {
            const { primary, params } = parseParams(m[2] || '');
            const cmd = buildCommand(type, primary, params, m[0]);
            if (cmd) {
                commands.push(cmd);
                pendingCommands.push(cmd);
            }
        }
        lastIndex = DIRECTOR_TAG_RX.lastIndex;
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
