// Stage geometry is measured in visual-viewport CSS pixels. On devices without
// orientation lock we rotate only the stage, never the surrounding Tavern.
const KEY = 'dge_phone_orientation_v1';
const valid = value => ['portrait','landscape'].includes(value) ? value : 'auto';

export function layoutFor({width, height, mobile, mode, portrait}) {
    const vertical = mode === 'auto' ? portrait : mode === 'portrait';
    const rotation = !mobile || portrait === vertical ? 0 : portrait ? 90 : -90;
    return {
        mode: mobile ? (vertical ? 'portrait' : 'landscape') : 'desktop',
        rotation,
        width: rotation ? height : width,
        height: rotation ? width : height,
    };
}

export function stageViewport(win, stage, storage, onPreference, onLayout) {
    const doc = stage.ownerDocument || win.document;
    const root = doc.documentElement;
    const orientation = win.screen?.orientation;
    const vv = win.visualViewport;
    const getFull = () => doc.fullscreenElement || doc.webkitFullscreenElement;
    const request = root?.requestFullscreen || root?.webkitRequestFullscreen;
    const exit = doc.exitFullscreen || doc.webkitExitFullscreen;
    const available = !!(request && exit && (doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled) !== false);
    const listeners = [];
    let preference = 'auto';
    try { preference = valid(storage?.getItem(KEY)); } catch {}
    let active = false, frame = 0, previous, base, keyboardBase;
    const coarse=win.matchMedia?.('(pointer: coarse)');
    const fine=win.matchMedia?.('(pointer: fine)');
    const phoneAgent=/Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(win.navigator?.userAgent || '');
    let owned = false, inFlight = false, allowAuto = false, requestedLock = false, failed = false;
    const listen = (el, type, fn, capture=false) => {
        el?.addEventListener?.(type, fn, capture);
        listeners.push(() => el?.removeEventListener?.(type,fn,capture));
    };
    function measure() {
        const width = Math.round(vv?.width || win.innerWidth || 0);
        const height = Math.round(vv?.height || win.innerHeight || 0);
        if (!width || !height) return;
        const touch = !!(coarse?.matches || (win.navigator?.maxTouchPoints > 0 && !fine?.matches) || phoneAgent);
        const input = stage.contains(doc.activeElement) && doc.activeElement?.matches?.('textarea,input,[contenteditable=true]');
        // Resizing a soft keyboard changes height, sometimes even the CSS orientation.
        // A real turn also changes the available width.
        const anchor = keyboardBase || base;
        const reduced = anchor && Math.abs(anchor.width-width)<35 && height<anchor.height-85;
        if (!reduced) {
            keyboardBase=null;
            base={width,height,portrait:height>=width};
        } else if (input) keyboardBase=anchor;
        const fixed = keyboardBase;
        const portrait = fixed ? fixed.portrait : height>=width;
        const short = Math.min(width, fixed?.height || height);
        const mobile = touch ? short<=1024 : short<=540 && Math.max(width,fixed?.height || height)<=1024;
        return {...layoutFor({width,height,mobile,mode:preference,portrait}),
            touch, keyboard:!!fixed, x:Math.round(vv?.offsetLeft || 0), y:Math.round(vv?.offsetTop || 0)};
    }
    function unlock() {
        if (!requestedLock) return;
        requestedLock=false;
        try { orientation.unlock(); } catch {}
    }
    function syncLock() {
        if (!active || !owned || getFull()!==root || preference!=='landscape' || previous?.mode!=='landscape') {
            unlock(); return;
        }
        if (requestedLock || !orientation?.lock || !orientation.unlock) return;
        requestedLock=true;
        try { Promise.resolve(orientation.lock('landscape')).catch(()=>{}); } catch {}
    }
    function leave() {
        unlock();
        if (!owned || getFull()!==root) return;
        owned=false;
        try { Promise.resolve(exit.call(doc)).catch(()=>{}); } catch {}
    }
    function controls() {
        const full = getFull()===root && owned;
        const expanded = full ? '退出全屏' : '进入全屏';
        for(const btn of stage.querySelectorAll('[data-gal-fullscreen]')){
            btn.hidden=previous?.mode!=='landscape' || !available || (!!getFull() && !full);
            btn.setAttribute('aria-pressed',String(full));
            btn.setAttribute('aria-label',expanded);
            btn.title=expanded;
            if (btn.hasAttribute('data-s-screen') && btn.textContent!==expanded) btn.textContent=expanded;
        }
        for(const btn of stage.querySelectorAll('[data-gal-direction]')){
            btn.setAttribute('aria-pressed',String(btn.dataset.galDirection===preference));
        }
        const note=stage.querySelector('[data-gal-screen-note]');
        if(!note)return;
        const message=previous?.mode!=='landscape' ? '仅在本机生效。横屏时自动铺满舞台。' :
            failed || !available ? '浏览器限制全屏，舞台已铺满可用区域。' :
            full ? '已进入全屏。退出舞台后恢复浏览器界面。' :
            '手机横屏自动全屏。地址栏仍在时，点一下全屏按钮。';
        if(note.textContent!==message)note.textContent=message;
    }
    // Older WebKit only signals completion by event and can return before
    // fullscreenElement is populated. Wait for that signal even on a quick close.
    function webkitEnter(){
        return new Promise((resolve,reject)=>{
            const finish=(error)=>{
                doc.removeEventListener('webkitfullscreenchange',done);
                doc.removeEventListener('webkitfullscreenerror',fail);
                win.clearTimeout(timer);
                if(error)reject(error);
                else resolve();
            };
            const done=()=>finish();
            const fail=()=>finish(new Error('Fullscreen unavailable'));
            const timer=win.setTimeout(fail,2200);
            doc.addEventListener('webkitfullscreenchange',done);
            doc.addEventListener('webkitfullscreenerror',fail);
            try{
                const pending=request.call(root);
                if(getFull()===root)done();
                else pending?.then?.(done,fail);
            }catch{fail();}
        });
    }
    async function enter() {
        if (!active || !available || getFull() || inFlight) return;
        allowAuto=false;
        inFlight=true;
        failed=false;
        try {
            // The host root keeps the card HUD and file dialogs accessible above the stage.
            if (root.requestFullscreen) await request.call(root,{navigationUI:'hide'});
            else await webkitEnter();
            owned = getFull()===root;
            if (!active || previous?.mode!=='landscape') leave();
            else syncLock();
        } catch { failed=true; }
        finally { inFlight=false;controls(); }
    }
    function sync(force=false) {
        if (!active) return;
        const data=measure();
        if (!data) return;
        const {mode,rotation,width,height,x,y,keyboard,touch}=data;
        const mobile=mode!=='desktop';
        const changedMode=mode!==previous?.mode;
        // All three viewport APIs may deliver the same frame on a single turn.
        if(!force && previous && !changedMode && previous.rotation===rotation &&
           previous.width===width && previous.height===height && previous.x===x &&
           previous.y===y && previous.keyboard===keyboard && previous.touch===touch)return;
        if (changedMode) {
            onLayout?.(mobile);
            stage.classList.toggle('is-mobile-portrait',mode==='portrait');
            stage.classList.toggle('is-mobile-native-landscape',mode==='landscape');
            const tools=stage.querySelector('.dl-gal-tools');
            if(tools)tools.scrollLeft=0;
            allowAuto=mode==='landscape' && touch;
            failed=false;
        }
        if(previous?.rotation!==rotation)stage.dataset.galRotation=String(rotation);
        previous=data;
        stage.classList.toggle('is-gal-compact',mobile && (height<260 || (keyboard && height<345)));
        const props={w:width,h:height,x,y};
        for(const [k,v] of Object.entries(props)){
            const key='--gal-view-'+k;
            if(!mobile) stage.style.removeProperty(key);
            else if(stage.style.getPropertyValue?.(key)!==v+'px') stage.style.setProperty(key,v+'px');
        }
        if (mode!=='landscape') leave();
        else {
            syncLock();
            if (allowAuto && win.navigator?.userActivation?.isActive) void enter();
        }
        if(changedMode || force) controls();
    }
    function schedule(){
        if (!active || frame) return;
        frame=win.requestAnimationFrame(()=>{frame=0;sync();});
    }
    function changed(){
        if(getFull()===root && inFlight) owned=true;
        if(getFull()!==root && owned){ owned=false;allowAuto=false;unlock(); }
        if(!active) leave();
        else { controls();schedule(); }
    }
    function select(value) {
        preference=valid(value);
        try{storage?.setItem(KEY,preference);}catch{}
        onPreference?.(preference);
        const scroller=stage.querySelector('[data-gal-drawer-body]');
        if(scroller)scroller.scrollTop=0;
        if (preference==='landscape') allowAuto=true;
        sync(true);
        if (allowAuto && previous?.mode==='landscape' && previous.touch) void enter();
    }
    function command(e){
        const btn=e.target.closest?.('[data-gal-direction],[data-gal-fullscreen]');
        if(btn){
            if(btn.dataset.galDirection)select(btn.dataset.galDirection);
            else if(owned){allowAuto=false;leave();controls();}
            else void enter();
            return;
        }
        if (allowAuto && e.isTrusted && !e.target.closest?.('button,input,select,textarea,a,label,.dl-gal-drawer,.dl-gal-opening-layer,[data-tip]')) void enter();
    }
    function open(){
        if(active){sync();return;}
        active=true;
        for(const target of [win,vv]) listen(target,'resize',schedule);
        listen(vv,'scroll',schedule);
        listen(win,'orientationchange',schedule);
        listen(orientation,'change',schedule);
        listen(win,'pageshow',schedule);
        listen(doc,'fullscreenchange',changed);
        listen(doc,'webkitfullscreenchange',changed);
        listen(stage,'click',command,true);
        sync();
    }
    function close(){
        active=false;
        while(listeners.length)listeners.pop()();
        if(frame)win.cancelAnimationFrame(frame);
        frame=0;
        leave();
        onLayout?.(false);
        previous=base=keyboardBase=null;
        allowAuto=false;
        stage.classList.remove('is-mobile-portrait','is-mobile-native-landscape','is-gal-compact');
        delete stage.dataset.galRotation;
        for(const key of ['w','h','x','y'])stage.style.removeProperty('--gal-view-'+key);
    }
    function tipPosition(rect,tip){
        const {rotation=0,width=win.innerWidth,x=0,y=0}=previous||{};
        const bounds=stage.getBoundingClientRect();
        const left=rotation===90?rect.top-bounds.top:rotation===-90?bounds.bottom-rect.bottom:rect.left-x;
        const top=rotation===90?bounds.right-rect.right:rotation===-90?rect.left-bounds.left:rect.top-y;
        return [Math.max(10,Math.min(width-tip.offsetWidth-10,left)),Math.max(10,top-tip.offsetHeight-8)];
    }
    return {open,close,select,controls,tipPosition,preference:()=>preference};
}
