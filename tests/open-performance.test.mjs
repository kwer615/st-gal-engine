import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AssetMatcher } from '../core/matcher.js';
import { GalStageState } from '../core/state.js';
import { parseDirectorMessage } from '../core/protocol.js';

const catalog = JSON.parse(readFileSync(new URL('../data/catalog.json', import.meta.url), 'utf8'));
const scene = '[背景:史莱克学院·操场|时段=日间]\n[登场:小舞|位=右|情=开心]';
const last = '[表情:小舞|情=惊讶]\n小舞：「到了！」';

test('repeated locations reuse scoring but respect context, time, era, URL and pack changes', () => {
    const m = new AssetMatcher(catalog);
    let scans = 0;
    const scan = m._matchBackground.bind(m);
    m._matchBackground = q => { scans++; return scan(q); };
    const q = { era: 'D1', location: '史莱克学院·操场', time: '日间' };
    const first = m.matchBackground(q);
    assert.ok(first.matched);
    for (let n = 0; n < 60; n++) assert.deepEqual(m.matchBackground(q), first);
    assert.equal(scans, 1);
    m.setBaseUrl('https://custom.invalid/sprites/');
    assert.ok(m.matchBackground(q).urls[0].startsWith('https://custom.invalid/sprites/'));
    m.matchBackground({ ...q, time: '夜晚' });
    m.matchBackground({ ...q, era: 'D3' });
    m.matchBackground({ ...q, text: '海神缘相亲大会' });
    assert.equal(scans, 4);
    m.setCatalog({ backgrounds: {} });
    assert.equal(m.matchBackground(q).matched, false);
    assert.equal(scans, 5);
});

test('history command parsing ignores hidden blocks and matches full parsing', () => {
    for (const text of [
        '<think>[清场]</think>\n' + scene + '\n【表情：小舞｜情=害羞】',
        '<style>.a{color:red}</style>[纪元:D3]\n[登场:古月|位=左]\n[镜效:震动]',
        '[登场:小舞]\n[换装:小舞|装=校服]\n[退场:小舞]\n[登场:唐三',
        '只是一段普通叙述。', '[BG:天空]\n【清场】', '<UpdateVariable>[清场]</UpdateVariable>',
    ]) {
        assert.deepEqual(parseDirectorMessage(text, { commandsOnly: true }).commands, parseDirectorMessage(text).commands);
    }
});

test('reopen, in-place edit, deletion, streaming and alternate chat rebuild the same checkpoint', () => {
    const state = new GalStageState(new AssetMatcher(catalog), { era: 'D1' });
    const sources = [{ mes: scene }, { mes: '[换装:小舞|装=礼服]\n[镜效:震动]' }, { mes: last }];
    const check = () => {
        const expected = new GalStageState(new AssetMatcher(catalog), { era: 'D1' });
        sources.forEach(({ mes }, i) => {
            const isLatest = i === sources.length - 1;
            if (isLatest) expected.preTurnState = expected._captureStageCheckpoint();
            expected.applyMessage(mes, { isLatest });
        });
        const before = JSON.stringify(sources);
        const snapshot = state.replayTranscript(sources.map(source => ({ source, text: source.mes })));
        assert.deepEqual(snapshot, expected.getSnapshot());
        assert.deepEqual(state.preTurnState, expected.preTurnState);
        assert.equal(JSON.stringify(sources), before);
    };
    check();
    check();
    sources[1].mes = sources[1].mes.replace('礼服', '校服');
    check();
    sources.pop();
    check();
    sources.push({ mes: '[表情:小舞|情=开' });
    check();
    sources.at(-1).mes = last;
    check();
    sources.splice(0, sources.length, { mes: '[清场]\n其他存档' });
    check();
});

test('one synchronous scene read does not leak gender or sprite results across renders', () => {
    const m = new AssetMatcher(catalog);
    let reads = 0;
    let enabled = false;
    m.setGenderbendProvider(() => { reads++; return { 唐三: enabled }; });
    const run = () => m.withSceneState({}, () => {
        const q = { character: '唐三', era: 'D1' };
        const first = m.matchSprite(q);
        for (let i = 0; i < 30; i++) assert.deepEqual(m.matchSprite(q), first);
        return first.character;
    });
    assert.equal(run(), '唐三');
    assert.equal(reads, 1);
    enabled = true;
    assert.equal(run(), '唐三（女）');
    assert.equal(reads, 2);
    assert.throws(() => m.withSceneState({}, () => { throw new Error('stop'); }), /stop/);
    assert.equal(m._scene, undefined);
});

test('long replay retains ancient outfits and manual locks without serializing caches', () => {
    const m = new AssetMatcher(catalog);
    const state = new GalStageState(m, { era: 'D1' });
    state.setManualWardrobe('唐三', { outfit: '礼服' });
    const chat = [{ text: '[换装:小舞|装=礼服]\n[换装:唐三|装=校服]' },
        ...Array.from({ length: 300 }, (_, i) => ({ isUser: !!(i % 2), text: '经过了很久……' })),
        { text: '[登场:小舞|位=右]\n' + last }];
    for (let i = 0; i < 2; i++) {
        const snap = m.withSceneState({}, () => state.replayTranscript(chat));
        assert.equal(snap.wardrobe.唐三.outfit, '礼服');
        assert.equal(snap.wardrobe.小舞.outfit, '礼服');
        assert.equal(snap.wardrobe.唐三.lockedByUser, true);
        assert.ok(!('_historyTags' in snap));
    }
});
