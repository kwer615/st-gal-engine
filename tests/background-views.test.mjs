import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AssetMatcher } from '../core/matcher.js';
import { GalStageState } from '../core/state.js';
import { createGalStageEngine } from '../core/stage.js';
import { parseDirectorMessage } from '../core/protocol.js';
import { directorPromptFor, presetAlreadyHasDirectorPrompt } from '../core/director-prompt.js';
import { indexViews, VIEW_LABELS } from '../core/background-views.js';

const catalog = JSON.parse(readFileSync(new URL('../data/catalog.json', import.meta.url)));
const settings = { enabled:true, injectDirectorPrompt:true };
const matcher = new AssetMatcher(catalog);
const scene = '[背景:星澜居|取景=卧室|时段=夜晚]\n灯亮了。\n【背景：星澜居｜取景＝庭院｜时段＝清晨】\n他来到院中。\n[背景:千秋阁|取景=图书馆|时段=日间]\n她翻开一本书。';

test('every advertised view resolves to real artwork, even if the location has no matching text', () => {
    const index = indexViews(catalog.backgrounds);
    assert.deepEqual(matcher.backgroundViews, VIEW_LABELS);
    for (const view of VIEW_LABELS) {
        for (const era of ['D1','D2','D3','D4','auto']) {
            const res = matcher.matchBackground({era,location:'星澜居',view,time:'夜晚'});
            assert.ok(res.matched && res.urls.length && [...index.get(view)].some(b=>b.path===res.entry.path), view+' '+era);
        }
    }
    for (const [view,re] of [['庭院',/客厅/],['宿舍',/盥洗/],['星空',/沙滩/],['湖畔',/浴池|宿舍|相亲/]]) {
        assert.ok(![...index.get(view)].some(b=>re.test(b.location)));
    }
});

test('live, click-by-click and history use the same new frames without changing the place name', () => {
    const state = new GalStageState(matcher,{era:'D3'});
    const {beats} = createGalStageEngine().extractBeats(scene,{era:'D3'});
    const frames = state.buildBeatTimeline(beats);
    assert.deepEqual(frames.map(s=>s.background.location),['星澜居','星澜居','千秋阁']);
    assert.deepEqual(beats.map(b=>b.scene.view),['卧室','庭院','图书馆']);
    assert.equal(new Set(frames.map(s=>s.background.match.entry.path)).size,3);
    assert.match(frames[0].background.match.entry.location,/卧室|套房|客房/);
    assert.match(frames[2].background.match.entry.location,/图书馆/);
    const path = frames.at(-1).background.match.entry.path;
    assert.equal(state.applyMessage(scene).background.match.entry.path,path);
    assert.equal(state.replayTranscript([{text:scene},{text:'继续翻阅。'}]).background.match.entry.path,path);
    assert.doesNotMatch(parseDirectorMessage(scene).cleanText,/取景|星澜居/);
});

test('old tags accept synonyms, prioritize the actual room and respect manual selection', () => {
    const state = new GalStageState(matcher,{era:'D3'});
    for (const [place,expect] of [['落霞别苑·厢房',/卧室|套房|客房/],['东海学院·寝舍',/东海学院.*宿舍/],
        ['传灵塔·治疗舱',/病房|医务室/],['栖霞别院·议事堂',/议事|议政|会议室/],
        ['东海学院·回廊',/学院走廊/],['东海学院·零班',/东海学院.*教室/],['银月湾·水榭',/湖|潭/],['东海学院·配膳间',/厨房|灶台/]]) {
        assert.match(state.applyMessage('[背景: '+place+', 日间]').background.match.entry.location,expect);
    }
    const manual = catalog.backgrounds.D3[0];
    state.setManualBackground(manual);
    assert.equal(state.applyMessage(scene).background.match.entry.path,manual.path);
    const exact = matcher.matchBackground({era:'D3',location:manual.location,view:'卧室'});
    assert.equal(exact.entry.path,manual.path);
    assert.equal(matcher.matchBackground({location:'星澜居',view:'https://test.invalid/evil'}).matched,false);
});

test('pack changes reset the views, never inject pack text and only supplement older protocols', () => {
    const m = new AssetMatcher(catalog);
    const input = {view:'卧室',location:'星澜居'};
    assert.ok(m.matchBackground(input).matched);
    m.setCatalog({backgrounds:{common:[{location:'小镇教室<unsafe>',path:'x.webp'}]}});
    assert.deepEqual(m.backgroundViews,['教室']);
    assert.equal(m.matchBackground(input).matched,false);
    const ctx={chatCompletionSettings:{prompts:[{identifier:'douluo_gal_director_v3',content:'[背景: 地点名, 时段]'}]}};
    const prompt=type=>directorPromptFor(settings,type,{},presetAlreadyHasDirectorPrompt(ctx),m.backgroundViews,presetAlreadyHasDirectorPrompt(ctx,true));
    assert.doesNotMatch(prompt(),/卧室|unsafe|登场/);
    assert.match(prompt(),/取景.*教室/);
    assert.equal(prompt('quiet'),'');
    ctx.chatCompletionSettings.prompts[0].content=prompt();
    assert.equal(prompt(),'');
    ctx.chatCompletionSettings.prompts=[];
    assert.match(prompt(),/登场/);
    assert.doesNotMatch(prompt(),/卧室|unsafe/);
    m.setCatalog({backgrounds:{}});
    assert.doesNotMatch(prompt(),/取景/);
});
