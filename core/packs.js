/**
 * Lightweight Multi-Pack Registry
 * Supports built-in catalog + any number of external catalog JSON URLs (e.g. GitHub Raw).
 */

function countCatalogSprites(catalog) {
    let total = 0;
    for (const group of Object.values(catalog?.sprites || {})) {
        if (!group || typeof group !== 'object') continue;
        for (const rec of Object.values(group)) {
            total += Array.isArray(rec?.entries) ? rec.entries.length : 0;
        }
    }
    return total;
}

function countCatalogBackgrounds(catalog) {
    let total = 0;
    for (const list of Object.values(catalog?.backgrounds || {})) {
        total += Array.isArray(list) ? list.length : 0;
    }
    return total;
}

export class PackRegistry {
    constructor(builtinCatalog, builtinMeta = {}) {
        this.packs = new Map();
        const id = builtinMeta.id || 'douluo-builtin';
        this.packs.set(id, {
            id,
            name: builtinMeta.name || '斗罗纪元图库',
            builtin: true,
            url: '',
            catalog: builtinCatalog,
            spriteCount: countCatalogSprites(builtinCatalog),
            bgCount: countCatalogBackgrounds(builtinCatalog),
        });
        this.activePackId = id;
    }

    listPacks() {
        return [...this.packs.values()].map((p) => ({
            id: p.id,
            name: p.name,
            builtin: p.builtin,
            url: p.url,
            spriteCount: p.spriteCount,
            bgCount: p.bgCount,
        }));
    }

    getActiveCatalog() {
        const pack = this.packs.get(this.activePackId) || [...this.packs.values()][0];
        return pack?.catalog || null;
    }

    setActivePack(packId) {
        if (!this.packs.has(packId)) return false;
        this.activePackId = packId;
        return true;
    }

    registerPack(packId, catalog, meta = {}) {
        if (!catalog || typeof catalog !== 'object' || (!catalog.sprites && !catalog.backgrounds)) {
            throw new Error('图包 JSON 缺少 sprites 或 backgrounds 字段');
        }
        const id = String(packId || meta.url || `pack-${Date.now()}`).trim();
        const name = String(meta.name || catalog.name || id).trim();
        const rec = {
            id,
            name,
            builtin: Boolean(meta.builtin),
            url: String(meta.url || ''),
            catalog,
            spriteCount: countCatalogSprites(catalog),
            bgCount: countCatalogBackgrounds(catalog),
        };
        this.packs.set(id, rec);
        return rec;
    }

    removePack(packId) {
        const rec = this.packs.get(packId);
        if (!rec || rec.builtin) return false;
        this.packs.delete(packId);
        if (this.activePackId === packId) {
            this.activePackId = [...this.packs.keys()][0] || 'douluo-builtin';
        }
        return true;
    }

    async loadFromUrl(url) {
        const cleanUrl = String(url || '').trim();
        if (!/^https?:\/\//i.test(cleanUrl)) {
            return { ok: false, error: '请输入 http:// 或 https:// 开头的图包 JSON 地址' };
        }
        try {
            const res = await fetch(cleanUrl, { cache: 'no-cache' });
            if (!res.ok) return { ok: false, error: `拉取失败 (HTTP ${res.status})` };
            const catalog = await res.json();
            const slug = cleanUrl.split('/').filter(Boolean).slice(-2).join('/') || `pack-${Date.now()}`;
            const rec = this.registerPack(`ext:${cleanUrl}`, catalog, {
                name: catalog.name || slug,
                url: cleanUrl,
                builtin: false,
            });
            this.activePackId = rec.id;
            return { ok: true, id: rec.id, name: rec.name, spriteCount: rec.spriteCount, bgCount: rec.bgCount };
        } catch (err) {
            return { ok: false, error: String(err?.message || err || '图包解析失败') };
        }
    }
}
