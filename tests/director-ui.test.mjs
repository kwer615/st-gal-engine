import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AssetMatcher, normalizeTime } from '../core/matcher.js';
import { createAssetsBridge } from '../core/assets-bridge.js';
import { GalStageState } from '../core/state.js';
import { createGalStageEngine } from '../core/stage.js';
import { DIRECTOR_PROMPT, directorPromptFor, presetAlreadyHasDirectorPrompt } from '../core/director-prompt.js';
import { bindSearch, wardrobeNames, spriteEditorHtml } from '../core/drawers.js';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const catalog = JSON.parse(read('data/catalog.json'));
const cast = snap => Object.values(snap.slots).filter(Boolean).map(a => a.character).sort();
const timeline = (text, history = []) => {
    const d = new GalStageState(new AssetMatcher(catalog), { era:'D3', protagonistNames:['林渊'] });
    d.replayTranscript([...history, { text }]);
    const { beats } = createGalStageEngine().extractBeats(text, { era:'D3' });
    return { d, frames:d.buildBeatTimeline(beats) };
};

test('wardrobe search waits for Chinese IME commits and ignores duplicate input events', () => {
    const box = new EventTarget(), seen = [];
    box.value = '';
    bindSearch(box, text => seen.push(text));
    for (const [type, text] of [['compositionstart',''], ['input','tang'], ['input','唐舞'],
        ['compositionend','唐舞麟'], ['input','唐舞麟'], ['input','']]) {
        box.value = text;
        box.dispatchEvent(new Event(type));
    }
    assert.deepEqual(seen, ['', '唐舞麟', '']);
});

test('fast typing batches list updates into a single frame and cancels detached drawer renders', () => {
    const frames = [], seen = [];
    const box = Object.assign(new EventTarget(), {
        value:'', isConnected:true,
        ownerDocument:{defaultView:{requestAnimationFrame:fn=>frames.push(fn)}},
    });
    bindSearch(box, q=>seen.push(q));
    for (const v of ['唐','唐舞','唐舞麟']) {
        box.value = v;
        box.dispatchEvent(new Event('input'));
    }
    assert.equal(frames.length,1);
    frames.shift()();
    box.value = '古月';
    box.dispatchEvent(new Event('input'));
    box.isConnected = false;
    frames.shift()();
    assert.deepEqual(seen,['','唐舞麟']);
});

test('wardrobe filters a full catalog, including aliases and off-stage characters', () => {
    const m = new AssetMatcher(catalog, {customAliases:{测试小名:'唐舞麟'}});
    const search = q => wardrobeNames(m,'D3',[{name:'古月'},{name:'唐舞麟'}],['古月'],q);
    assert.deepEqual(search(''), ['古月']);
    assert.deepEqual(search('唐 舞'), ['唐舞麟','唐舞麟（女）']);
    assert.deepEqual(search('测试小名'), ['唐舞麟']);
    assert.deepEqual(search('查无此人'), []);
    assert.ok(wardrobeNames(m,'D1',[],[],'三哥').includes('唐三'));
});

test('protagonist slots retain keys and resolve expression, age, default, then proxy in auto mode', () => {
    const assets = createAssetsBridge({matcher:new AssetMatcher(catalog)});
    const cfg = {enabled:true, mode:'auto', ageSprites:{child:'kid'}, customSprites:{neutral:'default',happy:'smile'}};
    const resolve = opts => assets.resolveUserSpriteConfig(cfg,opts)?.url;
    assert.equal(resolve({mood:'微笑',ageStage:'幼年'}),'smile');
    assert.equal(resolve({ageStage:'10岁'}),'kid');
    assert.equal(resolve({ageStage:'少年'}),'default');
    assert.equal(resolve({mood:'沉思',blobUrls:{'mood:think':'local'}}),'local');
    assert.deepEqual(assets.matchUserSpriteSlotByFilename('幼年.png'), {kind:'age',key:'child'});
    assert.deepEqual(assets.matchUserSpriteSlotByFilename('认真.png'), {kind:'custom',key:'serious'});
    assert.equal(assets.matchUserSpriteSlotByFilename('other.png'),null);
    const html = spriteEditorHtml(cfg,[],assets.USER_SPRITE_META,'林渊',String);
    assert.equal(new Set([...html.matchAll(/data-us-slot="([^"]+)"/g)].map(x=>x[1])).size,13);
    assert.match(html,/基础[\s\S]+年龄[\s\S]+表情/);
    cfg.customSprites = {};
    cfg.proxyCharacter = '古月';
    assert.ok(resolve({era:'D3'}));
    cfg.enabled = false;
    assert.equal(resolve({}),undefined);
});

test('only an active director entry suppresses injection and normal generation restores it', () => {
    const p = {identifier:'douluo_gal_director_v3',content:DIRECTOR_PROMPT};
    const row = {identifier:p.identifier,enabled:true};
    const group = {character_id:100001,order:[row]};
    const ctx = {characterId:5,chatCompletionSettings:{prompts:[p],prompt_order:[group]}};
    const settings = {enabled:true,injectDirectorPrompt:true};
    const prompt = (type,opts) => directorPromptFor(settings,type,opts,presetAlreadyHasDirectorPrompt(ctx));
    assert.equal(prompt(),'');
    row.enabled = false;
    assert.equal(prompt(),DIRECTOR_PROMPT);
    row.enabled = true;
    group.character_id = 6;
    assert.equal(prompt(),DIRECTOR_PROMPT);
    group.character_id = 5;
    group.order = [];
    assert.equal(prompt(),DIRECTOR_PROMPT);
    group.order = [row];
    p.content = ' ';
    assert.equal(prompt(),DIRECTOR_PROMPT);
    assert.equal(prompt('quiet'),'');
    assert.equal(prompt('impersonate'),'');
    assert.equal(prompt('normal',{quiet_prompt:'summary'}),'');
    assert.equal(prompt('normal'),DIRECTOR_PROMPT);
    settings.injectDirectorPrompt = false;
    assert.equal(prompt('normal'),'');
    assert.ok(read('prompts/director-protocol.md').replaceAll('\r\n','\n').includes(DIRECTOR_PROMPT));
});

test('a future entrance cannot leak into narration, nor a trailing exit into the last line', () => {
    const {frames,d} = timeline('天色渐暗。\n[登场:古月]\n【古月】{再见。}\n[退场:古月]');
    assert.deepEqual(frames.map(cast), [[],['古月']]);
    assert.deepEqual(cast(d),[]);
    assert.ok(frames[0].hasCharacterDirectorActivity);
});

test('multiple exits, wardrobe and expression updates do not bring departed actors back', () => {
    const {frames,d} = timeline('[登场:古月]\n[登场:谢邂]\n两人相视一笑。\n[退场:古月、谢邂]\n教室空了。\n[表情:谢邂|情=生气]\n[换装:古月|装=校服]\n门关上了。\n[登场:古月]\n【古月】{稍等。}');
    assert.deepEqual(frames.map(cast), [['古月','谢邂'],[],[],['古月']]);
    assert.equal(d.wardrobe.get('古月').outfit,'校服');
    assert.deepEqual(cast(d),['古月']);
});

test('a real speaking turn recovers a missing entrance but remote voices and names do not', () => {
    const {frames} = timeline('[登场:古月]\n古月看着谢邂的照片。\n【谢邂】{通讯器里的声音很小。}\n【唐舞麟】{我来了。}');
    assert.deepEqual(frames.map(cast),[['古月'],['古月'],['古月','唐舞麟']]);
});

test('hidden protagonist never evicts a visible actor', () => {
    const {frames} = timeline('[登场:古月|位=中]\n她走进来。\n[登场:林渊|位=中|主角=是]\n我抬起头。');
    assert.deepEqual(frames.map(cast),[['古月'],['古月']]);
    assert.equal(frames[1].hiddenProtagonist.character,'林渊');
});

test('scene metadata can move later beats and history, but not overwrite a specific same-beat direction', () => {
    const text = '[背景:东海学院·宿舍]\n<douluo_scene location="东海学院"/>\n[登场:古月]\n她坐在床边。\n<douluo_scene location="东海学院·医务室" time="22:00"/>\n空无一人。';
    const {frames,d} = timeline(text);
    assert.deepEqual(frames.map(b=>b.background.location),['东海学院·宿舍','东海学院·医务室']);
    assert.deepEqual(frames.map(cast),[['古月'],[]]);
    assert.equal(d.background.location,'东海学院·医务室');
    const replay = timeline('窗外一片漆黑。',[{text},{isUser:true,text:'[登场:古月]'}]);
    assert.deepEqual(replay.frames.map(cast),[[]]);
    assert.equal(replay.frames[0].background.location,d.background.location);
    assert.equal(replay.frames[0].background.time,'22:00');
});

test('changing time in place keeps actors, moving rooms drops bystanders and preserves explicit arrivals', () => {
    const {frames} = timeline('[背景:东海学院·宿舍|时段=日间]\n[登场:古月]\n她看着窗外。\n[背景:东海学院·宿舍|时段=夜晚]\n灯亮了。\n[背景:东海学院·教室]\n[登场:谢邂]\n他走上讲台。');
    assert.deepEqual(frames.map(cast),[['古月'],['古月'],['谢邂']]);
    assert.equal(frames[1].background.time,'夜晚');
});

test('time and specific venue take precedence over parent location alone', () => {
    const m = new AssetMatcher(catalog);
    for (const [location,expect] of [
        ['东海学院·医务室',/病房|医务室/], ['东海学院·教室',/东海学院.*教室/],
        ['天斗城·酒店客房',/卧室|客房|套房/], ['史莱克学院·宿舍',/史莱克.*宿舍/],
        ['东海城·街道',/东海城.*(街|商业大道)/],
    ]) {
        for (const time of ['日间','夜晚']) assert.match(m.matchBackground({era:'D3',location,time}).entry.location,expect);
    }
    assert.deepEqual(['联邦历 21:30','06：45','14:20','18:30','凌晨'].map(normalizeTime),['夜晚','清晨','日间','黄昏','夜晚']);
});
