// Hold the search node for the life of the drawer, including IME composition.
export function bindSearch(input, render) {
    let composing = false;
    let previous, framePending = false;
    const view = input.ownerDocument?.defaultView;
    function refresh() {
        const value = input.value.trim().toLowerCase();
        if (value === previous) return;
        previous = value;
        render(value);
    }
    function queue() {
        if (!view?.requestAnimationFrame) return refresh();
        if (framePending) return;
        framePending = true;
        view.requestAnimationFrame(() => {
            framePending = false;
            if (input.isConnected && !composing) refresh();
        });
    }
    input.addEventListener('compositionstart', () => { composing = true; });
    input.addEventListener('compositionend', () => { composing = false; queue(); });
    input.addEventListener('input', e => { if (!composing && !e.isComposing) queue(); });
    input.addEventListener('keydown', e => e.stopPropagation());
    refresh();
}

export function wardrobeNames(matcher, era, catalog, active, query) {
    const names = new Set();
    const canonical = raw => matcher?.resolveCharacterPool?.(raw, era)?.record?.name;
    if (!query) {
        for (const n of active) names.add(canonical(n) || n);
        return [...names];
    }
    const key = s => String(s || '').toLowerCase().replace(/\s+/g,'');
    const q = key(query);
    // Calling the host's relationship resolver on every incomplete word can
    // deserialize a full save. Only resolve names/aliases known to this drawer.
    for (const { name } of catalog) if (key(name) === q) names.add(canonical(name) || name);
    for (const { name } of catalog) if (key(name).includes(q)) names.add(name);
    for (const aliases of [matcher?.customAliases, matcher?.catalog?.aliases]) {
        for (const alias of Object.keys(aliases || {})) {
            if (!key(alias).includes(q)) continue;
            const name = canonical(alias);
            if (name) names.add(name);
        }
    }
    return [...names];
}

// A single large preview and one editor, shared by all slots. The caller owns
// storage and stage state. Only the selected image needs decoding.
export function spriteEditorHtml(cfg, chars, moodMeta, player, escape) {
    const groups = [
        ['基础', [['mood:neutral','默认立绘']]],
        ['年龄', [['age:child','幼年'],['age:youth','青年'],['age:prime','巅峰']]],
        ['表情', Object.entries(moodMeta).filter(([k]) => k !== 'neutral')
            .map(([k,v]) => ['mood:'+k, v.label.split(' / ')[0]])],
    ];
    const options = (values, value) => values.map(([k,label]) =>
        `<option value="${escape(k)}"${k===value?' selected':''}>${escape(label)}</option>`).join('');
    return `<div class="dl-portrait">
        <div class="dl-portrait-top"><strong>${escape(player)} · 主角立绘</strong>
            <label><input type="checkbox" data-us-enabled${cfg.enabled?' checked':''}> 舞台显示</label></div>
        <div class="dl-portrait-layout">
            <div class="dl-portrait-preview">
                <img data-us-preview decoding="async" alt="" hidden>
                <span data-us-empty>未设置图片</span>
                <small data-us-caption></small>
            </div>
            <div class="dl-portrait-groups">
                ${groups.map(([title,slots])=>`<div><strong>${title}</strong><div class="dl-portrait-choices">
                    ${slots.map(([key,label])=>`<button type="button" class="dl-gal-us-mini-btn" data-us-slot="${escape(key)}">${escape(label)}</button>`).join('')}
                </div></div>`).join('')}
            </div>
        </div>
        <section class="dl-portrait-tools">
            <div class="dl-portrait-actions">
                <strong data-us-name></strong>
                <button type="button" class="dl-gal-us-mini-btn" data-us-upload>上传图片</button>
                <button type="button" class="dl-gal-us-mini-btn" data-us-clear>清除</button>
            </div>
            <div class="dl-portrait-actions">
                <input class="dl-gal-us-input" type="url" data-us-url placeholder="或粘贴图片链接" aria-label="图片链接" autocomplete="off">
                <button type="button" class="dl-gal-us-mini-btn" data-us-apply>应用链接</button>
            </div>
            <div class="dl-gal-us-hint" role="status" data-us-batch-status></div>
        </section>
        <div class="dl-portrait-actions">
            <label>立绘来源<select class="dl-gal-us-select" data-us-mode>${options([['auto','自动匹配'],['custom','仅自定义'],['proxy','仅角色模板']],cfg.mode)}</select></label>
            <label>景别<select class="dl-gal-us-select" data-us-framing>${options(['半身','七分身','全身'].map(x=>[x,x]),cfg.framing)}</select></label>
        </div>
        <label>角色模板<select class="dl-gal-us-select" data-us-proxy>${options([['','不借用角色立绘'],...chars.map(c=>[c.name,c.name+' · '+c.bucket])],cfg.proxyCharacter)}</select></label>
        <div class="dl-portrait-actions">
            <button type="button" class="dl-gal-us-mini-btn" data-us-batch-upload>批量导入</button>
            <button type="button" class="dl-gal-us-mini-btn" data-us-copy-prompt>复制绘图提示词</button>
        </div>
        <div class="dl-gal-us-hint">自动匹配优先使用对应表情，其次是年龄图和默认图。批量导入按文件名分配，如「幼年.png」「开心.webp」。本地图保存在当前浏览器。</div>
        <input type="file" accept="image/png,image/webp,image/jpeg,image/avif" hidden data-us-file-input>
        <input type="file" accept="image/png,image/webp,image/jpeg,image/avif" multiple hidden data-us-batch-input>
    </div>`;
}

export function bindSpriteEditor(panel, editor) {
    const el = name => panel.querySelector('[data-us-'+name+']');
    const slots = Array.from(panel.querySelectorAll('[data-us-slot]'));
    const img = el('preview'), empty = el('empty'), url = el('url'), status = el('batch-status');
    let current, busy = false;
    function show(key) {
        const slot = slots.find(x => x.dataset.usSlot === key) || slots[0];
        current = slot.dataset.usSlot;
        editor.selected(current);
        for (const node of slots) {
            node.setAttribute('aria-pressed', String(node === slot));
            node.classList.toggle('has-image', !!editor.value(node.dataset.usSlot));
        }
        const src = editor.value(current);
        const local = src.startsWith('blob:');
        el('name').textContent = slot.textContent;
        el('caption').textContent = slot.textContent + (!src ? '' : local ? ' · 本地' : ' · 链接');
        for (const attr of ['url','upload','clear']) el(attr).setAttribute('data-us-'+attr, current);
        url.value = local ? '' : src;
        el('clear').disabled = !src;
        el('upload').textContent = src ? '替换图片' : '上传图片';
        empty.textContent = src ? '正在加载…' : '未设置图片';
        img.hidden = true;
        empty.hidden = false;
        if (src) {
            img.onload = () => { img.hidden = false; empty.hidden = true; };
            img.onerror = () => { empty.textContent = '图片无法显示'; };
            img.src = src;
        } else { img.onload = img.onerror = null; img.removeAttribute('src'); }
        status.textContent = '';
    }
    async function run(action) {
        if (busy) return;
        busy = true;
        panel.setAttribute('aria-busy','true');
        status.textContent = '正在保存…';
        try {
            const message = await action();
            editor.commit();
            show(current);
            status.textContent = message;
        } catch (e) { status.textContent = e.message || '保存失败，原图已保留'; }
        finally { busy = false; panel.removeAttribute('aria-busy'); }
    }
    slots.forEach(s => s.addEventListener('click', () => { if (!busy) show(s.dataset.usSlot); }));
    el('enabled').onchange = e => editor.change('enabled',e.target.checked);
    for (const [id,key] of [['mode','mode'],['framing','framing'],['proxy','proxyCharacter']]) {
        el(id).onchange = e => editor.change(key,e.target.value);
    }
    const input = el('file-input'), batch = el('batch-input');
    const checkImage = async src => {
        const probe = panel.ownerDocument.createElement('img');
        probe.src = src;
        try { await probe.decode(); } catch { throw Error('图片无法读取，已保留原图'); }
    };
    const saveFile = async (key, file) => {
        if (!/^image\/(?:png|webp|jpeg|avif)$/i.test(file.type)) throw Error('请选择 PNG、WebP、JPEG 或 AVIF 图片');
        const blob = URL.createObjectURL(file);
        try { await checkImage(blob); await editor.save(key, file, blob); }
        catch (e) { URL.revokeObjectURL(blob); throw e; }
    };
    el('upload').onclick = () => { if (!busy) input.click(); };
    input.onchange = () => {
        const file = input.files?.[0], key = current;
        input.value = '';
        if (file) run(async () => { await saveFile(key,file); return '已保存本地图'; });
    };
    el('clear').onclick = () => run(async () => { await editor.save(current,null,''); return '已清除当前图片'; });
    el('apply').onclick = () => run(async () => {
        const src = url.value.trim();
        if (!/^https?:\/\//i.test(src)) throw Error('请填写 http 或 https 图片链接');
        await checkImage(src);
        await editor.save(current, null, src);
        return '图片链接已保存';
    });
    url.onkeydown = e => {
        if (!e.isComposing && e.key === 'Enter') { e.preventDefault(); el('apply').click(); }
    };
    el('batch-upload').onclick = () => { if (!busy) batch.click(); };
    batch.onchange = () => {
        const files = Array.from(batch.files || []);
        batch.value = '';
        if (files.length) run(async () => {
            const done = new Set();
            for (const file of files) {
                const dest = editor.recognize(file.name);
                if (!dest || done.has(dest) || !slots.some(s=>s.dataset.usSlot===dest)) continue;
                try { await saveFile(dest,file); done.add(dest); } catch {}
            }
            if (done.size) current = [...done][0];
            return '已导入 '+done.size+' 张，跳过 '+(files.length-done.size)+' 张（未识别、重复或保存失败）';
        });
    };
    show(editor.initial);
    return () => { if (!busy && panel.isConnected) show(current); };
}
