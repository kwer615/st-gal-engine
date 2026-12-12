import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseDirectorMessage, stripDirectorTags, splitNarrativePages } from '../core/protocol.js';
import { AssetMatcher } from '../core/matcher.js';
import { GalStageState } from '../core/state.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXT_ROOT = path.resolve(__dirname, '..');

const manifest = JSON.parse(fs.readFileSync(path.join(EXT_ROOT, 'manifest.json'), 'utf8'));
const catalog = JSON.parse(fs.readFileSync(path.join(EXT_ROOT, 'data/catalog.json'), 'utf8'));

test('manifest.json conforms to SillyTavern extension contract', () => {
    assert.equal(typeof manifest.display_name, 'string');
    assert.ok(manifest.display_name.length > 0);
    assert.equal(manifest.js, 'index.js');
    assert.equal(manifest.css, 'style.css');
    assert.equal(manifest.requires, undefined, 'must not use deprecated requires field');
    assert.equal(manifest.optional, undefined, 'must not use deprecated optional field');
    assert.ok(fs.existsSync(path.join(EXT_ROOT, manifest.js)));
    assert.ok(fs.existsSync(path.join(EXT_ROOT, manifest.css)));
});

test('catalog.json contains full 1105 pre-classified sprites and 312 backgrounds', () => {
    assert.equal(catalog.stats.totalSprites, 1105);
    assert.equal(catalog.stats.totalCharacters, 173);
    assert.equal(catalog.stats.totalBackgrounds, 312);
    assert.equal(catalog.npcFallbacks.length, 16);

    // Every sprite entry must have all 7 classification dimensions populated
    for (const [era, group] of Object.entries(catalog.sprites)) {
        for (const [charName, record] of Object.entries(group)) {
            assert.ok(record.entries.length > 0, `${era}/${charName} has entries`);
            for (const entry of record.entries) {
                assert.ok(entry.file && entry.path, `${era}/${charName} file/path`);
                assert.ok(entry.path.startsWith('sp/'), `sprite path must use real sp/ prefix: ${entry.path}`);
                assert.ok(['幼年', '少年', '青年', '成年', '巅峰'].includes(entry.ageStage), `valid ageStage for ${entry.file}`);
                assert.ok(Array.isArray(entry.outfits) && entry.outfits.length > 0, `outfits for ${entry.file}`);
                assert.ok(Array.isArray(entry.moods) && entry.moods.length > 0, `moods for ${entry.file}`);
                assert.ok(['半身', '七分身', '全身'].includes(entry.framing), `framing for ${entry.file}`);
                assert.ok(['left', 'front', 'right'].includes(entry.facing), `facing for ${entry.file}`);
                assert.ok(['standard', 'comic'].includes(entry.artStyle), `artStyle for ${entry.file}`);
            }
        }
    }
    for (const [era, list] of Object.entries(catalog.backgrounds)) {
        for (const bg of list) {
            assert.ok(bg.path.startsWith('bg/'), `bg path must use real bg/ prefix (${era}): ${bg.path}`);
        }
    }
    // Generic words must NEVER be aliases that falsely hijack normal prose
    for (const dangerous of ['大师', '教皇', '胖子', '疯子', '蓝', '小三']) {
        assert.equal(catalog.aliases[dangerous], undefined, `dangerous generic alias must be removed: ${dangerous}`);
    }
});

test('protocol parser handles fullwidth/halfwidth tags, streaming tail strip, and dialogue paging', () => {
    const raw = `
[背景:史莱克学院正门|时段=黄昏|纪元=D1]
【登场：小舞｜位=左｜情=害羞｜装=礼服｜阶=青年】
[换装:唐三|装=海神神装]
小舞：「快看，夕阳照过来了。」
[登场:宁荣荣|位=右`;

    const parsed = parseDirectorMessage(raw);
    assert.equal(parsed.commands.length, 3);
    assert.equal(parsed.commands[0].type, 'bg');
    assert.equal(parsed.commands[0].location, '史莱克学院正门');
    assert.equal(parsed.commands[0].time, '黄昏');
    assert.equal(parsed.commands[1].type, 'show');
    assert.equal(parsed.commands[1].character, '小舞');
    assert.equal(parsed.commands[1].slot, 'left');
    assert.equal(parsed.commands[1].mood, '害羞');
    assert.equal(parsed.commands[1].outfit, '礼服');
    assert.equal(parsed.commands[2].type, 'outfit');
    assert.equal(parsed.commands[2].outfit, '海神神装');

    // Streaming partial-tag scrubbing (bare `[`, 1-char prefix `[背`, HTML-wrapped `<p>[背景:史莱克</p>`)
    assert.equal(stripDirectorTags('你好世界[', { streaming: true }), '你好世界');
    assert.equal(stripDirectorTags('你好世界[背', { streaming: true }), '你好世界');
    assert.equal(stripDirectorTags('<p>小舞笑了笑。</p><p>[背景:史莱克学院</p>', { streaming: true }), '<p>小舞笑了笑。</p>');
    assert.equal(stripDirectorTags('<p>[登场:小舞|位=中|情=微笑]</p><p>【小舞】{早安！}</p>', { streaming: true }), '<p>【小舞】{早安！}</p>');

    assert.equal(parsed.cleanText, '小舞：「快看，夕阳照过来了。」');
    assert.equal(stripDirectorTags(raw), '小舞：「快看，夕阳照过来了。」');

    const pages = splitNarrativePages(parsed.cleanText);
    assert.equal(pages.length, 1);
    assert.equal(pages[0].speaker, '小舞');
});

test('matcher performs deterministic outfit/stage/mood matching and never blindly guesses unknown NPCs', () => {
    const matcher = new AssetMatcher(catalog);

    // 1) Unknown NPC strictly skipped when allowNpcFallback is false
    const unknown = matcher.matchSprite({ character: '路人甲铁匠', era: 'D1', allowNpcFallback: false });
    assert.equal(unknown.matched, false);

    // 2) Outfit switching for 小舞 (校服 vs 礼服) resolves to distinct classified sprites
    const school = matcher.matchSprite({ character: '小舞', era: 'D1', outfit: '校服', stage: '少年', mood: '开心' });
    const gown = matcher.matchSprite({ character: '小舞', era: 'D1', outfit: '礼服', stage: '青年', mood: '微笑' });
    assert.equal(school.matched, true);
    assert.equal(gown.matched, true);
    assert.ok(school.entry.outfits.includes('校服'));
    assert.ok(gown.entry.outfits.includes('礼服'));
    assert.notEqual(school.entry.file, gown.entry.file);

    // 3) Direct period naming works for multi-sprite characters (e.g. 霍雨浩 外院新生绿校服 vs 情绪之神)
    const hyhSchool = matcher.matchSprite({ character: '霍雨浩', era: 'D2', outfit: '外院新生绿校服' });
    const hyhGod = matcher.matchSprite({ character: '霍雨浩', era: 'D2', outfit: '神装', stage: '巅峰' });
    assert.equal(hyhSchool.matched, true);
    assert.equal(hyhGod.matched, true);
    assert.match(hyhSchool.entry.period, /外院新生绿校服/);
    assert.match(hyhGod.entry.period, /情绪之神/);

    // 4) Strict era background scoping & no random jump on unmatched location
    const d1Bg = matcher.matchBackground({ location: '史莱克', time: '夜晚', era: 'D1' });
    assert.equal(d1Bg.matched, true);
    assert.ok(['D1', 'common'].includes(d1Bg.entry.era));

    const bogusBg = matcher.matchBackground({ location: '不存在的赛博朋克火星基地', era: 'D1' });
    assert.equal(bogusBg.matched, false);
});

test('state machine enforces protagonist default OFF + live toggle and outfit persistence across turns', () => {
    const matcher = new AssetMatcher(catalog);
    const state = new GalStageState(matcher, {
        era: 'D1',
        protagonistNames: ['唐三'],
    });

    // Default MUST be OFF
    assert.equal(state.settings.showProtagonistSprite, false);

    // Turn 1: protagonist + 小舞 enter
    state.applyMessage(`
[背景:史莱克学院|时段=日间]
[登场:唐三|位=左|装=校服|主角=是]
[登场:小舞|位=右|装=校服|情=开心]
小舞：「三哥早安！」
`);

    let snap = state.getSnapshot();
    assert.equal(snap.slots.left, null, 'protagonist must stay hidden when toggle is OFF');
    assert.equal(snap.hasHiddenProtagonist, true, 'protagonist is buffered for instant reveal');
    assert.equal(snap.slots.right?.character, '小舞');

    // Manual toggle ON reveals protagonist immediately without regeneration
    state.updateSettings({ showProtagonistSprite: true });
    snap = state.getSnapshot();
    assert.equal(snap.slots.left?.character, '唐三');
    assert.equal(snap.slots.right?.character, '小舞');

    // Manual toggle OFF hides protagonist immediately again
    state.updateSettings({ showProtagonistSprite: false });
    snap = state.getSnapshot();
    assert.equal(snap.slots.left, null);
    assert.equal(snap.hasHiddenProtagonist, true);

    // Turn 2: [换装] persists into Turn 3 [表情] without re-specifying outfit
    state.applyMessage('[换装:小舞|装=礼服|阶=青年]');
    const afterOutfitFile = state.getSnapshot().slots.right?.match?.entry;
    assert.ok(afterOutfitFile?.outfits.includes('礼服'));

    state.applyMessage('[表情:小舞|情=害羞]\n小舞：「别看啦……」');
    const afterExprFile = state.getSnapshot().slots.right?.match?.entry;
    assert.ok(afterExprFile?.outfits.includes('礼服'), 'outfit must persist across subsequent expression turns');
});

test('cross-era character recognition & multi-pack hot-swapping', () => {
    const matcher = new AssetMatcher(catalog);

    // 1) D1 character (比比东) MUST still resolve when scope preference is D4 or auto
    const bbdInD4 = matcher.matchSprite({ character: '比比东', era: 'D4', mood: '生气' });
    assert.equal(bbdInD4.matched, true, 'D1 character brought into D4 must still match');
    assert.equal(bbdInD4.character, '比比东');

    // 2) D3 character (古月娜) MUST still resolve when scope preference is D1
    const gynInD1 = matcher.matchSprite({ character: '古月娜', era: 'D1', mood: '微笑' });
    assert.equal(gynInD1.matched, true, 'D3 character brought into D1 must still match');
    assert.equal(gynInD1.character, '古月娜');

    // 3) Cross-era outfit on multi-era character (唐三 海神神装 requested while in D1)
    const tsCross = matcher.matchSprite({ character: '唐三', era: 'D1', outfit: '神装' });
    assert.equal(tsCross.matched, true);
    assert.ok(tsCross.entry.outfits.includes('神装'), 'cross-era outfit request must find神装 across scopes');

    // 4) Hot-swap to a completely non-Douluo generic pack
    const customPack = {
        packId: 'campus-demo',
        packName: '原创校园演示图包',
        cdnBases: ['https://example.com/campus/'],
        aliases: { '小樱': '林樱' },
        sprites: {
            campus: {
                '林樱': {
                    name: '林樱',
                    availableOutfits: ['校服', '常服'],
                    availableStages: ['少年'],
                    availablePeriods: ['春季校服'],
                    entries: [
                        { file: 'sakura_school.png', path: 'sprites/sakura_school.png', period: '春季校服', ageStage: '少年', outfits: ['校服'], moods: ['微笑'], framing: '半身', facing: 'front', artStyle: 'standard', desc: '微笑' },
                    ],
                },
            },
        },
        backgrounds: {
            common: [
                { id: 'classroom', file: 'classroom.jpg', path: 'bg/classroom.jpg', era: 'common', space: '室内', location: '教室', timeRaw: '日间', timeBucket: '日间', keywords: ['教室', '学校'], desc: '教室_日间' },
            ],
        },
    };
    matcher.setCatalog(customPack);
    assert.equal(matcher.packMeta.id, 'campus-demo');
    assert.deepEqual(matcher.getScopes(), ['campus']);
    const campusChar = matcher.matchSprite({ character: '小樱', outfit: '校服' });
    assert.equal(campusChar.matched, true);
    assert.equal(campusChar.urls[0], 'https://example.com/campus/sprites/sakura_school.png');
    const campusBg = matcher.matchBackground({ location: '教室', time: '日间' });
    assert.equal(campusBg.matched, true);
    assert.equal(campusBg.urls[0], 'https://example.com/campus/bg/classroom.jpg');
});

test('facing auto-mirror keeps left/right characters looking inward', () => {
    const matcher = new AssetMatcher(catalog);
    const leftChar = catalog.sprites.D1['小舞'].entries.find((e) => e.facing === 'left');
    const rightChar = catalog.sprites.D1['小舞'].entries.find((e) => e.facing === 'right');
    if (leftChar) {
        const res = matcher.matchSprite({ character: '小舞', era: 'D1', slot: 'left', exactFile: leftChar.file });
        assert.equal(res.autoMirror, true, 'left-facing sprite in left slot must auto-mirror inward');
    }
    if (rightChar) {
        const res = matcher.matchSprite({ character: '小舞', era: 'D1', slot: 'right', exactFile: rightChar.file });
        assert.equal(res.autoMirror, true, 'right-facing sprite in right slot must auto-mirror inward');
    }
});

import { PackRegistry } from '../core/packs.js';
import { createAssetsBridge } from '../core/assets-bridge.js';
import { compareVersions, parseGitHubRepo, detectExtensionNameFromUrl } from '../core/updater.js';

test('updater version comparison, GitHub repo parser & extension name detector work', () => {
    assert.equal(compareVersions('1.2.0', '1.1.0'), 1);
    assert.equal(compareVersions('1.2.0', '1.2.0'), 0);
    assert.equal(compareVersions('1.2.0', '1.3.0'), -1);
    assert.deepEqual(parseGitHubRepo('https://github.com/kwer615/st-gal-engine'), {
        owner: 'kwer615',
        repo: 'st-gal-engine',
    });
    assert.equal(
        detectExtensionNameFromUrl('http://127.0.0.1:8000/scripts/extensions/third-party/douluo-gal-engine/index.js'),
        'third-party/douluo-gal-engine'
    );
});

test('assetsBridge connects 7D matcher + directorState + protagonist default OFF + fallback bg', () => {
    const registry = new PackRegistry(catalog);
    const matcher = new AssetMatcher(registry.getActiveCatalog());
    const state = new GalStageState(matcher, { era: 'D1' });
    const bridge = createAssetsBridge({ matcher, state, registry });

    // Non-empty background fallback even when location is empty (prevents empty black stage!)
    const defBg = bridge.resolveBackground({ era: 'D1', location: '', allowEraDefault: true });
    assert.ok(defBg && defBg.url, 'must provide a real default era backdrop so stage is never blank');

    // Director [背景] overrides narrative fallback
    state.applyMessage('[背景:史莱克学院|时段=夜晚]\n[登场:小舞|位=右|装=校服|情=开心]');
    const dirBg = bridge.resolveBackground({ era: 'D1', location: '' });
    assert.ok(dirBg && dirBg.url);
    assert.match(dirBg.label, /史莱克/);

    // Sprite matching honors director wardrobe + mood + facing auto-mirror
    const xw = bridge.resolveSprite({ name: '小舞', era: 'D1', emotion: '害羞', facingHint: 'left' });
    assert.ok(xw && xw.url, '小舞 must resolve through 7D matcher');
    assert.equal(xw.canonicalName, '小舞');

    // Protagonist sprite defaults OFF in core/stage.js
    const stageSrc = fs.readFileSync(path.join(EXT_ROOT, 'core/stage.js'), 'utf8');
    assert.match(stageSrc, /function getDefaultUserSpriteConfig\(\)[\s\S]*?enabled:\s*false,/);
    assert.match(stageSrc, /enabled:\s*parsed\.enabled === true,/);
    assert.match(stageSrc, /dge_launcher_pos_v1/, 'draggable floating launcher must persist position');
    assert.match(stageSrc, /data-gal-wardrobe/, 'wardrobe icon must exist in top-right toolbar');
    assert.match(stageSrc, /data-gal-settings/, 'settings & updater icon must exist in top-right toolbar');
});

test('fixed Gal release follows Git revisions and rejects a fork or a different branch', async (t) => {
    const {checkRemoteUpdate, pullVerifiedUpdate} = await import('../core/updater.js');
    const repo = {remoteUrl:'https://github.com/kwer615/st-gal-engine',currentBranchName:'main',currentCommitHash:'abcdef',isUpToDate:false};
    const pulls=[];
    t.mock.method(globalThis,'fetch',async(url,opts)=>{
        const body=JSON.parse(opts.body);
        assert.equal(body.extensionName,'st-gal-engine');
        if (!body.global) return new Response('',{status:404});
        if (url==='/api/extensions/version') return Response.json(repo);
        assert.equal(url,'/api/extensions/update');
        pulls.push(body.global);
        return Response.json({isUpToDate:false});
    });
    const update=await checkRemoteUpdate();
    assert.equal(update.hasUpdate,true);
    assert.equal(update.localVersion,update.remoteVersion);
    assert.ok((await pullVerifiedUpdate(update)).ok);
    repo.isUpToDate=true;
    assert.equal((await checkRemoteUpdate()).hasUpdate,false);
    repo.isUpToDate=false;
    repo.currentBranchName='experiment';
    assert.equal((await checkRemoteUpdate()).ok,false);
    repo.currentBranchName='main';
    repo.remoteUrl='https://github.com/another/st-gal-engine';
    assert.equal((await checkRemoteUpdate()).ok,false);
    assert.deepEqual(pulls,[true]);
});

test('real ES module entry point import & export contract (index.js -> adapters/sillytavern.js -> core/stage.js)', async () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(EXT_ROOT, 'manifest.json'), 'utf8'));
    assert.equal(manifest.version,'1.0','fixed public version');

    const entryMod = await import('../index.js');
    assert.equal(typeof entryMod.bootstrap, 'function', 'index.js must export bootstrap()');

    const adapterMod = await import('../adapters/sillytavern.js');
    assert.equal(typeof adapterMod.mountSillyTavernAdapter, 'function', 'adapters/sillytavern.js must export mountSillyTavernAdapter');
    assert.equal(typeof adapterMod.mountSillyTavernExtension, 'function', 'adapters/sillytavern.js must export mountSillyTavernExtension');
    assert.equal(adapterMod.mountSillyTavernAdapter, adapterMod.mountSillyTavernExtension);

    const stageMod = await import('../core/stage.js');
    assert.equal(typeof stageMod.mountGalStage, 'function', 'core/stage.js must export mountGalStage');
    assert.equal(typeof stageMod.DouluoGalStage?.mount, 'function', 'core/stage.js must export DouluoGalStage.mount');

    // Verify findMentionedCharacters returns { name, matchedToken, pos } objects expected by core/stage.js
    const matcher = new AssetMatcher(catalog);
    const directorState = new GalStageState(matcher, { era: 'D1' });
    const bridge = createAssetsBridge({ matcher, directorState });
    const hits = bridge.findMentionedCharacters('小舞轻轻一笑，身旁的古月娜微微颔首', 'D1');
    assert.ok(hits.length >= 2, 'must detect both same-era and cross-era character mentions');
    assert.equal(typeof hits[0].name, 'string');
    assert.equal(typeof hits[0].matchedToken, 'string');
    assert.equal(typeof hits[0].pos, 'number');
});

test('zero Tavern Helper / JS-Slash-Runner coupling in executable plugin code', () => {
    const filesToCheck = [
        'index.js',
        'adapters/sillytavern.js',
        'core/protocol.js',
        'core/matcher.js',
        'core/state.js',
        'core/packs.js',
        'core/updater.js',
        'core/assets-bridge.js',
        'core/stage.js',
        'core/renderer.js',
    ];
    for (const rel of filesToCheck) {
        const raw = fs.readFileSync(path.join(EXT_ROOT, rel), 'utf8');
        const codeOnly = raw
            .replace(/\/\*[\s\S]*?\*\//g, '')
            .replace(/\/\/[^\n]*/g, '');
        assert.doesNotMatch(codeOnly, /TavernHelper|tavern_helper|JS-Slash-Runner|triggerSlash/i, `${rel} must have zero Tavern Helper dependency`);
    }
});

test('v1.0.2 regressions: CSS leak filter, FX tags, BG semantics, non-destructive bubble DOM, and stage integrity', async () => {
    const protoMod = await import('../core/protocol.js');
    const stageSrc = fs.readFileSync(path.join(EXT_ROOT, 'core/stage.js'), 'utf8');
    const adapterSrc = fs.readFileSync(path.join(EXT_ROOT, 'adapters/sillytavern.js'), 'utf8');

    // 1. Escaped <style>, fenced CSS, and raw CSS blocks never leak into beats
    const dirty = '&lt;style&gt;\n.dl-box { background: rgba(0,0,0,.5); color: #fff; }\n&lt;/style&gt;\n\n古月微微颔首：「走吧。」\n```css\n.foo { display: flex; }\n```';
    const clean = protoMod.stripNonProseBlocks(dirty);
    assert.ok(!clean.includes('.dl-box') && !clean.includes('.foo') && clean.includes('古月微微颔首'), 'stripNonProseBlocks must remove CSS leaks');
    assert.equal(protoMod.isCodeOrCssNoise('.dl-card { border-radius: 12px; display: flex; }'), true);
    assert.equal(protoMod.isCodeOrCssNoise('古月轻声道：「我们出发吧。」'), false);

    // 2. Director FX + BG semantic matching
    const matcher = new AssetMatcher(catalog);
    const directorState = new GalStageState(matcher, { era: 'D3' });
    const parsed = protoMod.parseDirectorMessage('[背景:史莱克学院宿舍·夜][人物:古月|开心|中][镜效:震动]');
    assert.equal(parsed.commands.length, 3);
    assert.equal(parsed.commands[2].type, 'fx');
    const snap = directorState.applyMessage('[背景:史莱克学院宿舍·夜][人物:古月|开心|中][镜效:震动]');
    assert.equal(snap.effectSeq, 1);
    assert.equal(snap.lastEffect, '震动');
    assert.ok(snap.background && snap.background.match?.matched && snap.background.match.urls?.length > 0, 'semantic dorm BG must resolve');

    const scifiBg = matcher.matchBackground({ location: '星际战舰舰桥', era: 'D4', text: '全息星图与太空舱室' });
    assert.ok(scifiBg && scifiBg.matched && scifiBg.urls?.length > 0, 'cross-era sci-fi BG must resolve');

    // 3. Stage & adapter integrity
    assert.ok(!stageSrc.includes('attachImgWithFallback('), 'stage.js must not call undeclared attachImgWithFallback');
    assert.match(stageSrc, /dl-gal-fx-shake/, 'stage.js must render FX CSS effects');
    assert.match(stageSrc, /function triggerStageEffect/, 'stage.js must implement triggerStageEffect');
    assert.match(stageSrc, /pendingNewTurnBaselineIndex/, 'stage.js must track pending new turn baseline index');
    assert.doesNotMatch(stageSrc, /data-gal-user-sprite/, 'topbar must not have separate protagonist sprite icon');
    assert.match(stageSrc, /data-s-tab="protagonist"/, 'settings drawer must include protagonist sprite tab');

    assert.match(adapterSrc, /createTreeWalker/, 'cleanVisibleChatTags must use non-destructive TreeWalker');
    assert.doesNotMatch(adapterSrc, /function cleanVisibleChatTags[\s\S]{0,1200}innerHTML\s*=/, 'cleanVisibleChatTags must not destroy bubble event listeners via innerHTML');
    assert.match(adapterSrc, /presetAlreadyHasDirectorPrompt/, 'adapter must deduplicate director prompt when v3.0 preset is active');

    // 4. Regression for v1.0.3: <Thought> mentioning `<style>` must NEVER eat `</Thought>` and wipe the real prose!
    const { DouluoGalStage } = await import('../core/stage.js');
    const trickyRealTurn = [
        '<Thought>',
        '【1. 场景与样式规划】紧接 <douluo_scene /> 后放置一个 `<style>` 块，定义 `.dl-ice-seal` 与 `.dl-last-words` 花字。',
        '</Thought>',
        '<douluo_scene time="联邦历待定（地球序幕·傍晚）" location="地球·出租屋与街口斑马线" weather="晚风微凉" stage="地球序幕·大运绝响" />',
        '<style>',
        '.dl-ice-seal { background: linear-gradient(90deg, #93c5fd, #fff); -webkit-background-clip: text; -webkit-text-fill-color: transparent; }',
        '.dl-last-words { color: #cbd5e1; text-shadow: 0 2px 6px rgba(0,0,0,.4); }',
        '</style>',
        '',
        '[背景:出租屋与街口斑马线|时段:傍晚]',
        '',
        '纸页翻动的轻响在十几平米的出租屋里停住，二十一岁的罹铭合上了手里那本大结局的封底。',
        '',
        '目光落在最后那段关于<span class="dl-ice-seal">永冻冰封</span>的铅字上，胸口闷得发堵。',
        '',
        '【罹铭】{<span class="dl-last-words">古月娜，再见了……</span>}',
    ].join('\n');

    const extracted = DouluoGalStage.extractBeats(trickyRealTurn, { streaming: false });
    assert.ok(extracted.beats.length >= 3, `extractBeats must parse all story beats even when <Thought> mentions <style>, got ${extracted.beats.length}`);
    assert.ok(extracted.styles.length === 1 && extracted.styles[0].includes('.dl-ice-seal'), 'extractBeats must preserve real <style> CSS after stripping <Thought>');
    assert.ok(extracted.beats.every((b) => !/场景与样式规划|Thought/.test(b.text)), 'Thought text must never leak into beats');
    assert.ok(extracted.beats.some((b) => b.text.includes('出租屋')), 'narrative prose must survive intact');
    assert.ok(extracted.beats.some((b) => b.speaker === '罹铭' && b.text.includes('古月娜')), 'dialogue beat must survive intact');
    assert.equal(protoMod.isCodeOrCssNoise('<douluo_scene time="x" location="y" />\n\n纸页翻动的轻响在出租屋里停住。'), false, 'story prose prefixed with <douluo_scene> must not be classified as CSS noise');

    // 5. Regression for v1.0.3: SillyTavern native Send/Stop state sync (dryRun/quiet ignored, body[data-generating] & #mes_stop authoritative, never #send_but.displayNone)
    assert.match(adapterSrc, /dryRun\s*===\s*true/, 'adapter onGenStart must ignore dryRun generations');
    assert.match(adapterSrc, /type\s*===\s*'quiet'/, 'adapter onGenStart must ignore quiet background generations');
    assert.match(adapterSrc, /dataset\?\.generating\s*===\s*'true'/, 'adapter must read document.body.dataset.generating');
    assert.match(stageSrc, /dataset\?\.generating\s*===\s*'true'/, 'stage must read document.body.dataset.generating');
    assert.doesNotMatch(stageSrc, /sendEl\.classList\?\.contains\?\.\('displayNone'\)/, 'stage must NOT treat #send_but.displayNone as generating');

    // 6. Regression for v1.0.4: per-beat director timeline (no end-of-turn BG/sprite overwrite, accurate indoor/outdoor & era BG matching, positional 战斗 outfit parsing)
    const multiSceneTurn = [
        '<douluo_scene time="联邦历·十年" location="傲来城·小院" />',
        '[背景: 地球单间出租屋, 黄昏]',
        '二十一岁的罹铭合上手里那本泛黄的小说，叹了口气。',
        '[背景: 东海学院操场, 日间]',
        '[登场: 古月, 右, 校服, 平静]',
        '【古月】{欢迎来到东海学院零班。}',
        '[背景: 史莱克学院海神湖畔, 夜晚]',
        '[换装: 古月, 礼服]',
        '[表情: 古月, 害羞]',
        '【古月】{今晚的湖风很轻。}',
        '[背景: 史莱克学院宿舍外, 清晨]',
        '[登场: 唐舞麟, 左, 校服, 认真]',
        '[登场: 谢邂, 右, 校服, 认真]',
        '【唐舞麟】{我们一起去找古月。}',
        '[背景: 史莱克城废墟至北方冰洋高空, 黄昏]',
        '[清场]',
        '[登场: 罹铭, 左, 战斗, 认真]',
        '[登场: 古月娜, 右, 常服, 平静]',
        '[镜效: 闪白]',
        '【古月娜】{别回头，跟我走。}',
    ].join('\n');

    const d3State = new GalStageState(matcher, { era: 'D3', protagonistNames: ['罹铭'] });
    d3State.replayTranscript([{ isUser: false, name: 'AI', text: multiSceneTurn }]);
    const parsedMulti = DouluoGalStage.extractBeats(multiSceneTurn, { era: 'D3', player: { name: '罹铭' } });
    assert.equal(parsedMulti.hasDirectorCommands, true);
    assert.ok(parsedMulti.beats.length >= 5, `expected >= 5 beats, got ${parsedMulti.beats.length}`);
    assert.ok(parsedMulti.beats.every((b) => !/⟦DL|\[背景|\[登场|\[换装|\[表情|\[清场|\[镜效/.test(b.text + b.html)), 'zero director anchors or tags may leak into beat text/html');

    const timeline = d3State.buildBeatTimeline(parsedMulti.beats, 'D3');
    assert.equal(timeline.length, parsedMulti.beats.length);

    // Beat 0: Earth rental room (indoor D3 home, NOT outdoor ruins or D4) and no 古月娜 leaked from turn end!
    const b0 = timeline[0];
    assert.equal(b0.background?.match?.entry?.era, 'D3', `expected D3 indoor room for 出租屋, got ${b0.background?.match?.entry?.era}/${b0.background?.match?.entry?.location}`);
    assert.match(b0.background?.match?.entry?.location || '', /屋|室|宿舍|客厅|房间/, 'rental room must match an indoor room, never an outdoor canyon/cliff');
    assert.equal(b0.slots.left, null, 'Beat 0 must not leak future actors from end of turn');
    assert.equal(b0.slots.center, null);
    assert.equal(b0.slots.right, null);

    // Beat 1: 东海学院操场 -> D3 东海学院 playground + 古月 (校服/平静)
    const b1 = timeline[1];
    assert.match(b1.background?.match?.entry?.location || '', /东海学院.*操场/, `expected 东海学院操场, got ${b1.background?.match?.entry?.location}`);
    assert.equal(b1.slots.right?.character, '古月');
    assert.equal(b1.slots.right?.outfit, '校服');

    // Beat 2: 海神湖畔 -> D3 海神湖畔 + 古月 switched to 礼服/害羞
    const b2 = timeline[2];
    assert.match(b2.background?.match?.entry?.location || '', /海神/, `expected 海神湖畔, got ${b2.background?.match?.entry?.location}`);
    assert.equal(b2.slots.right?.character, '古月');
    assert.equal(b2.slots.right?.outfit, '礼服');
    assert.equal(b2.slots.right?.mood, '害羞');

    // Beat 3: 史莱克学院宿舍外 -> D3 史莱克宿舍 + 唐舞麟 (left) & 谢邂 (right)
    const b3 = timeline[3];
    assert.match(b3.background?.match?.entry?.location || '', /史莱克.*宿舍/, `expected 史莱克宿舍, got ${b3.background?.match?.entry?.location}`);
    assert.equal(b3.slots.left?.character, '唐舞麟');
    assert.equal(b3.slots.right?.character, '谢邂');

    // Beat 4: 史莱克城废墟 -> cleared 唐舞麟/谢邂, 古月娜 enters on right, fx=闪白, 战斗 parsed as outfit (not mood)
    const b4 = timeline[4];
    assert.match(b4.background?.match?.entry?.location || '', /史莱克.*废墟/, `expected 史莱克城废墟, got ${b4.background?.match?.entry?.location}`);
    assert.equal(b4.slots.left, null, 'protagonist 罹铭 is OFF by default and 唐舞麟 was cleared by [清场]');
    assert.equal(b4.slots.right?.character, '古月娜');
    assert.equal(b4.fx, '闪白');
    const parsedBattleShow = protoMod.parseDirectorTag('[登场: 罹铭, 左, 战斗, 认真]');
    assert.equal(parsedBattleShow?.outfit, '战斗', 'positional 战斗 + 认真 must parse 战斗 as outfit and 认真 as mood');
    assert.equal(parsedBattleShow?.mood, '认真');
});

test('v1.0.6 regressions: multi-actor positioning, speaker highlight/dim & zIndex, protagonist [我] focus, and wardrobe in-place update', async () => {
    const { parseHTML } = await import('linkedom');
    const { createAssetsBridge } = await import('../core/assets-bridge.js');
    const { mountGalStage } = await import('../core/stage.js');

    const { window, document } = parseHTML('<!doctype html><html><head></head><body><div id="chat"></div><textarea id="send_textarea"></textarea></body></html>');
    const prevGlobals = {
        window: globalThis.window,
        document: globalThis.document,
        Image: globalThis.Image,
        requestAnimationFrame: globalThis.requestAnimationFrame,
        cancelAnimationFrame: globalThis.cancelAnimationFrame,
        Event: globalThis.Event,
        CustomEvent: globalThis.CustomEvent,
        localStorage: globalThis.localStorage,
    };
    class MockImage {
        set src(v) {
            this._src = v;
            this.complete = true;
            this.naturalWidth = 800;
            if (typeof this.onload === 'function') this.onload();
        }
        get src() { return this._src || ''; }
        decode() { return Promise.resolve(); }
    }
    const storeMap = new Map();
    const mockLs = {
        getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null),
        setItem: (k, v) => storeMap.set(k, String(v)),
        removeItem: (k) => storeMap.delete(k),
    };
    Object.assign(globalThis, {
        window,
        document,
        Image: MockImage,
        requestAnimationFrame: (cb) => setTimeout(() => cb(Date.now()), 0),
        cancelAnimationFrame: (id) => clearTimeout(id),
        Event: window.Event,
        CustomEvent: window.CustomEvent || window.Event,
        localStorage: mockLs,
    });
    try { Object.defineProperty(window, 'navigator', { value: { userAgent: 'linkedom' }, configurable: true }); } catch {}
    window.localStorage = mockLs;
    window.Image = MockImage;
    window.requestAnimationFrame = globalThis.requestAnimationFrame;
    window.cancelAnimationFrame = globalThis.cancelAnimationFrame;
    window.SillyTavern = { getContext: () => ({ name1: '林渊', chat: [] }) };
    window.parent = window;
    window.top = window;

    try {
        const matcher = new AssetMatcher(catalog);
        const directorState = new GalStageState(matcher, { era: 'D3', protagonistNames: ['林渊'], showProtagonistSprite: false });
        const assetsBridge = createAssetsBridge({ matcher, state: directorState });
        window.DouluoGalAssets = assetsBridge;

        const runtimeState = {
            era: 'D3',
            player: { name: '林渊', level: 30 },
            relationships: [
                { name: '古月', present: true },
                { name: '唐舞麟', present: true },
                { name: '谢邂', present: true },
            ],
        };

        const stageInst = mountGalStage(
            { getState: () => runtimeState },
            { autoOpen: true, assetsBridge, directorState, matcher }
        );
        const rootEl = document.getElementById('douluo-gal-stage-root');

        // 1) 非导演模式下：首拍仅 1 人在场且后续拍才出现第 2/3 人时，首拍独角必须居中 (50%)，不被后续角色挤到边缘；
        //    且隐藏主角开口说话时，在场 NPC 绝不被错误压暗！
        const nonDirTurn = [
            '【古月】{“先听我说。”}',
            '【林渊】{“好，我在听。”}',
            '【唐舞麟】{“我也到了！”}',
        ].join('\n\n');
        stageInst.loadMessage(nonDirTurn, true, '1:0:nondir', { streaming: false });
        const gySolo = rootEl.querySelector('.dl-gal-actor[data-actor="古月"]');
        assert.ok(gySolo, 'beat 0 renders 古月');
        assert.equal(gySolo.style.getPropertyValue('--gal-left'), '50%', 'solo actor on beat 0 must stay centered at 50%');

        while (stageInst.getState().beatIndex < 1) stageInst.nextBeat(); // beat 1: 隐藏主角 林渊 发言，场上只有 古月
        const gyOnHiddenProtag = rootEl.querySelector('.dl-gal-actor[data-actor="古月"]');
        assert.equal(gyOnHiddenProtag.classList.contains('is-dimmed'), false, 'hidden protagonist speaking must NOT dim visible NPC');

        // 2) 导演模式下：3 人同屏站位对称 (17%/50%/83%) + 说话人亮起并置顶 (zIndex=30)，未说话人变暗 (is-dimmed, zIndex=10)
        const dir3Turn = [
            '[背景: 东海学院操场, 日间]',
            '[登场: 古月, 左, 校服, 平静]',
            '[登场: 唐舞麟, 中, 校服, 认真]',
            '[登场: 谢邂, 右, 校服, 开心]',
            '【唐舞麟】{“大家准备好了吗？”}',
            '【古月】{“随时可以开始。”}',
        ].join('\n');
        directorState.replayTranscript([{ isUser: false, name: 'AI', text: dir3Turn }]);
        stageInst.loadMessage(dir3Turn, true, '2:0:dir3', { streaming: false });

        const gy3 = rootEl.querySelector('.dl-gal-actor[data-actor="古月"]');
        const twl3 = rootEl.querySelector('.dl-gal-actor[data-actor="唐舞麟"]');
        const xx3 = rootEl.querySelector('.dl-gal-actor[data-actor="谢邂"]');
        assert.equal(gy3.style.getPropertyValue('--gal-left'), '17%');
        assert.equal(twl3.style.getPropertyValue('--gal-left'), '50%');
        assert.equal(xx3.style.getPropertyValue('--gal-left'), '83%');
        assert.equal(twl3.classList.contains('is-active'), true, 'speaking 唐舞麟 is active');
        assert.equal(twl3.style.zIndex, '30', 'speaking 唐舞麟 is on top z-index 30');
        assert.equal(gy3.classList.contains('is-dimmed'), true, 'silent 古月 is dimmed');
        assert.equal(gy3.style.zIndex, '10', 'silent 古月 z-index is 10');
        assert.equal(xx3.classList.contains('is-dimmed'), true, 'silent 谢邂 is dimmed');

        // 切换到下一拍：古月发言，古月立即变亮且置顶 (30)，唐舞麟变暗 (10)
        while (stageInst.getState().beatIndex < 1) stageInst.nextBeat();
        assert.equal(gy3.classList.contains('is-active'), true, 'now-speaking 古月 becomes active');
        assert.equal(gy3.style.zIndex, '30', 'now-speaking 古月 moves to top z-index 30');
        assert.equal(twl3.classList.contains('is-dimmed'), true, 'previous speaker 唐舞麟 dims');
        assert.equal(twl3.style.zIndex, '10', 'previous speaker 唐舞麟 drops to z-index 10');

        // 3) 衣橱就地换装：点击衣橱服装按钮只更新目标角色，不清空场上其他角色
        rootEl.querySelector('[data-gal-wardrobe]')?.click();
        const outfitBtn = rootEl.querySelector('[data-w-char="古月"][data-w-outfit]');
        assert.ok(outfitBtn, 'wardrobe drawer lists 古月 outfit button');
        outfitBtn.click();
        const remainingActors = Array.from(rootEl.querySelectorAll('.dl-gal-actor:not(.is-exiting)')).map((n) => n.dataset.actor);
        assert.ok(remainingActors.includes('古月') && remainingActors.includes('唐舞麟') && remainingActors.includes('谢邂'),
            `wardrobe click must keep all actors on stage, got ${remainingActors.join(',')}`);

        // 4) 开启主角立绘后，2 人同屏（即使槽位为 left+center）也保持 26%/74% 对称，且主角用【我】说话时准确高亮置顶
        directorState.updateSettings({ showProtagonistSprite: true });
        stageInst.setUserSpriteConfig({
            enabled: true,
            mode: 'custom',
            customSprites: { neutral: 'https://example.com/protag.png' },
        });
        const dirProtagTurn = [
            '[清场]',
            '[登场: 林渊, 左, 校服, 平静]',
            '[登场: 古月, 中, 校服, 微笑]',
            '【我】{“走吧，去训练场。”}',
        ].join('\n');
        directorState.replayTranscript([{ isUser: false, name: 'AI', text: dirProtagTurn }]);
        stageInst.loadMessage(dirProtagTurn, true, '3:0:protag', { streaming: false });
        const pNode = rootEl.querySelector('.dl-gal-actor[data-actor="林渊"]');
        const gyNode2 = rootEl.querySelector('.dl-gal-actor[data-actor="古月"]');
        assert.ok(pNode && gyNode2, 'both protagonist and 古月 rendered');
        assert.equal(pNode.style.getPropertyValue('--gal-left'), '26%', '2-actor left+center renders symmetrically at 26%');
        assert.equal(gyNode2.style.getPropertyValue('--gal-left'), '74%', '2-actor left+center renders symmetrically at 74%');
        assert.equal(pNode.classList.contains('is-active'), true, 'protagonist speaking via 【我】 lights up protagonist slot');
        assert.equal(pNode.style.zIndex, '30');
        assert.equal(gyNode2.classList.contains('is-dimmed'), true);

        stageInst.destroy();
    } finally {
        Object.assign(globalThis, prevGlobals);
    }
});

test('v1.0.9 regressions: progress fingerprint survives streaming end, exit/re-enter, and remount without resetting to beat 0', async () => {
    const { parseHTML } = await import('linkedom');
    const { mountGalStage } = await import('../core/stage.js');
    const { document, window } = parseHTML('<!doctype html><html><body><div id="chat"></div><textarea id="send_textarea"></textarea></body></html>');
    const prevGlobals = {
        window: globalThis.window,
        document: globalThis.document,
        Image: globalThis.Image,
        requestAnimationFrame: globalThis.requestAnimationFrame,
        cancelAnimationFrame: globalThis.cancelAnimationFrame,
        Event: globalThis.Event,
        CustomEvent: globalThis.CustomEvent,
        localStorage: globalThis.localStorage,
    };
    class MockImage {
        set src(v) { this._src = v; this.complete = true; this.naturalWidth = 800; if (typeof this.onload === 'function') this.onload(); }
        get src() { return this._src || ''; }
        decode() { return Promise.resolve(); }
    }
    const storeMap = new Map();
    const mockLs = {
        getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null),
        setItem: (k, v) => storeMap.set(k, String(v)),
        removeItem: (k) => storeMap.delete(k),
    };
    const chatState = {
        chatId: 'chat_progress_test_01',
        characterId: 0,
        name1: '林渊',
        name2: '斗罗纪元',
        chat: [
            { is_user: false, is_system: true, mes: '<!-- douluo-opening-shell-v1 -->' },
            { is_user: true, mes: '去东海学院报到' },
        ],
    };
    Object.assign(globalThis, {
        window,
        document,
        Image: MockImage,
        requestAnimationFrame: (cb) => setTimeout(() => cb(Date.now()), 0),
        cancelAnimationFrame: (id) => clearTimeout(id),
        Event: window.Event,
        CustomEvent: window.CustomEvent || window.Event,
        localStorage: mockLs,
    });
    try { Object.defineProperty(window, 'navigator', { value: { userAgent: 'linkedom' }, configurable: true }); } catch {}
    window.localStorage = mockLs;
    window.Image = MockImage;
    window.requestAnimationFrame = globalThis.requestAnimationFrame;
    window.cancelAnimationFrame = globalThis.cancelAnimationFrame;
    window.SillyTavern = { getContext: () => chatState };
    window.parent = window;
    window.top = window;

    try {
        const matcher = new AssetMatcher(catalog);
        const directorState = new GalStageState(matcher, { era: 'D3', protagonistNames: ['林渊'], showProtagonistSprite: false });
        const assetsBridge = createAssetsBridge({ matcher, state: directorState });
        window.DouluoGalAssets = assetsBridge;
        const runtimeState = {
            era: 'D3',
            player: { name: '林渊', level: 15 },
            relationships: [{ name: '古月', present: true }, { name: '唐舞麟', present: true }],
        };

        const stageInst = mountGalStage(
            { getState: () => runtimeState },
            { autoOpen: true, assetsBridge, directorState, matcher }
        );
        const rootEl = document.getElementById('douluo-gal-stage-root');
        const nextBtn = rootEl.querySelector('.dl-gal-dialog');

        const chunk1 = [
            '[背景: 东海学院操场, 清晨]',
            '[登场: 古月, 左, 校服, 平静]',
            '晨雾还未散尽，海风卷着微咸的气息吹过东海学院宽阔的青石操场。',
            '【古月】{“你来得比我预计的还要早一些，林渊。”}',
            '【唐舞麟】{“哇，操场这边的新生已经排起长队了！”}',
        ].join('\n\n');

        const chunk2 = chunk1 + '\n\n' + [
            '古月侧过头，银白发梢在晨光下泛着微冷的清辉。',
            '【古月】{“别分神，舞长空老师马上就要点名分班了。”}',
            '远处传来了清脆的集合铃声，操场瞬间安静了下来。',
        ].join('\n\n');

        const finalFullMsg = `<Thought>五步推演思考内容</Thought>\n${chunk2}\n<douluo_state>{"location":"东海学院操场"}</douluo_state>`;

        // 1) 流式生成第 1 段到达，玩家一边看一边往后点到第 3 拍（beatIndex = 2）
        stageInst.setGenerating(true, 'AI 正在演绎本幕剧情…');
        stageInst.refresh(false, { streaming: true, liveStreamText: chunk1 });
        assert.equal(stageInst.getState().beatIndex, 0, 'stream starts at beat 0');
        nextBtn.click(); // beat 1 (or finish typing -> click again)
        if (stageInst.getState().beatIndex === 0) nextBtn.click();
        nextBtn.click();
        if (stageInst.getState().beatIndex === 1) nextBtn.click();
        assert.equal(stageInst.getState().beatIndex, 2, 'player read ahead to beat 2 during streaming');

        // 2) 流式第 2 段到达，beatIndex 必须稳稳停留在 2
        stageInst.refresh(false, { streaming: true, liveStreamText: chunk2 });
        assert.equal(stageInst.getState().beatIndex, 2, 'subsequent stream chunk preserves beatIndex 2');
        assert.ok(stageInst.getState().totalBeats >= 6, 'stream appended later beats');

        // 3) 流式生成结束：正式消息落盘到 chat[2]，即便触发了 resetIndex=true（如旧版 MESSAGE_RECEIVED），进度指纹也必须锁住 beatIndex=2 绝不跳回开头！
        chatState.chat.push({ is_user: false, name: '斗罗纪元', mes: finalFullMsg, swipe_id: 0 });
        stageInst.setGenerating(false);
        stageInst.loadMessage(finalFullMsg, true, `2:0:${finalFullMsg.length}:final`, { streaming: false, forceLatest: true });
        assert.equal(stageInst.getState().beatIndex, 2, 'streaming completion MUST NOT jump back to beat 0');

        // 4) 继续读到第 5 拍（beatIndex = 4），然后退出 Gal 再重新进入，进度必须稳稳保持在 4！
        nextBtn.click(); if (stageInst.getState().beatIndex === 2) nextBtn.click();
        nextBtn.click(); if (stageInst.getState().beatIndex === 3) nextBtn.click();
        assert.equal(stageInst.getState().beatIndex, 4, 'player advanced to beat 4');
        stageInst.close();
        stageInst.open();
        assert.equal(stageInst.getState().beatIndex, 4, 'exiting and re-entering Gal keeps beatIndex 4');

        // 5) 模拟彻底销毁/刷新页面后重新挂载 Gal 再进入，必须通过 localStorage 进度指纹恢复到 beatIndex 4！
        stageInst.destroy();
        const stageInstReloaded = mountGalStage(
            { getState: () => runtimeState },
            { autoOpen: false, assetsBridge, directorState, matcher }
        );
        stageInstReloaded.open();
        assert.equal(stageInstReloaded.getState().beatIndex, 4, 'remounting Gal after exit/reload restores beatIndex 4 via progress fingerprint');

        // 6) 当真正收到下一回合全新消息（chat[4]，不同楼层与不同内容指纹）时，正常从第 1 拍（beatIndex = 0）开始！
        const brandNewTurn = [
            '[背景: 东海学院五班教室, 日间]',
            '推开五班教室木门的一瞬，冰冷的寒意扑面而来。',
            '【舞长空】{“从今天起，你们归我管。”}',
        ].join('\n\n');
        chatState.chat.push({ is_user: true, mes: '走进五班教室' });
        chatState.chat.push({ is_user: false, name: '斗罗纪元', mes: brandNewTurn, swipe_id: 0 });
        stageInstReloaded.refresh(false, { streaming: false, forceLatest: true });
        assert.equal(stageInstReloaded.getState().beatIndex, 0, 'brand new unread turn starts cleanly at beat 0');

        stageInstReloaded.destroy();
    } finally {
        Object.assign(globalThis, prevGlobals);
    }
});

test('v1.1.0 character identity & custom alias mapping works for canon pre-names and timeline renames', () => {
    const matcher = new AssetMatcher(catalog);

    // 1) Built-in canon pre-names / soul-beast true forms auto-resolve cleanly
    for (const [alias, expected] of [
        ['三眼金猊', '王秋儿'],
        ['帝皇瑞兽', '王秋儿'],
        ['三眼金猊（化形）', '王秋儿'],
        ['冰碧帝皇蝎', '冰帝'],
        ['冰天雪女', '雪帝'],
        ['兽神', '帝天'],
        ['柔骨魅兔', '小舞'],
        ['银龙王', '古月娜'],
        ['魔魂大白鲨', '白秀秀'],
    ]) {
        const res = matcher.matchSprite({ character: alias, era: 'D2', mood: '微笑' });
        assert.equal(res.matched, true, `built-in alias ${alias} must match`);
        assert.equal(res.character, expected, `built-in alias ${alias} must resolve to ${expected}`);
    }

    // 2) Arbitrary player-invented timeline rename (e.g. 金儿 -> 王秋儿) via customAliases
    assert.equal(matcher.matchSprite({ character: '金儿', era: 'D2' }).matched, false, 'unmapped OC name starts unmatched');
    matcher.setCustomAliases({ '金儿': '王秋儿', '苏婉': '古月' });
    const mapped1 = matcher.matchSprite({ character: '金儿', era: 'D2', mood: '平静' });
    assert.equal(mapped1.matched, true, 'custom mapped name 金儿 must match');
    assert.equal(mapped1.character, '王秋儿', '金儿 must resolve to 王秋儿 sprites');
    const mapped2 = matcher.matchSprite({ character: '苏婉（少女）', era: 'D3', mood: '微笑' });
    assert.equal(mapped2.matched, true, 'annotation-stripped custom mapped name 苏婉（少女） must match');
    assert.equal(mapped2.character, '古月');

    // 3) GalStageState director commands with renamed character place sprite cleanly
    const state = new GalStageState(matcher, { era: 'D2' });
    const snap = state.applyMessage('[登场:金儿|位=中|情=微笑]\n【金儿】{“从今天起我就叫金儿了！”}');
    assert.ok(snap.slots.center, 'renamed character 金儿 must enter center slot');
    assert.equal(snap.slots.center.match.character, '王秋儿');
    assert.ok(matcher.listAllCharacterNames().includes('王秋儿'), 'listAllCharacterNames exposes catalog targets');
});

test('v1.1.1 genderbend switch redirects director tags, aliases, bridge & in-pool variants to female sprites', () => {
    let activeGb = { huoYuhao: true, tangSan: false, qianLei: true };
    const matcher = new AssetMatcher(catalog, {
        genderbendProvider: () => activeGb,
    });
    const state = new GalStageState(matcher, { era: 'D2' });
    const bridge = createAssetsBridge({ matcher, state });

    // 1) Director protocol [登场:霍雨浩] + [表情:霍雨浩,害羞] MUST resolve to 霍雨浩（女）!
    const snap1 = state.applyMessage('[登场:霍雨浩|位=中|情=微笑]\n【霍雨浩】{“初次见面，请多指教。”}\n[表情:霍雨浩,害羞]');
    assert.ok(snap1.slots.center, '霍雨浩 should enter center slot');
    assert.equal(snap1.slots.center.character, '霍雨浩（女）', 'director [登场:霍雨浩] must resolve to 霍雨浩（女）');
    assert.equal(snap1.slots.center.match.character, '霍雨浩（女）');
    assert.match(snap1.slots.center.match.entry.path, /霍雨浩（女）|d2-030/, 'sprite path must be female variant');

    // 2) Alias [登场:雨浩] also resolves to 霍雨浩（女）
    const aliasRes = matcher.matchSprite({ character: '雨浩', era: 'D2', mood: '微笑' });
    assert.equal(aliasRes.matched, true);
    assert.equal(aliasRes.character, '霍雨浩（女）', 'alias 雨浩 must resolve to 霍雨浩（女）');

    // 3) Non-director assetsBridge with English-key gbMap { huoYuhao: true } MUST work (never queryName="huoYuhao"!)
    assert.equal(bridge.isCharacterGenderbent('霍雨浩', { huoYuhao: true }, null), true);
    assert.equal(bridge.isCharacterGenderbent('霍雨浩', { huoYuhao: false }, null), false);
    const bridgeSp = bridge.resolveSprite('霍雨浩', { era: 'D2', genderbendMap: { huoYuhao: true }, genderbend: true });
    assert.ok(bridgeSp && bridgeSp.url, 'assetsBridge.resolveSprite must succeed for genderbent 霍雨浩');
    assert.equal(bridgeSp.canonicalName, '霍雨浩（女）');

    // 4) In-pool genderbend variant (D4 钱磊 -> 娘化少女期)
    const qlRes = matcher.matchSprite({ character: '钱磊', era: 'D4', mood: '微笑' });
    assert.equal(qlRes.matched, true);
    assert.match(qlRes.entry.period, /娘化/, 'in-pool genderbend 钱磊 must select 娘化少女期');

    // 5) Status-bar relationships gender='女' fallback even when switch map is empty
    activeGb = {};
    const relRes = matcher.matchSprite({
        character: '霍雨浩',
        era: 'D2',
        state: { relationships: [{ name: '霍雨浩', gender: '女' }] },
    });
    assert.equal(relRes.matched, true);
    assert.equal(relRes.character, '霍雨浩（女）', 'relationships gender=女 fallback must resolve to 霍雨浩（女）');

    // 6) When genderbend is OFF and no female gender in relationships, reverts cleanly to male 霍雨浩
    const maleRes = matcher.matchSprite({ character: '霍雨浩', era: 'D2', mood: '平静' });
    assert.equal(maleRes.matched, true);
    assert.equal(maleRes.character, '霍雨浩', 'reverts to male 霍雨浩 when genderbend OFF');
});
