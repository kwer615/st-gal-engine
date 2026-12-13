import { VIEW_LABELS } from './background-views.js';

function viewInstruction(views) {
    if (!views.length) return '';
    return '背景指令统一写成 [背景:剧情中的具体地点|取景=画面类型|时段=日间]。保留真实地名，取景只选最像眼前环境的一项，不造新词，不把类型写进地名。可选取景有' + views.join('、') + '。';
}

function fullPrompt(views) {
    return `<gal_director_protocol>
【舞台调度】只在正文中使用以下指令。每条单独一行，放在对应动作或台词之前，不放进思考、场景标签、对白或状态块。正常写正文，不解释指令。
- 每轮首镜、实际地点改变或时间跳跃时，在对应正文前写一条背景指令。${viewInstruction(views) || '格式为 [背景:具体地点|时段=日间]。'}时段按正文选清晨、日间、黄昏、夜晚或雨雪。提及、回忆、计划与远程通话不切景。
- 首镜和转场先 [清场]，再逐人写 [登场:角色名|位=左|情=平静]，同行者也要重新登场。空镜只写清场。只画镜头内实际在场的人，最多三人，左、中、右不重位。玩家本人另加 |主角=是。只用本轮实际角色名，不照抄示例。
- 同一镜头保留在场者。新人先登场再说话。角色离开时在离开动作前写 [退场:角色名]，多人离开分行写。退场后再次出现须重新登场。旁白提到名字不登场。
- 在场角色变化时用 [表情:角色名|情=微笑] 或 [换装:角色名|装=校服|阶=少年]。按正文选择实际表情、服装和阶段，不确定的项目省略。关键镜头可用 [镜效:震动]。不要把下一幕指令提前堆在开头或本轮结尾。
</gal_director_protocol>`;
}

export const DIRECTOR_PROMPT = fullPrompt(VIEW_LABELS);

// SillyTavern keeps disabled entries in the preset. Only respect the active order.
export function presetAlreadyHasDirectorPrompt(ctx, requireView = false) {
    const { prompts, prompt_order: orders } = ctx?.chatCompletionSettings || {};
    if (!Array.isArray(prompts)) return false;
    const groups = Array.isArray(orders) ? orders : [];
    const order = (groups.find(g => String(g?.character_id) === '100001')
        || groups.find(g => ctx.characterId != null && String(g?.character_id) === String(ctx.characterId))
    )?.order;
    if (groups.length && !Array.isArray(order)) return false;
    return prompts.some(p => {
        if (!p?.content?.trim?.() || p.enabled === false) return false;
        if (requireView && !/取景\s*[=＝:：]/.test(p.content)) return false;
        if (p.identifier !== 'douluo_gal_director_v3' && !/<gal_director_protocol\b/i.test(p.content)) return false;
        return !Array.isArray(order) || order.some(row => row?.identifier === p.identifier && row.enabled !== false);
    });
}

export function directorPromptFor(settings, type = '', opts = {}, presetActive = false, views = VIEW_LABELS, hasView = presetActive) {
    if (!settings?.enabled || !settings.injectDirectorPrompt || type === 'quiet'
        || type === 'impersonate' || opts?.quiet_prompt) return '';
    if (presetActive) return hasView ? '' : viewInstruction(views);
    return fullPrompt(views);
}
