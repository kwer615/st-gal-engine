export function mobileLayout(ROOT_ID) {
    const phone = `#${ROOT_ID}:is(.is-mobile-portrait,.is-mobile-native-landscape)`;
    return `/* Only the stage changes direction. Background layers remain full bleed. */
body.dl-gal-stage-active :is(#top-bar,#top-settings-holder,#form_sheld,#send_form) {
  visibility: hidden !important;
  pointer-events: none !important;
}
#${ROOT_ID} .dl-gal-direction { margin: 8px 0; gap: 3px; }
#${ROOT_ID} .dl-gal-direction button { min-width:0; min-height:38px; padding:5px 1px; font-size:12px; }
#${ROOT_ID} .dl-gal-direction button[aria-pressed=true] {
  color:var(--gal-ink);
  background:color-mix(in srgb,var(--gal-accent) 22%,var(--gal-chip-bg));
  border-color:color-mix(in srgb,var(--gal-accent) 55%,transparent);
}
#${ROOT_ID} .dl-gal-screen-title { display:flex; justify-content:space-between; gap:6px; align-items:center; }
#${ROOT_ID} [data-gal-fullscreen][hidden] { display:none !important; }
#${ROOT_ID} [data-s-screen] { min-height:32px; padding:4px 10px; }
#${ROOT_ID} [data-gal-screen-note] { line-height:1.5; }
#${ROOT_ID} [data-gal-fullscreen] svg { fill:none; stroke:currentColor; stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round; }
#${ROOT_ID} [data-gal-fullscreen][aria-pressed=true] .gal-expand,
#${ROOT_ID} [data-gal-fullscreen][aria-pressed=false] .gal-fold { display:none; }

#${ROOT_ID}.is-mobile-portrait,
#${ROOT_ID}.is-mobile-native-landscape {
  --edge-t: env(safe-area-inset-top,0px);
  --edge-r: env(safe-area-inset-right,0px);
  --edge-b: env(safe-area-inset-bottom,0px);
  --edge-l: env(safe-area-inset-left,0px);
  --gt:var(--edge-t); --gr:var(--edge-r); --gb:var(--edge-b); --gl:var(--edge-l);
  --gw:var(--gal-view-w); --gh:var(--gal-view-h);
  --bar:calc(50px + var(--gt));
  --read-size:clamp(13px,calc(var(--gw) * .037),15px);
  --ctrl:clamp(34px,calc(var(--gw) * .096),40px);
  position:fixed !important;
  inset:var(--gal-view-y) auto auto var(--gal-view-x) !important;
  width:var(--gw) !important; height:var(--gh) !important;
  max-width:none !important; max-height:none !important;
  margin:0 !important; padding:0 !important; border:0 !important;
  z-index:2147483000 !important;
  overflow:hidden !important; border-radius:0 !important;
  transform-origin:0 0; transform:none;
  overscroll-behavior:contain;
  -webkit-text-size-adjust:100%; text-size-adjust:100%;
}
#${ROOT_ID}.is-mobile-native-landscape {
  --bar:calc(46px + var(--gt));
  --read-size:clamp(12.5px,calc(10px + var(--gh) * .009),14px);
  --ctrl:clamp(33px,calc(var(--gh) * .094),38px);
}
#${ROOT_ID}[data-gal-rotation="90"] {
  transform:translateX(var(--gh)) rotate(90deg) !important;
  --gt:var(--edge-r); --gr:var(--edge-b); --gb:var(--edge-l); --gl:var(--edge-t);
}
#${ROOT_ID}[data-gal-rotation="-90"] {
  transform:translateY(var(--gw)) rotate(-90deg) !important;
  --gt:var(--edge-l); --gr:var(--edge-t); --gb:var(--edge-r); --gl:var(--edge-b);
}
${phone} :is(.dl-gal-topbar,.dl-gal-bottom,.dl-gal-choices,.dl-gal-dialog,.dl-gal-inputbar,.dl-gal-tools,.dl-gal-icon-btn,.dl-gal-drawer,.dl-gal-scene-pill) {
  box-sizing:border-box; min-width:0;
}
${phone} .dl-gal-topbar {
  flex:0 0 auto; gap:5px; isolation:isolate;
  padding:calc(var(--gt) + 5px) calc(var(--gr) + 8px) 3px calc(var(--gl) + 8px);
}
${phone} .dl-gal-scene-pill { max-width:45%; flex:0 1 auto; padding:5px 8px; font-size:11px; gap:5px; }
${phone} .dl-gal-scene-pill [data-gal-scene-text] { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
${phone} .dl-gal-tools {
  flex:none; max-width:none; gap:1px; padding:2px; border-radius:12px;
  overflow:visible; touch-action:manipulation;
}
${phone} .dl-gal-icon-btn { height:var(--ctrl); width:var(--ctrl); flex:none; padding:0; }
${phone} .dl-gal-icon-btn svg { width:16px; height:16px; }
${phone} [data-gal-exit] { order:-4; }
${phone} [data-gal-settings] { order:-3; }
${phone} .dl-gal-tools [data-gal-fullscreen] { order:-2; }
${phone} .dl-gal-bottom {
  gap:5px; min-height:0; flex:0 1 auto;
  padding:0 calc(var(--gr) + 8px) calc(var(--gb) + 7px) calc(var(--gl) + 8px);
}
${phone} :is(.dl-gal-dialog,.dl-gal-inputbar,.dl-gal-choices) {
  width:100%; max-width:760px; min-width:0;
}
${phone} .dl-gal-dialog {
  min-height:min(106px,calc(var(--gh) * .20)); max-height:calc(var(--gh) * .32);
  padding:10px 12px; gap:4px; border-radius:15px;
}
${phone} .dl-gal-dialog-head { margin:0; gap:6px; min-height:0; }
${phone} .dl-gal-speaker { font-size:calc((var(--read-size) + 1px) * var(--gal-font-scale)); overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
${phone} .dl-gal-text {
  font-size:max(12px,calc(var(--read-size) * var(--gal-font-scale))); line-height:1.63;
  max-height:none; min-height:0; overflow:auto; overscroll-behavior:contain;
}
${phone} .dl-gal-footer { font-size:10px; margin:0; line-height:1.25; gap:7px; padding-top:1px; min-height:18px; overflow:visible; }
${phone} .dl-gal-choices { gap:5px; max-height:clamp(36px,calc(var(--gh) * .21),130px); overflow:auto; overscroll-behavior:contain; }
${phone} .dl-gal-choice-card { max-width:100%; min-width:0; flex-shrink:0; border-radius:16px; }
${phone} .dl-gal-choice-btn { font-size:calc(12.5px * var(--gal-font-scale)); padding:6px 10px; min-height:34px; min-width:0; white-space:normal; overflow-wrap:anywhere; }
${phone} .dl-gal-choice-send { min-width:36px; flex:none; padding:0 8px; }
${phone} .dl-gal-inputbar { flex:none; padding:4px 7px; gap:5px; border-radius:13px; }
${phone} .dl-gal-inputbar textarea {
  font-size:14px !important; line-height:1.4; padding:3px 4px !important; min-height:24px;
  max-height:clamp(36px,calc(var(--gh) * .16),90px); box-sizing:border-box;
}
${phone} :is(.dl-gal-send-btn,.dl-gal-reroll-btn) { width:var(--ctrl); height:var(--ctrl); min-width:0; padding:0; flex:none; }
#${ROOT_ID}.is-mobile-native-landscape .dl-gal-bottom { gap:4px; padding-bottom:calc(var(--gb) + 5px); }
#${ROOT_ID}.is-mobile-native-landscape .dl-gal-dialog {
  padding:7px 12px; gap:3px; border-radius:12px; min-height:min(86px,calc(var(--gh) * .24)); max-height:calc(var(--gh) * .35);
}
#${ROOT_ID}.is-mobile-native-landscape .dl-gal-text { line-height:1.5; }
#${ROOT_ID}.is-mobile-native-landscape .dl-gal-inputbar { padding:3px 6px; border-radius:11px; }
${phone} .dl-gal-drawer {
  inset:calc(var(--bar) + 6px) calc(var(--gr) + 8px) calc(var(--gb) + 7px) calc(var(--gl) + 8px);
  width:auto; max-width:none; border-radius:14px;
}
#${ROOT_ID}.is-mobile-native-landscape .dl-gal-drawer {
  left:auto; width:min(420px,calc(var(--gw) - var(--gl) - var(--gr) - 16px),max(320px,calc(var(--gw) * .55)));
}
${phone} .dl-gal-drawer-head { padding:4px 10px; font-size:13px; }
${phone} .dl-gal-drawer-body { padding:8px; min-height:0; font-size:13px; scrollbar-gutter:auto; overflow-anchor:none; }
${phone} .dl-gal-s-tabs { gap:2px; padding:3px; margin-bottom:7px; }
${phone} .dl-gal-s-tab { font-size:12px; min-height:36px; padding:4px 1px; }
${phone} .dl-gal-s-section { padding:8px; margin-bottom:7px; }
${phone} .dl-gal-s-row { font-size:12px; }
${phone} .dl-gal-opening-layer { inset:calc(var(--bar) + 4px) var(--gr) var(--gb) var(--gl); }
${phone} .dl-gal-tip-pop { max-width:calc(var(--gw) - var(--gr) - var(--gl) - 20px); }
${phone}.is-gal-compact .dl-gal-dialog { padding:4px 9px; min-height:0; max-height:calc(var(--gh) * .4); }
${phone}.is-gal-compact:has(.dl-gal-inputbar:focus-within) :is(.dl-gal-topbar,.dl-gal-choices) { display:none; }
${phone}.is-gal-compact .dl-gal-drawer { top:calc(var(--gt) + 4px); }
@supports (-webkit-touch-callout:none) {
  ${phone} :is(.dl-gal-inputbar textarea,.dl-gal-drawer input,.dl-gal-drawer select) { font-size:16px !important; }
}

#${ROOT_ID} [data-gal-keyboard], #${ROOT_ID} [data-gal-more], #${ROOT_ID} [data-gal-fold-input], #${ROOT_ID} [data-gal-mobile-stop],
#${ROOT_ID} [data-gal-tray] { display:none; }
${phone} { --gal-glass-blur:none; --phone-panel:rgba(19,26,42,.89); --phone-line:rgba(221,230,255,.18); }
${phone}[data-theme="light"] { --phone-panel:rgba(249,251,255,.91); --phone-line:rgba(36,55,90,.17); }
${phone} :is(.dl-gal-tools,.dl-gal-scene-pill,.dl-gal-dialog,.dl-gal-drawer,.dl-gal-choice-card,.dl-gal-tray) {
  background:var(--phone-panel); border:1px solid var(--phone-line);
  -webkit-backdrop-filter:none; backdrop-filter:none;
  box-shadow:0 3px 10px rgba(5,9,23,.12);
}
${phone} .dl-gal-dialog { will-change:auto; transform:none; }
${phone} .dl-gal-dialog::before { content:none; }
${phone} .dl-gal-tools-sep { display:none; }
${phone} .dl-gal-tray:not([hidden]) {
  display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:3px; padding:6px;
  position:absolute; top:100%; right:calc(var(--gr) + 8px);
  width:min(300px,calc(var(--gw) - var(--gl) - var(--gr) - 16px));
  max-height:calc(var(--gh) - var(--bar) - var(--gb) - 10px); overflow-y:auto;
  background:var(--gal-glass-bg-strong); border-radius:15px; color:var(--gal-ink);
  pointer-events:auto; box-sizing:border-box; overscroll-behavior:contain;
}
${phone} .dl-gal-tray .dl-gal-icon-btn {
  width:100%; height:52px; flex-direction:column; gap:5px; color:var(--gal-ink);
}
${phone} .dl-gal-tray .dl-gal-icon-btn::after { content:attr(data-short-label); font-size:11px; line-height:1.1; }
${phone} [data-gal-more], ${phone} [data-gal-fold-input],
${phone}:not(.is-composing) :is([data-gal-keyboard],[data-gal-mobile-stop]:not([hidden])) {
  display:inline-flex; align-items:center; justify-content:center; touch-action:manipulation;
}
${phone}:not(.is-composing) .dl-gal-inputbar, ${phone}.is-composing .dl-gal-choices { display:none; }
${phone} .dl-gal-next-dot { margin-left:auto; }
${phone} .dl-gal-footer .dl-gal-icon-btn {
  margin:-7px 0; height:34px; width:38px; color:var(--gal-accent); border-radius:9px;
}
${phone} .dl-gal-footer .dl-gal-icon-btn svg { width:21px; height:21px; }
${phone} [data-gal-mobile-stop] { color:#f88884 !important; }
${phone} [data-gal-keyboard].has-draft::after {
  content:""; width:5px; height:5px; background:currentColor; border-radius:50%;
  position:absolute; right:3px; top:5px;
}
${phone} :is([data-gal-keyboard],[data-gal-fold-input],[data-gal-more]) svg { fill:none; stroke:currentColor; stroke-width:1.7; stroke-linejoin:round; stroke-linecap:round; }
${phone} .dl-gal-drawer-body > * { flex-shrink:0; }
${phone} .dl-gal-load-next { min-height:34px; }
${phone} .dl-gal-inputbar { box-shadow:none !important; }
${phone}.is-gal-compact:not(.is-composing) .dl-gal-footer { display:flex; }
${phone}.is-gal-compact.is-composing .dl-gal-footer { display:none; }
${phone}.is-gal-compact.is-composing .dl-gal-actors { visibility:hidden; }

/* Reserve a real row between the toolbar and dialogue. A rotation or a
   differently sized reply only changes the available space, never the scene. */
${phone} .dl-gal-actors {
  position:relative; inset:auto; flex:1 1 0; min-height:0;
  margin:0 calc(var(--gr) + 3px) 0 calc(var(--gl) + 3px);
}
${phone}.is-ui-hidden .dl-gal-actors { position:absolute; inset:var(--gt) 0 var(--gb); }
${phone} .dl-gal-actor {
  height:100% !important; bottom:0 !important;
  left:var(--gal-phone-left,50%); width:var(--gal-phone-width,96%); max-height:100%; max-width:100%;
  transition:opacity .13s ease-out;
}
${phone} .dl-gal-actor.is-entered:not(.is-exiting) { transform:translateX(-50%); }
${phone} .dl-gal-actor img { width:100%; height:100%; object-fit:contain; object-position:center bottom; }
${phone} .dl-gal-actor img.is-full-body, ${phone} .dl-gal-actor.is-full-body img { -webkit-mask-image:none; mask-image:none; }
${phone} .dl-gal-actor img.is-half-body, ${phone} .dl-gal-actor img.is-three-quarter,
${phone} .dl-gal-actor:is(.is-half-body,.is-three-quarter) img {
  -webkit-mask-image:linear-gradient(#000 calc(100% - 12px),transparent); mask-image:linear-gradient(#000 calc(100% - 12px),transparent);
}
${phone} .dl-gal-actor.is-active img.is-shown { filter:none; }
${phone} .dl-gal-actor.is-dimmed img.is-shown { filter:none; opacity:.66; }
${phone} .dl-gal-actor.is-exiting { transition:opacity .13s; transform:translateX(-50%) !important; }
`;
}
