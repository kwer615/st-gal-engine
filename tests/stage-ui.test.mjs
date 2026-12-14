import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { mountStageControls, createDrawerList, placeActor } from '../core/stage-ui.js';

function controls() {
    const tools = ['prev','auto','skip','log','bg-pick','wardrobe','settings','opening','theme','hide-ui','exit','more'];
    const {document} = parseHTML(`<main>
        <div class="dl-gal-topbar"><nav>${tools.map(k => '<button data-gal-' + k + '></button>').join('')}</nav>
            <div data-gal-tray hidden></div></div>
        <button data-gal-keyboard></button><button data-gal-fold-input></button>
        <button data-gal-mobile-stop hidden></button><textarea></textarea>
    </main>`);
    const stage = document.querySelector('main');
    const get = key => stage.querySelector('[data-gal-' + key + ']');
    const input = stage.querySelector('textarea');
    const calls = [];
    const ui = mountStageControls({
        stage, input, closeDrawer: () => calls.push('close'), stop: () => calls.push('stop'), fit: () => calls.push('fit'),
    });
    return {stage, get, ui, input, calls};
}

test('phone composer preserves the same draft on fold, menu and orientation change', () => {
    const {ui, get, stage, input, calls} = controls();
    ui.mode(true);
    assert.equal(ui.canMeasure(), false);
    get('keyboard').click();
    assert.deepEqual(calls, ['close', 'fit']);
    assert.ok(stage.classList.contains('is-composing'));
    input.value = '待发送的草稿';
    ui.updateDraft();
    ui.mode(true);
    assert.equal(ui.canMeasure(), true);
    assert.ok(get('keyboard').classList.contains('has-draft'));
    get('fold-input').click();
    assert.equal(get('keyboard').getAttribute('aria-expanded'), 'false');
    assert.equal(ui.canMeasure(), false);
    ui.reveal();
    get('more').click();
    assert.equal(ui.canMeasure(), false);
    assert.equal(get('tray').hidden, false);
    assert.equal(ui.dismiss(), true);
    assert.equal(ui.dismiss(), false);
    assert.equal(input.value, '待发送的草稿');
    ui.generating(true);
    assert.equal(get('mobile-stop').hidden, false);
    get('mobile-stop').click();
    assert.equal(calls.at(-1), 'stop');
    ui.generating(false);
    assert.equal(get('mobile-stop').hidden, true);
});

test('toolbar keeps desktop order and listeners through several phone sessions', () => {
    const {stage, ui, get} = controls();
    const nav = stage.querySelector('nav');
    const original = Array.from(nav.children);
    let clicks = 0;
    get('log').addEventListener('click', () => clicks++);
    for (let i = 0; i < 3; i++) {
        ui.mode(true);
        assert.equal(get('tray').children.length, 8);
        assert.ok(nav.contains(get('settings')));
        get('more').click();
        get('log').click();
        ui.mode(false);
        assert.deepEqual(Array.from(nav.children), original);
        assert.equal(ui.canMeasure(), true);
        assert.equal(get('tray').hidden, true);
    }
    assert.equal(clicks, 3);
});

test('phone positions fit one to three actors independently of desktop direction and scale', () => {
    const {document} = parseHTML('<div></div>');
    const node = document.querySelector('div');
    const slot = {left:17,scale:1.04,bottomVh:1.5,heightCss:'72vh'};
    for (const count of [1,2,3]) {
        let edge = 0;
        for (let i = 0; i < count; ++i) {
            placeActor(node,slot,i,count);
            const center = parseFloat(node.style.getPropertyValue('--gal-phone-left'));
            const width = parseFloat(node.style.getPropertyValue('--gal-phone-width'));
            assert.ok(center - width/2 >= edge);
            edge = center + width/2;
            assert.ok(edge <= 100);
            assert.equal(node.style.getPropertyValue('--gal-left'),'17%');
            assert.equal(node.style.getPropertyValue('--gal-height'),'72vh');
        }
    }
});

test('drawer pages keep absolute indices and cannot overwrite a new search or a closed panel', () => {
    const { document } = parseHTML('<main><div></div></main>');
    const body = document.querySelector('main');
    const container = body.firstChild;
    const list = createDrawerList(body);
    const draw = (v,i) => '<span data-idx="' + i + '">' + v + '</span>';
    list.render(container, Array.from({length:35},(_,i) => i), draw, '无');
    assert.equal(container.querySelectorAll('span').length,16);
    const more = container.querySelector('button');
    more.click();
    assert.equal(container.querySelectorAll('span').length,32);
    more.click();
    assert.equal(container.querySelector('button'),null);
    assert.equal(container.lastChild.dataset.idx,'34');
    list.render(container, Array(90).fill('旧'), draw, '无');
    const stale = container.querySelector('button');
    list.render(container, ['新'], draw, '无');
    stale.click();
    assert.equal(container.textContent,'新');
    list.render(container, [], draw, '无');
    assert.equal(container.textContent,'无');
    list.render(body, Array(90).fill('打开'), draw, '无');
    list.clear();
    body.querySelector('button').click();
    assert.equal(body.querySelectorAll('span').length,16);
});
