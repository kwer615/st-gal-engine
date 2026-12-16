import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const src=readFileSync(new URL('../core/stage.js',import.meta.url),'utf8');
function stream(){
    const frames=new Map();
    let id=0;
    const text={nodeValue:'第',nodeType:3,appendData(t){this.nodeValue+=t;}};
    const w={
        textEl:{firstChild:text},currentBeatFullHtml:text.nodeValue,
        typingDone:true,typingRaf:null,streamRun:null,reduceMotion:{matches:false},
        requestAnimationFrame:fn=>{frames.set(++id,fn);return id;},
        cancelAnimationFrame:key=>frames.delete(key),syncChoicesVisibility(){},
        typeBeatHtml(html){w.stopTyping();w.currentBeatFullHtml=html;w.textEl.innerHTML=html;}
    };
    const fn=(a,b)=>src.slice(src.indexOf('function '+a+'('),src.indexOf('function '+b+'(',src.indexOf('function '+a+'(')));
    vm.runInNewContext(fn('stopTyping','cancelAuto')+fn('appendStreamBeat','typeBeatHtml'),w);
    return {w,text,frames,step(now){for(const [key,fn] of [...frames]){frames.delete(key);fn(now);}}};
}
test('stream appends graphemes to one node across overlapping updates and duplicates',()=>{
    const {w,text,frames,step}=stream();
    w.appendStreamBeat('第一章，车站见。');
    step(0);
    const first=text.nodeValue;
    assert.ok(first.startsWith('第一') && first.length<'第一章，车站见。'.length);
    const target='第一章，车站见。🌧️等你。';
    w.appendStreamBeat(target);
    w.appendStreamBeat(target);
    assert.equal(frames.size,1);
    for(let i=1;i<=20;i++){
        step(i*16);
        assert.ok(target.startsWith(text.nodeValue));
        assert.ok(!text.nodeValue.endsWith('🌧'));
    }
    assert.equal(text.nodeValue,target);
    assert.equal(w.typingDone,true);
    assert.equal(w.textEl.innerHTML,undefined);
});
test('corrected or styled output cancels the previous append and preserves the HTML renderer',()=>{
    const {w,text,step,frames}=stream();
    w.appendStreamBeat('第二章，前文。');
    w.appendStreamBeat('<b>第三章</b>');
    step(16);
    assert.equal(frames.size,0);
    assert.equal(text.nodeValue,'第');
    assert.equal(w.textEl.innerHTML,'<b>第三章</b>');
});
