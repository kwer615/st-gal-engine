// Desktop keeps the director's blocking. Phones use the remaining space
// between the toolbar and the dialogue, with a full seat per visible actor.
export function placeActor(el, slot, index, count) {
    const set = (key, value) => {
        if (el.style.getPropertyValue(key) !== value) el.style.setProperty(key, value);
    };
    set('--gal-left', slot.left + '%');
    set('--gal-scale', String(slot.scale));
    set('--gal-bottom', slot.bottomVh + 'vh');
    set('--gal-height', slot.heightCss);
    set('--gal-phone-left', (index + 0.5) * 100 / count + '%');
    set('--gal-phone-width', 96 / count + '%');
}

// The input node and all toolbar buttons live for the entire stage session.
// Moving an existing button keeps its icon state and input/press handlers.
export function mountStageControls({stage, input, closeDrawer, stop, fit}) {
    const get = selector => stage.querySelector(selector);
    const keyboard = get('[data-gal-keyboard]');
    const fold = get('[data-gal-fold-input]');
    const stopButton = get('[data-gal-mobile-stop]');
    const more = get('[data-gal-more]');
    const tray = get('[data-gal-tray]');
    const actions = ['prev','skip','log','bg-pick','wardrobe','opening','theme','hide-ui']
        .map(name => get('[data-gal-' + name + ']'));
    const names = ['上一句','快进','回顾','场景','衣橱','开局','主题','隐藏'];
    actions.forEach((button, i) => { button.dataset.shortLabel = names[i]; });
    const slots = actions.map(button => button.nextSibling);
    const toolbar = more.parentNode;
    let mobile = false, expanded = false, menu = false;

    function showMenu(on) {
        if (menu === on) return;
        menu = on;
        tray.hidden = !on;
        more.setAttribute('aria-expanded',String(on));
        more.classList.toggle('is-active',on);
    }
    function collapse() {
        if (!expanded) return false;
        expanded = false;
        input.blur?.();
        stage.classList.remove('is-composing');
        keyboard.setAttribute('aria-expanded','false');
        return true;
    }
    function reveal() {
        if (!mobile) return;
        showMenu(false);
        closeDrawer();
        expanded = true;
        stage.classList.add('is-composing');
        keyboard.setAttribute('aria-expanded','true');
        fit();
        // Use the original tap so mobile browsers can open the IME.
        input.focus?.({preventScroll:true});
    }
    function mode(phone) {
        if (mobile === phone) return;
        mobile = phone;
        if (phone) {
            for (const button of actions) tray.appendChild(button);
        } else {
            reset();
            for (let i=actions.length-1;i>=0;i--) toolbar.insertBefore(actions[i],slots[i]);
        }
    }
    function reset() {
        collapse();
        showMenu(false);
    }
    function dismiss() {
        if (menu) { showMenu(false);return true; }
        return collapse();
    }
    function updateDraft() {
        keyboard.classList.toggle('has-draft',!!input.value.trim());
    }
    keyboard.addEventListener('click',reveal);
    fold.addEventListener('click',collapse);
    stopButton.addEventListener('click',stop);
    more.addEventListener('click',()=>{
        collapse();
        if (!menu) closeDrawer();
        showMenu(!menu);
    });
    stage.addEventListener('click',event=>{
        if (!mobile) return;
        const target=event.target;
        if (target.closest?.('[data-gal-more]')) return;
        if (target.closest?.('.dl-gal-topbar')) {
            showMenu(false);
            collapse();
        }
    },true);
    return {
        mode,reset,dismiss,collapse,reveal,updateDraft,
        canMeasure:()=>!mobile || expanded,
        generating:on=>{ stopButton.hidden=!on; },
    };
}

// Only render the next batch as the user approaches the end of the drawer.
// Older engines still get a working load button without IntersectionObserver.
export function createDrawerList(body) {
    const Intersection = body.ownerDocument?.defaultView?.IntersectionObserver;
    let observer, token=0;
    function clear() {
        ++token;
        observer?.disconnect();
        observer=null;
    }
    function render(container,items,draw,empty) {
        if (!body.contains(container)) return;
        clear();
        const current=token;
        let start=0;
        const more=body.ownerDocument.createElement('button');
        more.type='button';
        more.className='dl-gal-s-btn dl-gal-load-next';
        more.textContent='继续加载';
        function append(){
            if (current!==token || !body.contains(container)) return;
            const end=Math.min(items.length,start+16);
            const html=[];
            for(;start<end;start++)html.push(draw(items[start],start));
            if (!more.parentNode) {
                container.innerHTML=html.join('') || empty;
                if (end<items.length)container.appendChild(more);
            } else {
                more.insertAdjacentHTML('beforebegin',html.join(''));
            }
            if (end===items.length) {
                more.remove();
                clear();
            }
        }
        append();
        if (current !== token) return;
        more.addEventListener('click',append);
        if (Intersection) {
            observer=new Intersection(entries=>{
                if(entries.some(e=>e.isIntersecting))append();
            },{root:body,rootMargin:'0px 0px 160px'});
            observer.observe(more);
        }
    }
    return {clear,render};
}
