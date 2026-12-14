import test from 'node:test';
import assert from 'node:assert/strict';
import {layoutFor,stageViewport} from '../core/viewport.js';

function phone({width=844,height=390,allow=true,deny=false,webkit=false,mode='auto',existing=false}={}) {
    const events=()=>new EventTarget();
    const doc=events(), root=doc.documentElement={}, stage=events(), win=events();
    const stats={requests:0,exits:0,locks:[],unlocks:0};
    const orientation=events();
    const activation={isActive:false};
    const frameQueue=new Map();
    let seq=0;
    const viewport=Object.assign(events(),{width,height});
    const tick=()=>{for(const [id,f] of frameQueue){frameQueue.delete(id);f();}};
    Object.assign(win,{
        document:doc,visualViewport:viewport,screen:{orientation},navigator:{maxTouchPoints:5,userActivation:activation},
        requestAnimationFrame:f=>{frameQueue.set(++seq,f);return seq;},cancelAnimationFrame:id=>frameQueue.delete(id),
    });
    orientation.lock=async mode=>{stats.locks.push(mode);};
    orientation.unlock=()=>{stats.unlocks++;};
    if(existing)doc.fullscreenElement=root;
    doc.fullscreenEnabled=allow;
    root.requestFullscreen=async options=>{
        assert.equal(options.navigationUI,'hide'); stats.requests++;
        if(deny)throw Error('not allowed');
        doc.fullscreenElement=root;doc.dispatchEvent(new Event('fullscreenchange'));
    };
    doc.exitFullscreen=async()=>{stats.exits++;doc.fullscreenElement=null;doc.dispatchEvent(new Event('fullscreenchange'));};
    if(webkit){
        win.setTimeout=setTimeout;win.clearTimeout=clearTimeout;
        root.webkitRequestFullscreen=()=>{
            stats.requests++;
            queueMicrotask(()=>{
                doc.webkitFullscreenElement=root;
                doc.dispatchEvent(new Event('webkitfullscreenchange'));
            });
        };
        doc.webkitExitFullscreen=()=>{stats.exits++;doc.webkitFullscreenElement=null;};
        delete doc.exitFullscreen;delete root.requestFullscreen;
    }
    const classes=new Set(),css=new Map();
    Object.assign(stage,{ownerDocument:doc,dataset:{},contains:el=>!!el,
        classList:{toggle:(k,v)=>v?classes.add(k):classes.delete(k),remove:(...list)=>list.forEach(k=>classes.delete(k))},
        style:{setProperty:(k,v)=>css.set(k,v),removeProperty:k=>css.delete(k)},
        querySelectorAll:()=>[],querySelector:()=>null});
    const ui=stageViewport(win,stage,{getItem:()=>mode,setItem:(_,v)=>{mode=v;}});
    function turn(w,h){viewport.width=w;viewport.height=h;viewport.dispatchEvent(new Event('resize'));tick();}
    return {stage,ui,activation,turn,doc,stats,css,classes,tick,mode:()=>mode};
}

test('repeated viewport events with the same geometry cause no UI writes', () => {
    const {stage, ui, turn} = phone({width:390, height:844});
    ui.open();
    let writes = 0;
    stage.style.setProperty = () => writes++;
    stage.classList.toggle = () => writes++;
    for (let i = 0; i < 20; i++) turn(390,844);
    assert.equal(writes, 0);
    turn(844,390);
    assert.ok(writes > 0);
    writes = 0;
    turn(844,390);
    assert.equal(writes, 0);
    ui.close();
});

test('phone geometry fits both rotations and retains desktop aspect',()=>{
    for(const [w,h] of [[320,568],[390,844],[844,390],[568,320]]){
        for(const mode of ['portrait','landscape','auto']){
            const l=layoutFor({width:w,height:h,mode,portrait:h>=w,mobile:true});
            assert.equal(l.width*l.height,w*h);
            assert.equal(l.mode,mode==='auto'?(h>=w?'portrait':'landscape'):mode);
            assert.equal(l.mode==='portrait',l.height>=l.width);
            if(mode==='auto')assert.equal(l.rotation,0);
        }
    }
    assert.equal(layoutFor({width:1400,height:800,mode:'portrait',portrait:false,mobile:false}).rotation,0);
});
test('portrait stays portrait when the keyboard changes visual height; controls stay inside viewport',()=>{
    const p=phone({width:390,height:844});
    p.ui.open();p.doc.activeElement={matches:()=>true};p.turn(390,295);
    assert(p.classes.has('is-mobile-portrait'));assert(p.classes.has('is-gal-compact'));
    assert.equal(p.css.get('--gal-view-h'),'295px');assert.equal(p.stats.requests,0);
    p.turn(844,390);assert(p.classes.has('is-mobile-native-landscape'));
    p.turn(390,844);assert(!p.classes.has('is-gal-compact'));p.ui.close();
    p.turn(844,390);assert.equal(p.css.size,0);assert.equal(p.classes.size,0);
});
test('fixed orientation persists and swaps exact dimensions even when fullscreen is unavailable',()=>{
    const p=phone({mode:'unknown',allow:false});p.ui.open();assert.equal(p.ui.preference(),'auto');
    p.ui.select('portrait');assert.equal(p.mode(),'portrait');assert.equal(p.stage.dataset.galRotation,'-90');
    assert.equal(p.css.get('--gal-view-w'),'390px');
    p.turn(390,844);assert.equal(p.stage.dataset.galRotation,'0');
    p.ui.select('landscape');assert.equal(p.stage.dataset.galRotation,'90');assert.equal(p.css.get('--gal-view-h'),'390px');
    p.ui.close();p.ui.open();assert.equal(p.mode(),'landscape');assert.equal(p.stats.requests,0);
});
test('only a stage-owned fullscreen is released, and automatic mode unlocks the screen',async()=>{
    const p=phone();p.activation.isActive=true;p.ui.open();await Promise.resolve();
    assert.equal(p.stats.requests,1);assert.equal(p.stats.locks.length,0);
    p.ui.select('landscape');assert.deepEqual(p.stats.locks,['landscape']);
    p.ui.select('auto');assert.equal(p.stats.unlocks,1);
    p.turn(390,844);assert.equal(p.stats.exits,1);
    p.ui.close();assert.equal(p.stats.exits,1);
    const host=phone({existing:true});host.activation.isActive=true;host.ui.open();
    host.ui.select('landscape');host.ui.close();
    assert.equal(host.stats.exits+host.stats.requests+host.stats.locks.length,0);
});
test('a delayed WebKit fullscreen completion is released even when the stage already closed',async()=>{
    const p=phone({webkit:true});
    p.activation.isActive=true;p.ui.open();p.ui.close();
    await new Promise(resolve=>setTimeout(resolve,0));
    assert.equal(p.stats.requests,1);assert.equal(p.stats.exits,1);assert.equal(p.doc.webkitFullscreenElement,null);
});
test('denied request and manual fullscreen exit do not cause resize loops',async()=>{
    for(const deny of [true,false]){
        const p=phone({deny});p.activation.isActive=true;p.ui.open();await Promise.resolve();
        if(!deny)await p.doc.exitFullscreen();
        p.turn(844,364);p.turn(844,340);
        assert.equal(p.stats.requests,1);assert.equal(p.stage.dataset.galRotation,'0');p.ui.close();
    }
});
