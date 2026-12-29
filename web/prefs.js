// Preferences from File > Preferences (the Settings window): the view defaults and animation effects.
// Saved in the browser; the window options are sent to the desktop app.
const PF_KEY = 'p3i.prefs';
const PF_DEF = { units: 'in', zoom: 'fit', layout: 'single', always: false, fullscreen: false, center: false, resize: false, hideMenu: false, anim: true, ask: true, colour: 'festive', marks: { margin: 0.125, length: 0.25, width: 0.25, color: 'reg' }, cutter: { hOff: 0, vOff: 0, size: 8, color: 'black', relative: true, side: 'left', top: 'top', posH: 'below', posV: 'right', printOn: 'front' } };
function pfLoad() { try { return Object.assign({}, PF_DEF, JSON.parse(localStorage.getItem(PF_KEY) || '{}')); } catch (e) { return Object.assign({}, PF_DEF); } }
// The default zoom and page layout, when "Always use my default zoom and page layout" is on
function pfApplyView(p) {
  if (!p.always) return;
  try { setZoom(p.zoom === '1' ? 1 : p.zoom); } catch (e) {}
  try { setScroll(p.layout === 'scroll'); } catch (e) {}
}
// Animation effects off: no transitions or animations in the tool
function pfApplyAnim(p) { document.documentElement.classList.toggle('noanim', !p.anim); }
// Colour style: Festive colours each drop-down option (and the tool icons, in the CSS); Standard leaves them plain
const PF_FEST = ['#a21caf', '#15803d', '#b45309', '#1d4ed8', '#7c3aed', '#0f766e', '#0e7490'];   // no reds: red is only for required input
// Closed box: a must-choose box (data-req) is red until a choice is made; other boxes are black until a choice is made; a made choice takes its festive colour
function pfColourOne(sel) { const on = document.documentElement.classList.contains('festive'); const lay = on && MODE === 'layout';   // 7.19.9: Layout uses its own slate for chosen values and the chosen option
  [...sel.options].forEach((o, i) => { o.style.backgroundColor = ''; o.style.color = lay ? (i === sel.selectedIndex ? 'var(--magtxt)' : '') : (on ? PF_FEST[i % PF_FEST.length] : ''); });
  const i = sel.selectedIndex; let c = ''; if (i <= 0) c = sel.hasAttribute('data-req') ? '#dc2626' : (on ? 'var(--ink)' : ''); else c = lay ? 'var(--magtxt)' : (on ? PF_FEST[i % PF_FEST.length] : ''); sel.style.color = c; }
function pfColourAll() { document.querySelectorAll('select').forEach(pfColourOne); }
function pfApplyColour(p) { document.documentElement.classList.toggle('festive', p.colour !== 'standard'); pfColourAll(); }
document.addEventListener('pointerdown', e => { const s = e.target.closest && e.target.closest('select'); if (s) pfColourOne(s); }, true);
document.addEventListener('change', e => { if (e.target && e.target.tagName === 'SELECT') pfColourOne(e.target); }, true);
(function () { const s = document.createElement('style'); s.textContent = 'html.noanim *,html.noanim *::before,html.noanim *::after{transition:none!important;animation:none!important}'; document.head.appendChild(s); })();
addEventListener('message', e => { if (e.data && e.data.p3iPrefs) { const p = Object.assign({}, PF_DEF, e.data.p3iPrefs); pfApplyAnim(p); pfApplyView(p); pfApplyColour(p); window.TM = p.marks; window.TC = p.cutter; } });
pfApplyAnim(pfLoad());
window.TM = pfLoad().marks;   // trim mark settings used by the engine
window.TC = pfLoad().cutter;   // cutter number settings used by the engine
pfApplyView(pfLoad());
document.documentElement.classList.toggle('festive', pfLoad().colour !== 'standard');
addEventListener('DOMContentLoaded', () => pfApplyColour(pfLoad()));
// a yes/no question in the themed dialog of the app shell (7.18.7); falls back to the browser box only outside the app
function p3iAskUI(msg, ok, cancel) {
  const top = window.parent && window.parent !== window && window.parent.p3iConfirm ? window.parent : null;
  return top ? top.p3iConfirm(msg, ok, cancel) : Promise.resolve(window.confirm(msg));
}

/* ---------- measurements: inches, millimetres or centimetres ----------
   Lengths are kept in inches inside the tool. Every field whose label shows "(in)" is shown in the
   chosen unit, and its value is converted when typed or set. Labels and info bars follow the same unit. */
(function units() {
  const dValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  const NUM = /\d*\.?\d+/g;
  const toDisp = t => String(t == null ? '' : t).replace(NUM, m => E.fmtN(+m));
  const toIn = t => String(t == null ? '' : t).replace(NUM, m => String(+(E.parseN(m)).toFixed(6)));
  const LAB = /\((?:in|mm|cm)(?=[,)])/;
  function wrap(el) {
    if (el._unWrap || el.tagName !== 'INPUT') return;
    if (['checkbox', 'radio', 'file', 'range', 'hidden', 'color', 'button', 'submit'].includes(el.type)) return;
    el._unWrap = true;
    el._inch = dValue.get.call(el);
    if (el.type === 'number') el.step = 'any';
    else el.setAttribute('inputmode', 'decimal');
    Object.defineProperty(el, 'value', {
      configurable: true,
      get() { return this._inch == null ? '' : this._inch; },
      set(v) { this._inch = v == null ? '' : String(v); dValue.set.call(this, toDisp(this._inch)); }
    });
    dValue.set.call(el, toDisp(el._inch));
  }
  let queued = false;
  function sync() {
    queued = false;
    document.querySelectorAll('input').forEach(el => {
      if (el._unWrap) return;
      const lab = el.closest('label');
      if (lab && /\((?:in|mm|cm)(?=[,)])/.test(lab.textContent)) wrap(el);
    });
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const hits = []; let n;
    while ((n = w.nextNode())) if (LAB.test(n.nodeValue)) hits.push(n);
    // write only when the text changes: writing the same text again fires another mutation, which would queue another scan
    hits.forEach(t => { const nv = t.nodeValue.replace(/\((?:in|mm|cm)(?=[,)])/g, '(' + E.us()); if (nv !== t.nodeValue) t.nodeValue = nv; });
  }
  // the preview redraws its sheets often; those changes never hold unit labels, so they do not trigger the scan
  const PREVIEW = '#cards, #book, #slist';
  const inPreview = n => { const el = n && (n.nodeType === 1 ? n : n.parentElement); return !!(el && el.closest && el.closest(PREVIEW)); };
  const queue = recs => {
    if (recs && recs.length && recs.every(r => inPreview(r.target) && [...r.addedNodes, ...r.removedNodes].every(inPreview))) return;
    if (!queued) { queued = true; setTimeout(sync, 0); }
  };
  // read the typed text into the inch value before the page's own handlers run
  document.addEventListener('input', e => { const el = e.target; if (el && el._unWrap) el._inch = toIn(dValue.get.call(el)); }, true);
  document.addEventListener('change', e => { const el = e.target; if (el && el._unWrap) { el._inch = toIn(dValue.get.call(el)); dValue.set.call(el, toDisp(el._inch)); } }, true);
  // rebuild what is drawn from the unit: paper list, size boxes, info bars
  function refresh() {
    document.querySelectorAll('input').forEach(el => { if (el._unWrap) dValue.set.call(el, toDisp(el._inch)); });
    sync();
    try { if (typeof paintPaper === 'function') { $('paperSel').innerHTML = ''; paintPaper(); } } catch (e) {}
    try { if (typeof showWH === 'function') { $('sizeUnit').value = E.getUnit(); showWH(); } } catch (e) {}
    try { if (typeof paintSizeHint === 'function') paintSizeHint(); } catch (e) {}
    try { if (typeof schedule === 'function') schedule(); } catch (e) {}
  }
  function apply(u) {
    if (!E.UNITS[u] || u === E.getUnit()) { sync(); return; }
    E.setUnit(u);
    refresh();
  }
  window.p3iApplyUnits = apply;
  window.p3iUnit = () => E.getUnit();
  new MutationObserver(queue).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  const start = pfLoad().units;
  if (E.UNITS[start] && start !== E.getUnit()) { E.setUnit(start); refresh(); }
  sync();
  document.addEventListener('DOMContentLoaded', sync);
  // the Settings window sends the choice to each open frame; other tabs of the same origin see the storage change
  addEventListener('message', e => { if (e.data && e.data.p3iPrefs && e.data.p3iPrefs.units) apply(e.data.p3iPrefs.units); });
  addEventListener('storage', e => { if (e.key === PF_KEY) { try { apply(pfLoad().units); } catch (x) {} } });
})();

// Find tools and commands (Ctrl+K in the window): runs one of the job's own buttons
const CMD_IDS = ['printBtn', 'zIn', 'zOut', 'zFit', 'z100', 'next', 'prev', 'infoT', 'pgT', 'cutT', 'spotT', 'newJob', 'tplB', 'savePreset', 'cutB', 'saveOut', 'saveDesign'];
addEventListener('message', e => { if (e.data && CMD_IDS.includes(e.data.p3iCmd)) { const b = document.getElementById(e.data.p3iCmd); if (b && !b.disabled) b.click(); } });


/* Bars (Customizable look): the preview toolbar, the section rail and the options panel can float anywhere on
   the canvas or dock to any edge. Drag a bar by its handle; drop it near an edge to dock it there. Every bar can
   roll up to its handle and be resized from its inner edge; the toolbar and rail switch between icons and labels. */
(function bars() {
  const KEY = k => 'p3i.bar.' + k;
  const pdf = () => document.body.dataset.look === 'pdf';
  const EDGE = 26, HANDLE = 26, HANDLE_V = 34, ZONE_V = 110, ZONE_H = 70;
  const ORDER = ['top', 'rail', 'opts'];
  const DEF = {
    top:  { mode: 'dock',  side: 'top',   v: 150, h: 56,  min: { v: 120, h: 44 },  max: { v: 320, h: 240 } },
    rail: { mode: 'float', side: 'right', v: 96,  h: 64,  min: { v: 96, h: 48 },   max: { v: 220, h: 160 } },
    opts: { mode: 'float', side: 'right', v: 380, h: 320, min: { v: 260, h: 180 }, max: { v: 640, h: 600 } }
  };
  const TITLE = { top: 'Toolbar', rail: 'Sections', opts: 'Options' };
  const SVG = d => '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const I = {
    float: SVG('<rect x="2.5" y="5.5" width="8" height="8" rx="1.2"/><path d="M5.5 2.5h8v8"/>'),
    dock: SVG('<rect x="2" y="2" width="12" height="12" rx="1.5"/><path d="M10.5 2v12"/>'),
    chev: SVG('<path d="M4 9.5l4-4 4 4"/>'),
    icons: SVG('<rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="9" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="2.5" y="9" width="4.5" height="4.5" rx="1"/><rect x="9" y="9" width="4.5" height="4.5" rx="1"/>'),
    text: SVG('<path d="M3 4h10M3 8h10M3 12h7"/>')
  };
  // icons for the toolbar buttons (shown when the toolbar is set to icons)
  const TOPI = {
    editDoc: '<path d="M4 2.5h5.5L13 6v7.5H4z"/><path d="M9.5 2.5V6H13"/>',
    zFit: '<path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/>',
    z100: '<text x="8" y="11.5" font-size="7.5" text-anchor="middle" fill="currentColor" stroke="none" font-family="Segoe UI,sans-serif">1:1</text>',
    pgT: '<path d="M6 2.5L5 13.5M11 2.5L10 13.5M3 6h10.5M2.5 10H13"/>',
    spotT: '<circle cx="6" cy="6.5" r="3.5"/><circle cx="11" cy="10" r="3.5"/>',
    cutT: '<circle cx="4.5" cy="4.5" r="2"/><circle cx="4.5" cy="11.5" r="2"/><path d="M6 6l7 6.5M6 10l7-6.5"/>',
    foldT: '<path d="M2.5 3v10M13.5 3v10M2.5 8h11" stroke-dasharray="2 1.5"/>',
    bindT: '<circle cx="8" cy="4" r="1.3"/><circle cx="8" cy="8" r="1.3"/><circle cx="8" cy="12" r="1.3"/>',
    infoT: '<circle cx="8" cy="8" r="6"/><path d="M8 7.2v4M8 4.6v.1"/>',
    shareB: '<path d="M8 2.5v7.5M5 7l3 3 3-3M3 12.5h10"/>',
    editT2: '<path d="M10.5 2.5l3 3L6 13H3v-3z"/>'
  };
  // the header buttons (Presets, New job, Print) get icons too; their labels stay as hover titles
  const HDRI = {
    tplB: { d: '<rect x="3" y="5" width="10" height="9" rx="1.2"/><path d="M5.5 5V3.5h7V11"/>', t: 'Presets' },
    newJob: { d: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M8 5.5v5M5.5 8h5"/>', t: 'New job' },
    printBtn: { d: '<path d="M5 6V2.5h6V6"/><rect x="2.5" y="6" width="11" height="5" rx="1"/><path d="M5 10h6v3.5H5z"/>', t: 'Print' }
  };
  const TOPI_SEG = { single: '<rect x="3.5" y="3.5" width="9" height="9" rx="1"/>', scroll: '<path d="M3.5 4h9M3.5 8h9M3.5 12h9"/>' };
  const bars = {};
  function getEls() {
    bars.top = document.querySelector('main>section.stage>.bar');
    bars.rail = document.querySelector('main>.mrail');
    bars.opts = document.querySelector('main>aside.ticket');
  }
  function load(n) {
    let s = {}; try { s = JSON.parse(localStorage.getItem(KEY(n)) || '{}') || {}; } catch (e) {}
    return Object.assign({ mode: DEF[n].mode, side: DEF[n].side, collapsed: false, lab: 'text' }, s);
  }
  function save(n, st) { try { localStorage.setItem(KEY(n), JSON.stringify(st)); } catch (e) {} }
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
  const orient = (n, st) => st.mode === 'dock' ? ((st.side === 'top' || st.side === 'bottom') ? 'h' : 'v') : (n === 'top' ? 'h' : 'v');
  const thick = (n, st, o) => o === 'v' ? (st.v || DEF[n].v) : (st.h || DEF[n].h);
  // the chevron turns toward the edge the bar rolls up to; it turns the other way once rolled up
  function chevTurn(st) {
    const roll = st.mode === 'dock' ? ({ top: 0, bottom: 180, left: -90, right: 90 })[st.side] : 0;
    return (st.collapsed ? roll + 180 : roll);
  }
  // content adapts to the bar's size
  function size(n) {
    const el = bars[n]; if (!el) return;
    const r = el.getBoundingClientRect(), v = orient(n, load(n)) === 'v';
    const s = v ? r.width : r.height;
    if (n === 'rail') el.dataset.size = v ? (r.width <= 72 ? 'xs' : (r.width <= 130 ? 's' : 'l')) : 's';
    else el.dataset.size = (v ? r.width < 300 : r.height < 200) ? 'xs' : 'l';
  }
  function apply(n) {
    const el = bars[n]; if (!el) return;
    const st = load(n), on = pdf();
    el.classList.toggle('bar-dock', on && st.mode === 'dock');
    el.classList.toggle('bar-float', on && st.mode !== 'dock');
    el.classList.toggle('bar-collapsed', on && !!st.collapsed);
    if (!on) { el.removeAttribute('data-o'); el.removeAttribute('data-side'); return; }
    const o = orient(n, st);
    el.dataset.o = o;
    el.dataset.side = st.mode === 'dock' ? st.side : 'float';
    el.dataset.lab = st.lab || 'text';
    const edge = st.mode !== 'dock' ? 'r' : ({ left: 'r', right: 'l', top: 'b', bottom: 't' })[st.side];
    const rs = el.querySelector(':scope>.rsz'); if (rs) rs.dataset.edge = edge;
    if (st.mode !== 'dock') {        // floating: position and width; docked geometry is set by layout()
      const fw = st.w ? clamp(st.w, DEF[n].min.v, Math.min(DEF[n].max.v, innerWidth - 40)) : DEF[n].v;
      el.style.width = n === 'top' && !st.w ? '' : fw + 'px';
      el.style.height = '';
      if (typeof st.x === 'number') {
        const x = clamp(st.x, 0, Math.max(0, innerWidth - (n === 'top' && !st.w ? 200 : fw)));
        el.style.left = x + 'px'; el.style.top = clamp(st.y, 0, innerHeight - 40) + 'px'; el.style.right = 'auto'; el.style.bottom = 'auto';
      }
      else { el.style.left = ''; el.style.top = ''; el.style.right = ''; el.style.bottom = ''; }
    }
    const m = el.querySelector('.fgrip [data-a=mode]');
    if (m) { m.innerHTML = st.mode === 'dock' ? I.float : I.dock; m.title = st.mode === 'dock' ? 'Float: undock and move anywhere' : 'Dock: drag to an edge, or click to dock on its last side'; m.setAttribute('aria-label', m.title); }
    const lb = el.querySelector('.fgrip [data-a=lab]');
    if (lb) { lb.innerHTML = st.lab === 'icons' ? I.text : I.icons; lb.title = st.lab === 'icons' ? 'Show labels' : 'Show icons only'; lb.setAttribute('aria-label', lb.title); }
    const f = el.querySelector('.fgrip [data-a=fold]');
    if (f) { f.innerHTML = '<span style="display:inline-flex;transform:rotate(' + chevTurn(st) + 'deg)">' + I.chev + '</span>'; f.title = st.collapsed ? 'Show' : 'Roll up'; f.setAttribute('aria-label', f.title); }
    size(n);
  }
  // docked bars take the window edges in turn; the canvas gets the space they use
  function layout() {
    const main = document.querySelector('main'); if (!main) return;
    if (!pdf()) { ['paddingLeft', 'paddingRight', 'paddingTop', 'paddingBottom'].forEach(p => main.style[p] = ''); return; }
    const mr = main.getBoundingClientRect();
    const R = { x0: 0, x1: innerWidth, y0: mr.top, y1: innerHeight };
    ORDER.forEach(n => {
      const el = bars[n], st = load(n);
      if (!el || st.mode !== 'dock') return;
      const o = orient(n, st), col = !!st.collapsed;
      if (o === 'v') {
        const w = col ? HANDLE_V : thick(n, st, 'v');
        el.style.top = R.y0 + 'px'; el.style.bottom = (innerHeight - R.y1) + 'px'; el.style.height = ''; el.style.width = w + 'px';
        if (st.side === 'left') { el.style.left = R.x0 + 'px'; el.style.right = 'auto'; R.x0 += w; }
        else { el.style.right = (innerWidth - R.x1) + 'px'; el.style.left = 'auto'; R.x1 -= w; }
      } else {
        // a horizontal bar spans the window width; its height is its content unless the user sized it
        el.style.left = R.x0 + 'px'; el.style.right = (innerWidth - R.x1) + 'px'; el.style.width = 'auto';
        // the options panel holds every section, so it never sizes to its content; the others take their content height, capped
        let h = col ? HANDLE : (st.h || 0);
        if (!col && !st.h) {
          if (n === 'opts') h = DEF.opts.h;
          else { el.style.height = 'auto'; h = Math.min(el.offsetHeight, DEF[n].max.h); }
        }
        el.style.height = h + 'px';
        if (st.side === 'top') { el.style.top = R.y0 + 'px'; el.style.bottom = 'auto'; R.y0 += h; }
        else { el.style.bottom = (innerHeight - R.y1) + 'px'; el.style.top = 'auto'; R.y1 -= h; }
      }
    });
    main.style.paddingLeft = R.x0 + 'px';
    main.style.paddingRight = (innerWidth - R.x1) + 'px';
    main.style.paddingTop = (R.y0 - mr.top) + 'px';
    main.style.paddingBottom = (innerHeight - R.y1) + 'px';
  }
  function set(n, patch) { save(n, Object.assign(load(n), patch)); apply(n); layout(); }
  // the drop zone for an edge, shown while a bar is dragged
  let dz = null;
  function zoneAt(x, y) {
    const mr = document.querySelector('main').getBoundingClientRect();
    if (x <= EDGE) return 'left';
    if (x >= innerWidth - EDGE) return 'right';
    if (y >= innerHeight - EDGE) return 'bottom';
    if (y <= mr.top + EDGE) return 'top';
    return null;
  }
  function showZone(side) {
    if (!side) { if (dz) dz.hidden = true; return; }
    const mr = document.querySelector('main').getBoundingClientRect();
    if (!dz) { dz = document.createElement('div'); dz.className = 'dzone'; document.body.appendChild(dz); }
    dz.hidden = false;
    const g = { left: { left: 0, top: mr.top, width: ZONE_V, height: innerHeight - mr.top },
                right: { right: 0, top: mr.top, width: ZONE_V, height: innerHeight - mr.top },
                top: { left: 0, right: 0, top: mr.top, height: ZONE_H },
                bottom: { left: 0, right: 0, bottom: 0, height: ZONE_H } }[side];
    dz.style.cssText = Object.keys(g).map(k => k + ':' + (typeof g[k] === 'number' ? g[k] + 'px' : g[k])).join(';');
    dz.style.position = 'fixed';
  }
  function enable(n) {
    const el = bars[n]; if (!el || el.dataset.bar) return;
    el.dataset.bar = n;
    const g = document.createElement('div');
    g.className = 'fgrip'; g.title = TITLE[n] + ': drag to move, or drag to an edge to dock';
    g.innerHTML = '<span class="gdots" aria-hidden="true">⠿</span><span class="gtitle">' + TITLE[n] + '</span><span class="gbtns"><button type="button" class="fbtn" data-a="mode"></button>' + (n === 'opts' || n.indexOf('sec-') === 0 ? '' : '<button type="button" class="fbtn" data-a="lab"></button>') + '<button type="button" class="fbtn" data-a="fold"></button></span>';
    el.insertBefore(g, el.firstChild);
    const rs = document.createElement('div'); rs.className = 'rsz'; rs.title = 'Drag to resize'; el.appendChild(rs);
    g.querySelector('[data-a=mode]').addEventListener('click', () => {
      const st = load(n);
      if (st.mode === 'dock') { const r = el.getBoundingClientRect(); set(n, { mode: 'float', collapsed: false, x: Math.round(r.left), y: Math.round(r.top) }); }
      else set(n, { mode: 'dock', collapsed: false });
    });
    const lab = g.querySelector('[data-a=lab]');
    if (lab) lab.addEventListener('click', () => set(n, { lab: load(n).lab === 'icons' ? 'text' : 'icons' }));
    g.querySelector('[data-a=fold]').addEventListener('click', () => set(n, { collapsed: !load(n).collapsed }));
    // double-click on the handle rolls the bar up or down; it never moves the bar
    g.addEventListener('dblclick', e => { if (e.target.closest('button')) return; set(n, { collapsed: !load(n).collapsed }); });
    // move: drag the handle; undocking follows the pointer, dropping on an edge docks the bar
    let d = null;
    g.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('button')) return;
      const r = el.getBoundingClientRect();
      d = { x: e.clientX, y: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top, w: r.width, moved: false };
      g.setPointerCapture(e.pointerId); e.preventDefault();
    });
    g.addEventListener('pointermove', e => {
      if (!d) return;
      if (e.buttons === 0) { end(e); return; }          // button released somewhere we did not see
      if (!d.moved) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
        d.moved = true;
        const st = load(n);
        if (st.mode === 'dock') {
          d.ox = Math.min(60, d.w / 2); d.oy = 13;
          const patch = { mode: 'float', collapsed: false, x: Math.round(e.clientX - d.ox), y: Math.round(e.clientY - d.oy) };
          if (orient(n, st) === 'v') patch.w = Math.round(d.w);
          set(n, patch);
        }
      }
      el.style.left = clamp(e.clientX - d.ox, 0, innerWidth - 60) + 'px';
      el.style.top = clamp(e.clientY - d.oy, 0, innerHeight - 40) + 'px';
      el.style.right = 'auto'; el.style.bottom = 'auto';
      showZone(zoneAt(e.clientX, e.clientY));
    });
    const end = e => {
      if (!d) return;
      const was = d; d = null; showZone(null);
      if (!was.moved) return;
      const z = zoneAt(e.clientX, e.clientY);
      if (z) set(n, { mode: 'dock', side: z, collapsed: false });
      else { const r = el.getBoundingClientRect(); set(n, { mode: 'float', x: Math.round(r.left), y: Math.round(r.top) }); }
    };
    g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
    g.addEventListener('lostpointercapture', end);
    // resize: drag the inner edge; docked bars change their thickness, floating bars their width
    let rd = null;
    rs.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      const r = el.getBoundingClientRect(), st = load(n);
      rd = { x: e.clientX, y: e.clientY, w: r.width, h: r.height, dock: st.mode === 'dock', side: st.side, o: orient(n, st) };
      rs.setPointerCapture(e.pointerId); e.preventDefault(); e.stopPropagation();
    });
    rs.addEventListener('pointermove', e => {
      if (!rd) return;
      if (rd.dock) {
        const o = rd.o;
        let t = o === 'v' ? rd.w + (rd.side === 'left' ? e.clientX - rd.x : rd.x - e.clientX)
                          : rd.h + (rd.side === 'top' ? e.clientY - rd.y : rd.y - e.clientY);
        t = clamp(Math.round(t), DEF[n].min[o], DEF[n].max[o]);
        set(n, o === 'v' ? { v: t } : { h: t });
      } else {
        set(n, { w: clamp(Math.round(rd.w + (e.clientX - rd.x)), DEF[n].min.v, DEF[n].max.v) });
      }
    });
    const rend = () => { rd = null; };
    rs.addEventListener('pointerup', rend); rs.addEventListener('pointercancel', rend);
    apply(n);
  }
  // Toolbar buttons get an icon next to their label; the icon shows when the toolbar is set to icons
  function decorateTop() {
    const jobs = [];
    Object.keys(TOPI).forEach(id => { const b = document.getElementById(id); if (b) jobs.push([b, TOPI[id]]); });
    document.querySelectorAll('#scrollSeg [data-v]').forEach(b => { const d = TOPI_SEG[b.dataset.v]; if (d) jobs.push([b, d]); });
    jobs.forEach(([b, d]) => {
      if (b.querySelector(':scope>.tx')) return;          // already wrapped
      // the app may rewrite a button's label; the label is kept in .tx, the icon sits beside it
      const old = [...b.childNodes].filter(c => !(c.nodeType === 1 && (c.classList.contains('ico') || c.classList.contains('tx'))));
      const tx = document.createElement('span'); tx.className = 'tx';
      old.forEach(c => tx.appendChild(c));
      const ic = document.createElement('span'); ic.className = 'ico'; ic.innerHTML = SVG(d);
      b.querySelectorAll(':scope>.ico,:scope>.tx').forEach(c => c.remove());
      b.insertBefore(ic, b.firstChild); b.appendChild(tx);
    });
  }
  // header buttons: icon in .ico, label in .tx (hidden in the Customizable look), hover title with the label
  function decorateHeader() {
    Object.keys(HDRI).forEach(id => {
      const b = document.getElementById(id); if (!b) return;
      const d = HDRI[id];
      if (!b.title) b.title = d.t;
      b.setAttribute('aria-label', b.title);
      b.classList.add('iconize');
      if (b.querySelector(':scope>.tx')) return;          // already wrapped
      const old = [...b.childNodes].filter(c => !(c.nodeType === 1 && (c.classList.contains('ico') || c.classList.contains('tx'))));
      const tx = document.createElement('span'); tx.className = 'tx';
      old.forEach(c => tx.appendChild(c));
      const ic = document.createElement('span'); ic.className = 'ico'; ic.innerHTML = SVG(d.d);
      b.querySelectorAll(':scope>.ico,:scope>.tx').forEach(c => c.remove());
      b.insertBefore(ic, b.firstChild); b.appendChild(tx);
    });
  }
  // floating section panels (Customizable look): one per section the rail opens; they float and dock like the main bars
  function addPanel(id, title, el) {
    const n = 'sec-' + String(id).replace(/[^a-z0-9]/gi, '');
    if (bars[n]) return null;
    let stored = null; try { stored = localStorage.getItem(KEY(n)); } catch (x) {}
    const count = ORDER.filter(k => k.indexOf('sec-') === 0).length;
    DEF[n] = { mode: 'float', side: 'right', v: 360, h: 300, min: { v: 260, h: 140 }, max: { v: 560, h: 640 } };
    TITLE[n] = title;
    if (!stored) save(n, { mode: 'float', side: 'right', collapsed: false, lab: 'text', x: 260 + 28 * count, y: 130 + 28 * count, w: 360 });
    bars[n] = el; if (ORDER.indexOf(n) < 0) ORDER.push(n);
    el.classList.add('bar', 'secbar');
    enable(n); apply(n); layout();
    return { key: n, grip: el.querySelector(':scope>.fgrip') };
  }
  function removePanel(n) {
    const el = bars[n]; if (!el) return;
    el.remove(); delete bars[n];
    const i = ORDER.indexOf(n); if (i >= 0) ORDER.splice(i, 1);
    layout();
  }
  window.p3iPanels = { add: addPanel, remove: removePanel };
  function init() {
    getEls();
    decorateTop();
    decorateHeader();
    // the app may rewrite a header label (for example when a preset is chosen); the icon is put back
    new MutationObserver(() => decorateHeader()).observe(document.body, { childList: true, subtree: true, characterData: true });
    ORDER.forEach(n => { if (bars[n]) enable(n); });
    layout();
    addEventListener('resize', () => { ORDER.forEach(apply); layout(); ORDER.forEach(size); });
    // switching the look re-applies the bars at once
    new MutationObserver(() => { ORDER.forEach(apply); layout(); }).observe(document.body, { attributes: true, attributeFilter: ['data-look'] });
    // the app rewrites some toolbar labels; keep their icons in place
    const top = bars.top; if (top) new MutationObserver(() => decorateTop()).observe(top, { childList: true, subtree: true, characterData: true });
    if (window.ResizeObserver) { const ro = new ResizeObserver(() => ORDER.forEach(size)); ORDER.forEach(n => bars[n] && ro.observe(bars[n])); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

// 7.19.6: the header's bottom strip shows whether the job is ready to export. Red while a required field is empty
// or no artwork is in the canvas; green once everything is filled and the artwork is loaded. Same in every module.
function p3iReadyPaint() {
  const vis = e => e.offsetParent !== null || getComputedStyle(e).position === 'fixed';
  let missing = [...document.querySelectorAll('[data-req]')].some(e => vis(e) && (e.tagName === 'SELECT' ? !e.value : e.classList.contains('req-empty')));
  if (!missing) missing = [...document.querySelectorAll('.req-empty')].some(vis);
  let loaded = true;
  if (MODE === 'image') loaded = !!(IG && IG.src);
  else if (MODE === 'contour') loaded = !!(CT && CT.raster);
  else if (MODE === 'layout' || MODE === 'merge' || MODE === 'mail') { const so = document.getElementById('saveOut'); loaded = !!so && !so.disabled; }
  const ready = !missing && loaded;
  if (document.documentElement.dataset.ready !== (ready ? 'yes' : 'no')) document.documentElement.dataset.ready = ready ? 'yes' : 'no';
}
setInterval(p3iReadyPaint, 400);
