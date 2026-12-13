export const DIRECTOR_PROMPT = `<gal_director_protocol>
【舞台调度】只在正文中使用以下指令。每条单独一行，放在对应动作或台词之前，不放进思考、场景标签、对白或状态块。正常写正文，不解释指令。
- 每轮第一个镜头、实际地点改变或时间跳跃时，先写 [背景:具体地点|时段=日间]。地点写到房间或地标，如「东海学院·一年级教室」，时段选清晨、日间、黄昏、夜晚或雨雪。与正文场景一致，不用下一幕的地点。提及、回忆、计划与远程通话不切景。
- 首镜和转场先 [清场]，再逐人写 [登场:角色名|位=左|情=平静]，同行者也要重新登场。空镜只写清场。只画镜头内实际在场的人，最多三人，左、中、右不重位。玩家本人另加 |主角=是。只用本轮实际角色名，不照抄示例。
- 同一镜头保留在场者。新人先登场再说话。角色离开时在离开动作前写 [退场:角色名]，多人离开分行写。退场后再次出现须重新登场。旁白提到名字不登场。
- 在场角色变化时用 [表情:角色名|情=微笑] 或 [换装:角色名|装=校服|阶=少年]。按正文选择实际表情、服装和阶段，不确定的项目省略。关键镜头可用 [镜效:震动]。不要把下一幕指令提前堆在开头或本轮结尾。
</gal_director_protocol>`;

// SillyTavern keeps disabled entries in the preset. Only respect the active order.
export function presetAlreadyHasDirectorPrompt(ctx) {
    const { prompts, prompt_order: orders } = ctx?.chatCompletionSettings || {};
    if (!Array.isArray(prompts)) return false;
    const groups = Array.isArray(orders) ? orders : [];
    const order = (groups.find(g => String(g?.character_id) === '100001')
        || groups.find(g => ctx.characterId != null && String(g?.character_id) === String(ctx.characterId))
    )?.order;
    if (groups.length && !Array.isArray(order)) return false;
    return prompts.some(p => {
        if (!p?.content?.trim?.() || p.enabled === false) return false;
        if (p.identifier !== 'douluo_gal_director_v3' && !/<gal_director_protocol\b/i.test(p.content)) return false;
        return !Array.isArray(order) || order.some(row => row?.identifier === p.identifier && row.enabled !== false);
    });
}

export function directorPromptFor(settings, type = '', opts = {}, presetActive = false) {
    if (!settings?.enabled || !settings.injectDirectorPrompt || type === 'quiet'
        || type === 'impersonate' || opts?.quiet_prompt || presetActive) return '';
    return DIRECTOR_PROMPT;
}
