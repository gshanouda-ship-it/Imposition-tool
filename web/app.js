{
const E = P3IEngine.make(PDFLib, window.fontkit);
const IN = 72;
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// which tab this copy of the tool is: layout, merge or mail (opened from the start menu); 'all' when opened on its own
const MODE = (() => { const m = new URLSearchParams(location.search).get('mode'); return ['layout', 'merge', 'mail', 'contour', 'image', 'box', 'tabs'].includes(m) ? m : 'all'; })();
const cutMode = () => document.body.classList.contains('cutmode');   // the Contour screen is showing
// a preview that is redrawn before the last one finished is cancelled on purpose: not an error
addEventListener('unhandledrejection', e => { if (e.reason && e.reason.name === 'RenderingCancelledException') e.preventDefault(); });
const SHARED_KEYS = ['p3i.presets', 'p3i.sysfonts', 'p3i.fs1', 'p3i.tplHidden', 'p3i.tkw'];
// the Windows app's file bridge: in a tab it lives on the start page around it
const deskApi = () => { try { return window.p3iDesktop || (window.parent !== window && window.parent.p3iDesktop) || null; } catch (e) { return null; } };
// a tab is named after its artwork: "card - Layout"; the start page around it shows the same name
const TAB_KIND = { layout: 'Layout', merge: 'Data Merge', mail: 'Mailings / Labels', contour: 'Contour', image: 'Image Studio' };
let tabNameNow = null;
function nameTab(file) {
  if (MODE === 'all') return;
  const base = String(file || '').replace(/\.[^.\\/]+$/, '').trim(), tn = +new URLSearchParams(location.search).get('n') || 1;
  const t = base ? `${base} - ${TAB_KIND[MODE]}` : TAB_KIND[MODE] + (tn > 1 ? ' ' + tn : '');
  if (t === tabNameNow) return; tabNameNow = t;
  document.title = `${t} · Imposition Tool`;
  const lg = document.querySelector('header .logo'); if (lg && lg.lastChild && lg.lastChild.nodeType === 3) { lg.lastChild.textContent = t; lg.title = t; }
  try { if (window.parent !== window) window.parent.postMessage({ p3iTab: base }, '*'); } catch (e) {}
}
const artName = () => MODE === 'contour' ? (typeof CT !== 'undefined' && CT.name) : (st.files[0] && st.files[0].name) || (MODE === 'mail' && MG.csv && MG.csv.name) || '';
const skey = k => MODE !== 'all' && k.startsWith('p3i.') && !SHARED_KEYS.includes(k) ? 'p3i.' + MODE + '.' + k.slice(4) : k;   // each tab keeps its own settings
const store = { get(k) { try { return JSON.parse(localStorage.getItem(skey(k))); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(skey(k), JSON.stringify(v)); } catch (e) {} } };

/* pdf.js with an inlined worker */
try {
  const b64 = $('pdfworker').textContent.trim();
  const bin = atob(b64); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([u8], { type: 'text/javascript' }));
} catch (e) { console.warn('pdf.js worker', e); }

// Paper sizes from smallest to largest, with the name of each standard size
const PAPERS = [[8.5, 11], [9, 12], [8.5, 14], [11, 17], [12, 18], [13, 19]];
const PAPER_NAME = { '8.5x11': 'US Letter', '8.5x14': 'US Legal', '11x17': 'Tabloid', '12x18': 'Tabloid Extra', '13x19': 'Super B' };
const GENERIC = { rotateBack: true, artRot: '0', layout: 'step', sides: 'double', arrange: 'nupOrder', bookMode: 'trim', binding: 'none', pageSize: '', orient: 'auto' };
const TEMPLATES = [
  ['Step & repeat, double-sided (any paper)', { ...GENERIC }],
  ['Step & repeat, single-sided (any paper)', { ...GENERIC, sides: 'single' }],
  ['N-up, double-sided (any paper)', { ...GENERIC, layout: 'nup', arrange: 'nupFill' }],
  ['N-up, single-sided (any paper)', { ...GENERIC, layout: 'nup', sides: 'single', arrange: 'nupFill' }],
  ['Cards & tickets 12x18, double-sided', { ...GENERIC, paper: [12, 18], orient: 'landscape' }],
  ['Cards & tickets 12x18, single-sided', { ...GENERIC, paper: [12, 18], orient: 'landscape', sides: 'single' }],
  ['Cards & tickets 11x17, double-sided', { ...GENERIC, paper: [11, 17] }],
  ['Cards & tickets 11x17, single-sided', { ...GENERIC, paper: [11, 17], sides: 'single' }],
  ['12x18 step & repeat, double-sided', { ...GENERIC, paper: [12, 18] }],
  ['12x18 step & repeat, single-sided', { ...GENERIC, paper: [12, 18], sides: 'single' }],
  ['11x17 step & repeat, double-sided', { ...GENERIC, paper: [11, 17] }],
  ['11x17 step & repeat, single-sided', { ...GENERIC, paper: [11, 17], sides: 'single' }],
  ['12x18 N-up, double-sided', { ...GENERIC, paper: [12, 18], layout: 'nup' }],
  ['12x18 N-up, single-sided', { ...GENERIC, paper: [12, 18], layout: 'nup', sides: 'single', arrange: 'nupFill' }],
  ['11x17 N-up, double-sided', { ...GENERIC, paper: [11, 17], layout: 'nup' }],
  ['11x17 N-up, single-sided', { ...GENERIC, paper: [11, 17], layout: 'nup', sides: 'single', arrange: 'nupFill' }],
  ['Booklet 8.5x11 on 18x12 (trim, marks)', { ...GENERIC, paper: [12, 18], layout: 'booklet', binding: 'saddle', bookMode: 'trim', pageSize: '8.5x11', rotateBack: true }],
  ['Booklet 8.5x11 on 17x11 (fold & staple)', { ...GENERIC, paper: [11, 17], layout: 'booklet', binding: 'saddle', bookMode: 'fit', rotateBack: true }],
  ['Booklet 5.5x8.5 on 8.5x11 (fold & staple)', { ...GENERIC, paper: [8.5, 11], layout: 'booklet', binding: 'saddle', bookMode: 'fit', rotateBack: true }],
];

const st = { paper: null, customOn: false, files: [], layout: ['all', 'layout', 'merge'].includes(MODE) ? '' : 'step', sides: 'double', swap: false,
  out: null, design: null, outName: 'output.pdf', designName: 'design_bleed.pdf', pdf: null, page: 1, building: false, again: false };

/* ---------- form ---------- */
const FIELDS = ['orient', 'range', 'imgSize', 'arrange', 'bookMode', 'binding', 'bindEdge', 'glueW', 'coilPitch', 'coilDia', 'coilDist', 'fold', 'foldAxis', 'foldComp', 'foldMarks', 'sameBoth', 'caliper', 'caliperC', 'coverOn', 'coverOut', 'spineSrc', 'spineText', 'pageSize', 'creep', 'printMargin', 'enlarge',
  'g1', 'g2', 'gapSwap', 'trimBack', 'edgeFit', 'mergeUse', 'minMargin', 'maxCount', 'cols', 'rows', 'allowRotate', 'bleed', 'sizeName', 'trimMarks', 'infoBar',
  'rotateBack', 'artRot', 'sizeMode', 'scalePct', 'newSize', 'fitMode', 'sizeUnit', 'lockAR', 'padOn', 'padWhere', 'padFill', 'padPage', 'padColor', 'cutter', 'cutterOffset', 'note', 'finQty', 'regMarks', 'safeCheck',
  'ncrParts', 'ncrSize', 'ncrPaper', 'ncrQty', 'ncrOrder', 'ncrNumOrder', 'numOn', 'numStart', 'numEnd', 'numPrefix', 'numDigits', 'numFont', 'numSize', 'numX', 'numY', 'numColor', 'ncrNamesOn', 'ncrNames', 'tixQty', 'tixOrder', 'perfV', 'perfH', 'perfGuide', 'num2On', 'numX2', 'numY2',
  'tentSize', 'tentCustom', 'tentPaper', 'tentDir', 'tentWidth',
  'labStart', 'mailCopies', 'labOutline', 'retAddr', 'retLogoW', 'retLogoPos', 'retLogoX', 'retLogoY', 'retSize', 'delAddr', 'lcW', 'lcH', 'lcC', 'lcR', 'lcT', 'lcS', 'lcHP', 'lcVP', 'lcPW', 'lcPH', 'ecW', 'ecH', 'pcW', 'pcH', 'faces', 'tentQty'];
// 7.5.4: Save as preset, Save current as preset and Print work only once a sheet has been built, like Save print-ready design
function sheetReady(on) { ['savePreset', 'tplNew', 'printBtn'].forEach(id => { const e = $(id); if (e) e.disabled = !on; }); }
const noteText = () => val('noteOn') ? val('note').split(/\r?\n/).map(t => t.trim()).filter(Boolean).join(' / ') : '';
const val = id => { const el = $(id); return el.type === 'checkbox' ? el.checked : el.type === 'number' ? (parseFloat(el.value) || 0) : el.value; };
const setVal = (id, v) => { const el = $(id); if (!el || v === undefined) return; if (el.type === 'checkbox') el.checked = !!v; else { el.value = v; if (id === 'binding') { el.dataset.want = v; bindFor = null; } } };
const parseWH = s => { const m = String(s || '').toLowerCase().replace(/\s/g, '').match(/^(\d*\.?\d+)[x×*](\d*\.?\d+)$/); return m ? [+m[1], +m[2]] : null; };

function paintPaper() {
  const sel = $('paperSel');
  if (!sel.options.length) sel.innerHTML = '<option value="" disabled hidden>Choose paper</option>' + PAPERS.map(p => `<option value="${p.join('x')}">${E.un(p[0])} x ${E.un(p[1])} ${E.us()}${PAPER_NAME[p.join('x')] ? ' ' + PAPER_NAME[p.join('x')] : ''}</option>`).join('') + '<option value="custom">Other size</option>';
  sel.value = !st.paper ? '' : st.customOn ? 'custom' : st.paper.join('x');
  $('customPaper').classList.toggle('hide', !st.customOn);
  $('secPaper').classList.toggle('need', !st.paper);
  $('paperNeed').textContent = st.paper ? `${E.un(st.paper[0])} x ${E.un(st.paper[1])} ${E.us()}` : 'Choose the paper for this job';
}
$('paperSel').addEventListener('change', e => {
  if (e.target.value === 'custom') { st.customOn = true; st.paper = [val('pw'), val('ph')]; }
  else { st.customOn = false; st.paper = e.target.value.split('x').map(Number); }
  paintPaper(); schedule();
});
// the layout list: shows only the layouts the current tab offers
const LAYOUT_NAMES = [['step', 'Step & repeat'], ['nup', 'N-up'], ['cutstack', 'Cut & stack'], ['booklet', 'Booklet'], ['ncr', 'NCR forms'], ['tickets', 'Event tickets'], ['tent', 'Table tents'], ['place', 'Place cards'], ['mail', 'Mailings']];
// an icon in front of each layout name in the drop-down and the Next step box
const LAYOUT_ICON = { step:'⊞', nup:'▦', cutstack:'▤', booklet:'▥', ncr:'⎘', tickets:'⊡', tent:'△', place:'◫', mail:'✉' };
function layoutOptions(allow) { const sel = $('layoutSeg'), keep = sel.value; sel.innerHTML = '<option value="">Select layout type</option>' + LAYOUT_NAMES.filter(([v]) => !allow || allow.includes(v)).map(([v, t]) => `<option value="${v}">${LAYOUT_ICON[v] || ''}  ${t}</option>`).join(''); sel.value = keep; }
['pw', 'ph'].forEach(id => $(id).addEventListener('input', () => { if (st.customOn) { st.paper = [val('pw'), val('ph')]; paintPaper(); schedule(); } }));

function segs() {
  $('layoutSeg').value = st.layout;
  for (const b of $('sidesSeg').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.v === st.sides);
  const book = st.layout === 'booklet', fit = book && val('bookMode') === 'fit';
  if (typeof viewMode !== 'undefined' && lastLayout !== st.layout) { const was = lastLayout; lastLayout = st.layout; viewMode = book ? 'book' : 'sheet';
    if (was !== undefined && (was === 'mail') !== (st.layout === 'mail') && typeof setScroll === 'function') setScroll(st.layout !== 'mail');
    for (const b of $('viewSeg').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.v === viewMode); }
  $('sidesBox').classList.toggle('hide', book);
  $('nupBox').classList.toggle('hide', st.layout !== 'nup');
  $('bookBox').classList.toggle('hide', !book);
  const lv = book && ['perfectFlat', 'coil'].includes($('binding').value || $('binding').dataset.want);
  $('spacingSec').classList.toggle('hide', book && !(lv && !fit));
  $('cutF').classList.toggle('hide', book && fit); $('offF').classList.toggle('hide', book && fit);
  ['pageSizeF'].forEach(i => $(i).classList.toggle('hide', fit));
  ['pmF', 'enlargeF'].forEach(i => $(i).classList.toggle('hide', !fit));
  fillBinding();
  const bnd = val('binding'), flat = bnd === 'perfectFlat' || bnd === 'coil';
  $('creepF').classList.toggle('hide', !(book && bnd === 'saddle'));
  $('bindEdgeF').classList.toggle('hide', !flat); $('glueF').classList.toggle('hide', bnd !== 'perfectFlat');
  ['coilPitchF', 'coilDiaF', 'coilDistF'].forEach(i => $(i).classList.toggle('hide', bnd !== 'coil'));
  $('bindT').classList.toggle('hide', !flat);
  const sm = val('sizeMode');
  $('pctF').classList.toggle('hide', sm !== 'pct'); $('newSizeF').classList.toggle('hide', sm !== 'custom'); $('fitModeF').classList.toggle('hide', sm !== 'custom');
  $('fitModeF').classList.toggle('hide', sm !== 'custom' || val('lockAR')); paintSizeHint();
  const pf = val('padFill'); $('padPageF').classList.toggle('hide', pf !== 'match'); $('padColF').classList.toggle('hide', pf === 'white');
  $('padOpts').classList.toggle('hide', !val('padOn'));
  const pb = book && ['perfect', 'perfectFlat'].includes($('binding').value || $('binding').dataset.want);
  $('spineBox').classList.toggle('hide', !pb); $('caliperCF').classList.toggle('hide', val('caliper') !== 'custom');
  $('coverOpts').classList.toggle('hide', !val('coverOn'));
  $('spineColF').classList.toggle('hide', val('spineSrc') !== 'auto'); $('spineTextF').classList.toggle('hide', val('spineSrc') !== 'auto');
  $('spineFileF').classList.toggle('hide', val('spineSrc') !== 'upload');
  const fo = val('fold') !== 'none' && !book;
  $('foldBox').classList.toggle('hide', book); $('foldAxisF').classList.toggle('hide', !fo || val('fold') === 'french');
  $('foldCompF').classList.toggle('hide', !fo || !(FOLDS[val('fold')] && (FOLDS[val('fold')].short || []).length));
  $('foldMarksF').classList.toggle('hide', !fo); $('foldT').classList.toggle('hide', !fo);
  if (typeof paintViewSeg === 'function') paintViewSeg();
  $('sameBothF').classList.toggle('hide', book || st.sides !== 'double');
  const dbl = book || st.sides === 'double';
  $('rotBackF').classList.toggle('hide', !dbl);
  const rot = val('rotateBack');
  const edge = fit ? (rot ? 'LONG' : 'SHORT') : (rot ? 'SHORT' : 'LONG');
  $('flipNote').textContent = `· flip on ${edge} edge`;
  $('trimBackF').classList.toggle('hide', !(st.sides === 'double' || st.layout === 'booklet') || !val('trimMarks'));
  $('spacingSec').classList.toggle('edge', edgeOn());
  paintEdge();
  $('secMerge').classList.toggle('hide', !dataOn());
  $('secFree').classList.toggle('hide', !(MODE === 'mail' || st.layout === 'mail'));
  $('secArtPos').classList.toggle('hide', !(MODE === 'mail' || st.layout === 'mail'));
  // Mailings start with the mailing options, the label / envelope and the address list; artwork is optional and comes after
  { const mail = st.layout === 'mail', art = $('secArt'), h = art.querySelector('h2');
    if (mail && art.previousElementSibling !== $('secMerge')) $('secMerge').after(art);
    if (mail) art.after($('secArtPos'));
    if (!mail && $('secLayout').previousElementSibling !== art) $('secLayout').before(art);
    if (h && h.firstChild) h.firstChild.textContent = mail ? 'Artwork (optional) ' : 'Artwork';
    $('drop').querySelector('b').textContent = mail ? 'Background artwork (optional)' : 'Drop artwork here';
    $('drop').querySelector('span').textContent = mail ? 'a printed design under the addresses, e.g. a logo label or envelope · PDF, pictures, Word…' : 'or click to choose · PDF, pictures, Word, Excel, PowerPoint…'; } $('mergeUseF').classList.toggle('hide', MODE !== 'all' || st.layout === 'mail' || ['ncr', 'tickets', 'tent'].includes(st.layout));
  // the layouts each tab offers
  const allow = MODE === 'merge' ? ['step', 'nup', 'cutstack'] : MODE === 'layout' ? ['step', 'nup', 'cutstack', 'booklet', 'ncr', 'tickets', 'tent', 'place'] : MODE === 'mail' ? ['mail'] : null;
  layoutOptions(allow);
  $('layoutSeg').classList.toggle('hide', MODE === 'mail'); $('layoutSeg').classList.toggle('few', MODE === 'merge');
  if (typeof paintEditBtn === 'function') paintEditBtn();
  const ncr = st.layout === 'ncr';
  $('ncrBox').classList.toggle('hide', !ncr);
  if (ncr) { $('sidesBox').classList.add('hide'); $('sameBothF').classList.add('hide'); $('rotBackF').classList.add('hide'); $('foldBox').classList.add('hide');
    $('bindBox').classList.add('hide'); $('spacingSec').classList.add('hide'); $('cutF').classList.add('hide'); $('offF').classList.add('hide'); }
  const tix = st.layout === 'tickets';
  $('tixBox').classList.toggle('hide', !tix); $('numBox').classList.toggle('hide', !(ncr || tix));
  $('numOnT').textContent = tix ? 'Add numbering (a different number on every ticket)' : 'Add numbering (the same number on every part of a set)';
  if (tix) { $('foldBox').classList.add('hide'); $('bindBox').classList.add('hide'); const pf = !!(val('perfV').trim() || val('perfH').trim());
    $('foldT').classList.toggle('hide', !pf); $('foldT').querySelector('.lbl').textContent = 'Perf'; }
  else $('foldT').querySelector('.lbl').textContent = 'Folds';
  const n2 = tix && val('numOn') && !!(val('perfV').trim() || val('perfH').trim());
  $('num2OnF').classList.toggle('hide', !n2); $('num2F').classList.toggle('hide', !(n2 && val('num2On')));
  const mail = st.layout === 'mail';
  $('mailBox').classList.toggle('hide', !mail); $('mailPaper').classList.toggle('hide', !mail); $('secPaper').classList.toggle('mailmode', mail);
  if (mail) { $('sidesBox').classList.add('hide'); $('sameBothF').classList.add('hide'); $('rotBackF').classList.add('hide'); $('foldBox').classList.add('hide'); $('bindBox').classList.add('hide');
    $('spacingSec').classList.add('hide'); $('cutF').classList.add('hide'); $('offF').classList.add('hide'); paintMailUI(); }
  const tent = st.layout === 'tent', place = st.layout === 'place', tp = tent || place;
  $('tentBox').classList.toggle('hide', !tp);
  document.querySelectorAll('.tentOnly').forEach(el => el.classList.toggle('hide', !tent)); document.querySelectorAll('.placeOnly').forEach(el => el.classList.toggle('hide', !place));
  if (tent) $('tentCustomF').classList.toggle('hide', val('tentSize') !== 'custom');
  if (tp) { $('sidesBox').classList.add('hide'); $('sameBothF').classList.add('hide'); $('rotBackF').classList.add('hide'); $('foldBox').classList.add('hide'); $('bindBox').classList.add('hide');
    $('foldT').classList.remove('hide'); $('foldT').querySelector('.lbl').textContent = 'Folds'; }
  if (tent) $('secPaper').classList.add('hide');
  if (!ncr && !tix && !tp && !mail) $('bindBox').classList.remove('hide');
  $('secPaper').classList.toggle('hide', ncr || st.layout === 'tent');
  $('ncrNumOrderF').classList.toggle('hide', val('ncrSize') !== 'half');
  $('numOpts').classList.toggle('hide', !val('numOn')); $('ncrNamesF').classList.toggle('hide', !val('ncrNamesOn'));
}
$('layoutSeg').addEventListener('change', e => { st.layout = e.target.value; if (e.target.value === 'nup') $('arrange').value = 'nupFill'; segs(); schedule(); if (typeof paintMerge === 'function' && MG) paintMerge(); });
$('sidesSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; st.sides = b.dataset.v; if (st.layout === 'nup') $('arrange').value = 'nupFill'; printDefaults('sides'); segs(); schedule(); if (typeof paintMerge === 'function' && MG) paintMerge(); });
// print defaults (7.19.3): double-sided turns on trim marks on both sides; a fold turns on fold marks and FOLD numbers
// they are set when the choice is made and when the app opens, so a saved 'off' from an older job does not hide them
function printDefaults(why) {
  if ((why === 'sides' || why === 'start') && st.sides === 'double') { setVal('trimMarks', true); setVal('trimBack', true); }
  if ((why === 'fold' || why === 'start') && val('fold') && val('fold') !== 'none') setVal('foldMarks', true);
}

document.querySelector('.ticket').addEventListener('input', e => { if (e.target.id !== 'pw' && e.target.id !== 'ph' && e.target.id !== 'layoutSeg') { segs(); schedule(); remember(); } });
document.querySelector('.ticket').addEventListener('change', () => { segs(); schedule(); remember(); });
$('binding').addEventListener('change', () => segs());

// Fit on page: no marks, info bar, cutter or fold numbers; those boxes are unticked and locked while it is on
const EDGE_OFF = ['trimMarks', 'trimBack', 'infoBar', 'cutter', 'foldMarks', 'regMarks'];
let edgeSaved = null;
function edgeOn() { return !!val('edgeFit') && ['step', 'nup', 'cutstack', 'tickets', 'place'].includes(st.layout); }
function paintEdge() {
  const on = edgeOn();
  if (on && !edgeSaved) { edgeSaved = {}; for (const id of EDGE_OFF) { edgeSaved[id] = $(id).checked; $(id).checked = false; } }
  else if (!on && edgeSaved) { for (const id of EDGE_OFF) $(id).checked = edgeSaved[id]; edgeSaved = null; }
  for (const id of EDGE_OFF) $(id).disabled = on;
}
function paintRot() { for (const b of $('rotSeg').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.r === String(val('artRot'))); }
$('rotSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; setVal('artRot', b.dataset.r); paintRot(); schedule(); remember(); });
$('aboutLogo').innerHTML = document.querySelector('header .logo .lgmark').outerHTML;
// 7.5.3: About lives under the Help menu of the Windows app; the toolbar link is gone
if ($('aboutB')) $('aboutB').addEventListener('click', () => { $('about').classList.remove('hide'); $('aboutX').focus(); });
$('aboutX').addEventListener('click', () => $('about').classList.add('hide'));
$('about').addEventListener('click', e => { if (e.target.id === 'about') $('about').classList.add('hide'); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') $('about').classList.add('hide'); });

/* ---------- folding ---------- */
// panels left to right (or top to bottom); hinges [parent, child, +1 folds behind / -1 folds in front, step]
const FOLDS = {
  half: { name: 'Half fold', n: 2, root: 0, h: [[0, 1, 1, 0]] },
  tri: { name: 'Tri-fold / C-fold', n: 3, root: 1, h: [[1, 2, 1, 0], [1, 0, 1, 1]], short: [2] },
  z: { name: 'Z-fold', n: 3, root: 1, h: [[1, 2, 1, 0], [1, 0, -1, 0]] },
  gate: { name: 'Gate fold', n: 3, w: [1, 2, 1], root: 1, h: [[1, 0, 1, 0], [1, 2, 1, 0]], short: [0, 2] },
  dgate: { name: 'Double gate fold', n: 4, root: 1, h: [[1, 0, 1, 0], [1, 2, 1, 1], [2, 3, 1, 0]], short: [0, 3] },
  parallel: { name: 'Parallel fold (accordion)', n: 4, root: 0, h: [[0, 1, 1, 0], [1, 2, -1, 0], [2, 3, 1, 0]] },
  dparallel: { name: 'Double parallel fold', n: 4, root: 1, h: [[1, 2, 1, 0], [1, 0, 1, 1], [2, 3, -1, 1]] },
  roll: { name: 'Roll fold', n: 4, root: 0, h: [[0, 1, 1, 2], [1, 2, 1, 1], [2, 3, 1, 0]], short: [3] },
  french: { name: 'French fold', french: true },
};
const foldOn = () => val('fold') !== 'none' && !['booklet', 'ncr', 'tickets', 'tent', 'place', 'mail'].includes(st.layout);
function panelSizes(spec, L, c) {
  const w = spec.w || Array(spec.n).fill(1), sum = w.reduce((x, y) => x + y, 0), sh = spec.short || [];
  const out = w.map(v => v / sum * L);
  if (sh.length && c > 0 && sh.length < spec.n) { sh.forEach(i => out[i] -= c); const add = sh.length * c / (spec.n - sh.length); out.forEach((v, i) => { if (!sh.includes(i)) out[i] += add; }); }
  return out;
}
// fold lines in points from the left (or top) trim edge
function foldLines(TW, TH) {
  const k = val('fold'), spec = FOLDS[k]; if (!spec || k === 'none') return null;
  if (spec.french) return [{ axis: 'w', pos: [TW / 2] }, { axis: 'h', pos: [TH / 2] }];
  const ax = val('foldAxis'), L = ax === 'w' ? TW : TH, ps = panelSizes(spec, L, val('foldComp') * IN);
  const pos = []; let c = 0; for (let i = 0; i < ps.length - 1; i++) { c += ps[i]; pos.push(c); }
  return [{ axis: ax, pos, panels: ps }];
}

// folding machine (buckle folder) settings: stop distances measured from the leading edge
function foldMachine(TW, TH) {
  const k = val('fold'), sp = FOLDS[k]; if (!sp || k === 'none') return null;
  const ax = val('foldAxis'), L = ax === 'w' ? TW : TH, lead = ax === 'w' ? 'left' : 'top';
  const p = sp.french ? [] : panelSizes(sp, L, val('foldComp') * IN), sum = (...i) => i.reduce((s, j) => s + p[j], 0);
  let feed = `Feed the ${lead} edge first, fold lines square to the feed. Sheet travel ${E.inch(L)} (flat size ${E.inch(TW)} x ${E.inch(TH)}).`, steps = [], note = '';
  if (k === 'half') steps = [['Plate 1 stop', L / 2]];
  else if (k === 'tri') { steps = [['Plate 1 stop', sum(0, 1)], ['Plate 2 stop', p[1]]]; note = `The short ${E.inch(p[2])} panel is the fold-in panel; it is the trailing edge.`; }
  else if (k === 'z') steps = [['Plate 1 stop', p[0]], ['Plate 2 stop', p[1]]];
  else if (k === 'parallel') steps = [['Plate 1 stop', p[0]], ['Plate 2 stop', p[1]], ['Plate 3 stop', p[2]]];
  else if (k === 'dparallel') steps = [['Plate 1 stop', L / 2], ['Plate 2 stop', L / 4]];
  else if (k === 'roll') { steps = [['Plate 1 stop', sum(0, 1, 2)], ['Plate 2 stop', p[2]], ['Plate 3 stop', p[1]]]; note = `The short ${E.inch(p[3])} panel trails and rolls inside.`; }
  else if (k === 'gate') { feed = `Gate folds need a gate-fold unit, or one pass per flap on a buckle folder. Measure each flap from its own outside edge (flat size ${E.inch(TW)} x ${E.inch(TH)}).`;
    steps = [[`Pass 1: ${ax === 'w' ? 'left' : 'top'} flap, stop`, p[0]], [`Pass 2: ${ax === 'w' ? 'right' : 'bottom'} flap, stop`, p[2]]]; }
  else if (k === 'dgate') { feed = `Double gate: fold both flaps in (gate unit or one pass each), then fold the result in half (flat size ${E.inch(TW)} x ${E.inch(TH)}).`;
    steps = [[`Pass 1: ${ax === 'w' ? 'left' : 'top'} flap, stop`, p[0]], [`Pass 2: ${ax === 'w' ? 'right' : 'bottom'} flap, stop`, p[3]], ['Pass 3: half fold, plate 1 stop', p[1]]]; }
  else if (k === 'french') { feed = `Feed the left edge first for the parallel fold (${E.inch(TW)} travel), then send the folded sheet through the right-angle unit (${E.inch(TH)} travel).`;
    steps = [['Fold 1 (parallel), plate 1 stop', TW / 2], ['Fold 2 (right angle), stop', TH / 2]]; }
  return { feed, steps, note };
}

const BIND_OPTS = {
  booklet: [['saddle', 'Saddle stitch (folded, stapled)'], ['perfect', 'Perfect bound (folded sheets)'], ['perfectFlat', 'Perfect bound (no folded sheet)'], ['coil', 'Coil binding']],
  other: [['none', 'None'], ['perfectFlat', 'Perfect bound (no folded sheet)'], ['coil', 'Coil binding']] };
// an icon in front of each binding option
const BIND_ICON = { none:'∅', saddle:'⊟', perfect:'▮', perfectFlat:'▯', coil:'◎' };
let bindFor = null;
function fillBinding() {
  const key = st.layout === 'booklet' ? 'booklet' : 'other', sel = $('binding');
  if (bindFor === key && sel.options.length) return;
  const cur = sel.value || sel.dataset.want; bindFor = key;
  sel.innerHTML = BIND_OPTS[key].map(([v, t]) => `<option value="${v}">${BIND_ICON[v] || ''}  ${t}</option>`).join('');
  sel.value = BIND_OPTS[key].some(([v]) => v === cur) ? cur : BIND_OPTS[key][0][0];
}
// 7.20.15: coil booklets use the spread order like saddle stitch (sheet 1 front = last | first, back = 2 | second-last); only perfect bound flat stays on single leaves
const isLeaves = () => st.layout === 'booklet' && val('binding') === 'perfectFlat';
function bindInfo() {
  const b = val('binding'); if (['ncr', 'tickets', 'tent', 'place', 'mail'].includes(st.layout) || !['perfectFlat', 'coil'].includes(b)) return null;
  return { type: b, edge: val('bindEdge'), glue: val('glueW') * IN, pitch: +val('coilPitch') * IN, dia: val('coilDia') * IN, dist: val('coilDist') * IN };
}
function holeCenters(len, bi) {
  const end = Math.max(0.2 * IN, bi.dia);
  const n = Math.max(1, Math.floor((len - 2 * end) / bi.pitch + 1e-6) + 1);
  const start = (len - (n - 1) * bi.pitch) / 2;
  return Array.from({ length: n }, (_, i) => start + i * bi.pitch);
}
const EDGE_NAME = { l: 'left', r: 'right', t: 'top', b: 'bottom' };

/* ---------- presets: built-in ones and your own (shared by every tab), with a manager to use, rename, update, duplicate or delete ---------- */
const LAYOUT_NAME = { '': 'Select layout type', step: 'Step & repeat', nup: 'N-up', cutstack: 'Cut & stack', booklet: 'Booklet', ncr: 'NCR forms', tickets: 'Event tickets', tent: 'Table tents', place: 'Place cards', mail: 'Mailings' };
const myTpls = () => store.get('p3i.presets') || [];
const setMyTpls = l => store.set('p3i.presets', l);
const hiddenTpls = () => store.get('p3i.tplHidden') || [];
function tplFits(s) { const l = s.layout || 'step';   // only the presets that suit this tab
  return MODE === 'merge' ? ['step', 'nup', 'cutstack'].includes(l) : MODE === 'mail' ? l === 'mail' : MODE === 'layout' ? l !== 'mail' : true; }
function tplSummary(s) {
  const bits = [LAYOUT_NAME[s.layout || 'step'] || 'Layout'];
  if (!['mail', 'ncr', 'tent', 'place'].includes(s.layout)) bits.push(s.sides === 'single' ? 'single-sided' : 'double-sided');
  bits.push(s.paper ? `${E.un(s.paper[0])} × ${E.uq(s.paper[1])}` : 'any paper');
  if (s.edgeFit) bits.push('edge to edge');
  if (s.fold && s.fold !== 'none' && FOLDS[s.fold]) bits.push(FOLDS[s.fold].name);
  if (s.layout === 'booklet' && s.binding && s.binding !== 'none') bits.push({ saddle: 'saddle stitch', perfect: 'perfect bound', perfectFlat: 'perfect bound', coil: 'coil' }[s.binding] || s.binding);
  return bits.join(' · ');
}
function currentSettings(keepPaper) {
  const s = { layout: st.layout, sides: st.sides, paper: keepPaper && st.paper ? st.paper.slice() : null };
  for (const k of FIELDS) if (!['range', 'note', 'imgSize'].includes(k)) s[k] = val(k);
  return s;
}
function applyPreset(s) {
  for (const k of FIELDS) if (s[k] !== undefined) setVal(k, s[k]);
  if (s.layout) st.layout = s.layout; if (s.sides) st.sides = s.sides;
  setVal('pageSize', s.pageSize || '');
  if (s.paper) { st.paper = s.paper.slice(); st.customOn = !PAPERS.some(p => p[0] === s.paper[0] && p[1] === s.paper[1]);
    if (st.customOn) { setVal('pw', s.paper[0]); setVal('ph', s.paper[1]); } }
  else if (s.layout !== 'mail') { st.paper = null; st.customOn = false; }
  if (s.layout === 'mail' && typeof syncMailPaper === 'function') { try { syncMailPaper(); } catch (e) {} }
  paintPaper(); segs(); paintRot(); schedule();
}
function useTpl(name, s, mine) {
  applyPreset(s); st.tpl = { name, mine }; paintTplCur(); closeTpl();
  toast(s.paper || s.layout === 'mail' ? `Preset: ${name}` : `Preset: ${name}. Choose the paper.`);
}
function paintTplCur() { const c = $('tplCur'); c.classList.toggle('hide', !st.tpl); if (st.tpl) { c.textContent = st.tpl.name; c.title = `Preset in use: ${st.tpl.name}. Click to manage presets.`; } }
function paintPresets() { paintTplCur(); if (!$('tplM').classList.contains('hide')) paintTplList(); }

function openTpl() { $('tplM').classList.remove('hide'); $('tplQ').value = ''; paintTplList(); setTimeout(() => $('tplQ').focus(), 30); }
function closeTpl() { $('tplM').classList.add('hide'); }
function paintTplList() {
  const q = $('tplQ').value.trim().toLowerCase(), hit = (n, s) => !q || n.toLowerCase().includes(q) || tplSummary(s).toLowerCase().includes(q);
  const mine = myTpls().map((t, i) => ({ ...t, i })).filter(t => tplFits(t.s) && hit(t.name, t.s)).sort((x, y) => x.name.localeCompare(y.name));
  const hid = hiddenTpls(), showHid = $('tplM').dataset.showHidden === '1';
  const built = TEMPLATES.map(([name, s], i) => ({ name, s, i, hidden: hid.includes(name) })).filter(t => tplFits(t.s) && hit(t.name, t.s) && (showHid || !t.hidden));
  const nHid = TEMPLATES.filter(([n, s]) => hid.includes(n) && tplFits(s)).length;
  const row = (t, my) => `<li class="trow${st.tpl && st.tpl.name === t.name && st.tpl.mine === my ? ' cur' : ''}${t.hidden ? ' hid' : ''}" data-my="${my ? 1 : 0}" data-i="${t.i}">
      <div class="tinfo"><b class="tname">${esc(t.name)}</b><small>${esc(tplSummary(t.s))}${my && t.at ? ` · saved ${new Date(t.at).toLocaleDateString()}` : ''}${t.hidden ? ' · hidden' : ''}</small></div>
      <div class="tacts"><button class="btn pri" data-a="use">Use</button>
      ${my ? `<button class="ib" data-a="ren" title="Rename" aria-label="Rename">✎</button><button class="ib" data-a="upd" title="Update with the current settings" aria-label="Update with the current settings">⟳</button>` : ''}
      <button class="ib" data-a="dup" title="${my ? 'Duplicate' : 'Make an editable copy in My presets'}" aria-label="Duplicate">⧉</button>
      ${my ? `<button class="ib del" data-a="del" title="Delete" aria-label="Delete">🗑</button>` : `<button class="ib" data-a="hide" title="${t.hidden ? 'Show again' : 'Hide from the list'}" aria-label="${t.hidden ? 'Show again' : 'Hide'}">${t.hidden ? '↺' : '⊘'}</button>`}</div></li>`;
  $('tplMine').innerHTML = mine.length ? mine.map(t => row(t, true)).join('') : `<li class="tempty">${q ? 'No matching presets.' : 'No presets yet. Set up a job the way you like it, then use <b>Save as preset</b>.'}</li>`;
  $('tplBuilt').innerHTML = built.length ? built.map(t => row(t, false)).join('') : '<li class="tempty">No matching built-in presets.</li>';
  $('tplMineN').textContent = mine.length; $('tplHidB').classList.toggle('hide', !nHid);
  $('tplHidB').textContent = showHid ? 'Hide the hidden presets' : `Show hidden built-in presets (${nHid})`;
}
function tplName(base) { const names = myTpls().map(t => t.name); let n = base, k = 2; while (names.includes(n)) n = `${base} (${k++})`; return n; }
// 7.15.8: Converter (length). Factors are metres per unit; the search word builds the More info link.
const CV_LEN = [['mm', 'Millimetre', 'mm', 0.001], ['cm', 'Centimetre', 'cm', 0.01], ['m', 'Metre', 'm', 1], ['km', 'Kilometre', 'km', 1000],
  ['in', 'Inch', 'inch', 0.0254], ['ft', 'Foot', 'feet', 0.3048], ['yd', 'Yard', 'yard', 0.9144], ['mi', 'Mile', 'mile', 1609.344],
  ['pt', 'Point (printer)', 'point', 0.0254 / 72], ['pc', 'Pica (printer)', 'pica', 0.0254 / 6]];
const cvUnit = code => CV_LEN.find(u => u[0] === code) || CV_LEN[0];
function cvNum(v) { const t = String(v).trim().replace(',', '.'); if (t === '') return null; const n = Number(t); return Number.isFinite(n) ? n : NaN; }
function cvOut(x) { return Number.isFinite(x) ? String(+x.toPrecision(10)) : ''; }
function cvPaint(from) {
  if (!$('cvU1').options.length) { $('cvU1').innerHTML = $('cvU2').innerHTML = CV_LEN.map(u => `<option value="${u[0]}">${u[1]}</option>`).join(''); $('cvU1').value = 'in'; $('cvU2').value = 'cm'; }
  const u1 = cvUnit($('cvU1').value), u2 = cvUnit($('cvU2').value);
  if (from === 'A') { const n = cvNum($('cvA').value); $('cvB').value = n === null || isNaN(n) ? '' : cvOut(n * u1[3] / u2[3]); }
  else { const n = cvNum($('cvB').value); $('cvA').value = n === null || isNaN(n) ? '' : cvOut(n * u2[3] / u1[3]); }
  $('cvFormula').textContent = 'multiply the length value by ' + cvOut(u1[3] / u2[3]);
  $('cvMore').href = 'https://www.google.com/search?q=' + encodeURIComponent('convert from ' + u1[2] + ' to ' + u2[2]);
}
function openConv() { $('cvM').classList.remove('hide'); cvPaint('A'); setTimeout(() => $('cvA').focus(), 30); }
function closeConv() { $('cvM').classList.add('hide'); }
$('cvOpen').addEventListener('click', openConv);
$('cvX').addEventListener('click', closeConv);
$('cvM').addEventListener('click', e => { if (e.target.id === 'cvM') closeConv(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('cvM').classList.contains('hide')) closeConv(); });
$('cvA').addEventListener('input', () => cvPaint('A'));
$('cvB').addEventListener('input', () => cvPaint('B'));
$('cvU1').addEventListener('change', () => cvPaint('A'));
$('cvU2').addEventListener('change', () => cvPaint('A'));
$('tplB').addEventListener('click', openTpl);
$('tplCur').addEventListener('click', openTpl);
$('tplX').addEventListener('click', closeTpl);
$('tplM').addEventListener('click', e => { if (e.target.id === 'tplM') closeTpl(); });
$('tplQ').addEventListener('input', paintTplList);
$('tplNew').addEventListener('click', () => { closeTpl(); saveTplDialog(); });
$('tplHidB').addEventListener('click', () => { const m = $('tplM'); m.dataset.showHidden = m.dataset.showHidden === '1' ? '' : '1'; paintTplList(); });
$('tplM').addEventListener('keydown', e => { if (e.key === 'Escape' && !e.target.closest('.trename')) closeTpl(); });
$('tplM').addEventListener('dblclick', e => { const r = e.target.closest('.trow'); if (r && !e.target.closest('button,input')) r.querySelector('[data-a=use]').click(); });
$('tplM').addEventListener('click', e => {
  const b = e.target.closest('button[data-a]'); if (!b) return;
  const r = b.closest('.trow'), my = r.dataset.my === '1', i = +r.dataset.i, list = myTpls();
  const t = my ? list[i] : { name: TEMPLATES[i][0], s: TEMPLATES[i][1] };
  const a = b.dataset.a;
  if (a === 'use') return useTpl(t.name, t.s, my);
  if (a === 'dup') { const n = tplName(my ? `${t.name} copy` : t.name); list.push({ name: n, s: JSON.parse(JSON.stringify(t.s)), at: Date.now() }); setMyTpls(list); paintTplList(); toast(`Copied to My presets as “${n}”`); return; }
  if (a === 'hide') { const h = hiddenTpls(); const k = h.indexOf(t.name); if (k >= 0) h.splice(k, 1); else h.push(t.name); store.set('p3i.tplHidden', h); paintTplList(); return; }
  if (a === 'upd') {   // modify: the preset takes the settings on screen now
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.classList.add('warn'); b.textContent = 'Update?'; b.title = 'Click again to replace this preset’s settings with the current settings'; setTimeout(() => { if (b.isConnected) { b.dataset.sure = ''; b.classList.remove('warn'); b.textContent = '⟳'; } }, 3500); return; }
    list[i] = { ...t, s: currentSettings(!!t.s.paper || st.layout === 'mail'), at: Date.now() }; setMyTpls(list); st.tpl = { name: t.name, mine: true }; paintTplCur(); paintTplList(); toast(`“${t.name}” updated with the current settings`); return; }
  if (a === 'del') {
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.classList.add('warn'); b.textContent = 'Delete?'; setTimeout(() => { if (b.isConnected) { b.dataset.sure = ''; b.classList.remove('warn'); b.textContent = '🗑'; } }, 3500); return; }
    list.splice(i, 1); setMyTpls(list); if (st.tpl && st.tpl.mine && st.tpl.name === t.name) { st.tpl = null; paintTplCur(); } paintTplList(); toast(`“${t.name}” deleted`); return; }
  if (a === 'ren') {   // rename in place
    const nameEl = r.querySelector('.tname'), inp = document.createElement('input');
    inp.className = 'trename'; inp.value = t.name; inp.setAttribute('aria-label', 'New name'); nameEl.replaceWith(inp); inp.focus(); inp.select();
    const done = ok => { if (inp.dataset.done) return; inp.dataset.done = '1'; const n = inp.value.trim();
      if (ok && n && n !== t.name) { if (list.some((x, k) => k !== i && x.name === n)) { toast(`There is already a preset called “${n}”`); paintTplList(); return; }
        list[i] = { ...t, name: n }; setMyTpls(list); if (st.tpl && st.tpl.mine && st.tpl.name === t.name) { st.tpl.name = n; paintTplCur(); } toast(`Renamed to “${n}”`); }
      paintTplList(); };
    inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); done(true); } if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); done(false); } });
    inp.addEventListener('blur', () => done(true));
  }
});
$('savePreset').addEventListener('click', () => saveTplDialog());
function saveTplDialog() {
  const list = myTpls(), suggest = st.tpl && st.tpl.mine ? st.tpl.name
    : [LAYOUT_NAME[st.layout], !['mail', 'ncr', 'tent', 'place'].includes(st.layout) ? (st.sides === 'single' ? 'single-sided' : 'double-sided') : '', st.paper ? `${E.un(st.paper[0])}x${E.un(st.paper[1])} ${E.us()}` : ''].filter(Boolean).join(' ');
  const d = document.createElement('div'); d.className = 'ncrask';
  d.innerHTML = `<form class="card tsave" style="width:min(94vw,440px)"><h3>Save as preset</h3>
    <p class="mm" style="margin:-4px 0 10px">${esc(tplSummary(currentSettings(true)))}</p>
    <label class="f"><span>Preset name</span><input type="text" id="pn" required maxlength="80" list="pnList" value="${esc(suggest)}" autocomplete="off"><datalist id="pnList">${list.map(t => `<option value="${esc(t.name)}">`).join('')}</datalist></label>
    <p class="tnote" id="pnote"></p>
    <label class="chk"><input type="checkbox" id="pkeep"${st.paper ? ' checked' : ''}${st.paper ? '' : ' disabled'}><span>Keep the paper size${st.paper ? ` (${E.un(st.paper[0])} × ${E.uq(st.paper[1])})` : ''} in the preset<small>Off: you choose the paper each time</small></span></label>
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button type="button" class="btn" id="pc">Cancel</button><button class="btn pri" id="ps">Save</button></div></form>`;
  document.body.appendChild(d);
  const inp = d.querySelector('#pn'), note = d.querySelector('#pnote'), go = d.querySelector('#ps');
  const check = () => { const n = inp.value.trim(), ex = list.some(t => t.name === n);
    note.textContent = !n ? '' : ex ? `Replaces your preset “${n}” with these settings.` : 'Saved as a new preset.'; note.classList.toggle('warn', ex); go.textContent = ex ? 'Replace' : 'Save'; };
  inp.addEventListener('input', check); check(); inp.focus(); inp.select();
  d.querySelector('#pc').onclick = () => d.remove();
  d.addEventListener('keydown', e => { if (e.key === 'Escape') d.remove(); });
  d.addEventListener('click', e => { if (e.target === d) d.remove(); });
  d.querySelector('form').onsubmit = ev => { ev.preventDefault(); const n = inp.value.trim(); if (!n) return;
    const s = currentSettings(d.querySelector('#pkeep').checked || st.layout === 'mail'), l = myTpls().filter(t => t.name !== n);
    l.push({ name: n, s, at: Date.now() }); setMyTpls(l); st.tpl = { name: n, mine: true }; paintTplCur(); d.remove(); toast(`Preset “${n}” saved`); };
}
function remember() { const s = { v13: 1, layout: st.layout, sides: st.sides }; for (const k of FIELDS) if (!['range', 'imgSize'].includes(k)) s[k] = val(k); store.set('p3i.last', s); }

/* ---------- files ---------- */
// Windows app: remember the folder the artwork came from, so the Save dialogs open there
function rememberFolder(file, weak) {
  const d = deskApi(); if (!d || !file) return;
  let p = ''; try { p = d.pathForFile(file) || ''; } catch (x) {}
  const dir = p.replace(/[\\/][^\\/]*$/, ''); if (!dir) return;
  if (weak && st.files.length && st.saveDirSet) return;   // a data file only sets the folder when there is no artwork
  d.setSaveDir(dir); st.saveDirSet = true;
}
// turn any document into PDF bytes (or null): pictures the browser can read, text, and office files via the Windows app
const OFFICE = /\.(docx?|docm|dotx?|rtf|odt|wpd|wps|xlsx?|xlsm|xlsb|ods|pptx?|pptm|ppsx?|odp|pub|vsdx?|eps|ps|ai|tiff?)$/i;
async function toPdf(f, bytes) {
  const name = f.name;
  if (/^%PDF/.test(String.fromCharCode(...bytes.slice(0, 4)))) return bytes;   // e.g. Illustrator files saved with PDF content
  if (/^image\//.test(f.type) && !/tiff|heic/i.test(f.type) || /\.(gif|bmp|webp|svg|avif|ico|jfif)$/i.test(name)) {
    const url = URL.createObjectURL(new Blob([bytes], { type: f.type || (/\.svg$/i.test(name) ? 'image/svg+xml' : '') }));
    try { const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('this picture could not be read')); i.src = url; });
      const svg = /\.svg$/i.test(name) || /svg/.test(f.type), w = im.naturalWidth || 1200, h = im.naturalHeight || 1200, k = svg ? Math.max(1, 3600 / Math.max(w, h)) : 1;
      const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); const x = c.getContext('2d');
      if (!svg) { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
      x.drawImage(im, 0, 0, c.width, c.height);
      const png = new Uint8Array(await (await new Promise(ok => c.toBlob(ok, 'image/png'))).arrayBuffer());
      if (!svg) { toast(`${name} read as a picture`); return { png }; }   // plain pictures join the JPG/PNG path
      const d = await PDFLib.PDFDocument.create(), e = await d.embedPng(png), pg = d.addPage([w * 0.75, h * 0.75]);   // SVG at its own size (CSS px)
      pg.drawImage(e, { x: 0, y: 0, width: pg.getWidth(), height: pg.getHeight() }); toast(`${name} converted to PDF`); return d.save();
    } finally { URL.revokeObjectURL(url); }
  }
  if (/^text\/plain/.test(f.type) || /\.(txt|text|log|md)$/i.test(name)) {   // plain text on letter pages
    const d = await PDFLib.PDFDocument.create(), font = await d.embedFont(PDFLib.StandardFonts.Courier), size = 10, lh = 12, m = 54, W = 612, H = 792;
    const maxC = Math.floor((W - 2 * m) / (size * 0.6)), lines = [];
    for (const raw of new TextDecoder().decode(bytes).replace(/\t/g, '    ').split(/\r?\n/)) { let t = raw.replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '?'); do { lines.push(t.slice(0, maxC)); t = t.slice(maxC); } while (t.length); }
    for (let i = 0; i < lines.length; i += Math.floor((H - 2 * m) / lh)) { const pg = d.addPage([W, H]);
      lines.slice(i, i + Math.floor((H - 2 * m) / lh)).forEach((l, k) => pg.drawText(l, { x: m, y: H - m - size - k * lh, size, font })); }
    toast(`${name} converted to PDF`); return d.save();
  }
  const dsk = deskApi();
  if (dsk && dsk.convert) {
    let p = ''; try { p = dsk.pathForFile(f) || ''; } catch (x) {}
    if (!p) throw new Error('could not find the file on this computer');
    toast(`Converting ${name} to PDF…`);
    const r = await dsk.convert(p);
    if (!r || !r.ok) throw new Error(r && r.error ? r.error : 'could not convert it to PDF');
    if (r.png) { toast(`${name} read as a picture`); return { png: new Uint8Array(r.png) }; }
    toast(`${name} converted to PDF${r.via ? ' with ' + r.via : ''}`); return new Uint8Array(r.pdf);
  }
  if (OFFICE.test(name)) throw new Error('open Word, Excel, PowerPoint and other office files in the Windows app (it converts them with Office), or save them as PDF first');
  throw new Error('this type of file cannot be used. Save it as PDF, or open it in the Windows app');
}
// Next step: when artwork is added in a layout module and no layout type is chosen, ask for one
const LAYOUT_ASK_MODES = ['all', 'layout', 'merge'];
function layoutAllowed() { return MODE === 'merge' ? ['step', 'nup', 'cutstack'] : MODE === 'layout' ? ['step', 'nup', 'cutstack', 'booklet', 'ncr', 'tickets', 'tent', 'place'] : null; }
// a festive colour for pop-up text: the light colour in Light, a lighter tint of it in Dark (set by the theme, not the look)
const popFest = c => `light-dark(${c},color-mix(in srgb,${c} 45%,#fff))`;
function askLayout() {
  if (st.layout || !LAYOUT_ASK_MODES.includes(MODE) || !st.files.length || document.getElementById('nextStep')) return;
  const allow = layoutAllowed(), festive = document.documentElement.classList.contains('festive');
  const cols = ['#a21caf', '#15803d', '#b45309', '#1d4ed8', '#7c3aed', '#0f766e', '#0e7490'];   // no reds: red is only for required input
  const box = document.createElement('div'); box.id = 'nextStep';
  box.innerHTML = '<div class="nxt" role="dialog" aria-modal="true" aria-labelledby="nxtT"><h2 id="nxtT">Next step: choose a layout type</h2><p>Artwork is added. Pick how it should be laid out, and the preview and output will be made.</p><div class="nxt-opts">' +
    LAYOUT_NAMES.filter(([v]) => !allow || allow.includes(v)).map(([v, t], i) => `<button type="button" data-v="${v}"${festive ? ` style="color:${popFest(cols[i % cols.length])}"` : ''}>${LAYOUT_ICON[v] || ''} ${t}</button>`).join('') +
    '</div><div class="nxt-foot"><button type="button" id="nxtLater">Choose later</button></div></div>';
  document.body.appendChild(box);
  const close = () => { box.remove(); document.removeEventListener('keydown', esc); };
  const esc = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', esc);
  box.addEventListener('click', e => {
    const b = e.target.closest('button[data-v]');
    if (b) { $('layoutSeg').value = b.dataset.v; $('layoutSeg').dispatchEvent(new Event('change')); close(); }
    else if (e.target === box || e.target.id === 'nxtLater') close();
  });
  box.querySelector('button').focus();
}
// Guided steps: a pop-up for each choice, one after the other. Booklet: binding, then paper. Step & repeat or N-up: sides, then paper.
// Any way of closing a pop-up (an option, Choose later, Escape, the backdrop) moves on to the next step.
function askChoice({ title, text, opts, pick, next }) {
  if (!st.files.length || document.getElementById('nextStep')) return;
  const box = document.createElement('div'); box.id = 'nextStep';
  box.innerHTML = `<div class="nxt" role="dialog" aria-modal="true" aria-labelledby="nxtT"><h2 id="nxtT">${title}</h2><p>${text}</p><div class="nxt-opts">` +
    opts.map(([v, t, ic]) => `<button type="button" data-v="${v}">${ic || ''} ${t}</button>`).join('') +
    '</div><div class="nxt-foot"><button type="button" id="nxtLater">Choose later</button></div></div>';
  document.body.appendChild(box);
  const done = v => {
    box.remove(); document.removeEventListener('keydown', esc);
    if (v !== undefined) pick(v);
    if (next) setTimeout(next, 0);
  };
  const esc = e => { if (e.key === 'Escape') done(); };
  document.addEventListener('keydown', esc);
  box.addEventListener('click', e => {
    const b = e.target.closest('button[data-v]');
    if (b) done(b.dataset.v);
    else if (e.target === box || e.target.id === 'nxtLater') done();
  });
  box.querySelector('button').focus();
}
function askPaperStep() {
  if (st.paper) return;   // a paper already chosen for this job
  askChoice({ title: 'Next step: choose the paper', text: 'Pick the sheet you will print on. You can change it later.',
    opts: PAPERS.map(p => { const k = p.join('x'); return [k, `${E.un(p[0])} x ${E.un(p[1])} ${E.us()}${PAPER_NAME[k] ? ' · ' + PAPER_NAME[k] : ''}`]; }),
    pick: v => { $('paperSel').value = v; $('paperSel').dispatchEvent(new Event('change')); } });
}
function askSidesStep() {
  askChoice({ title: 'Next step: single or double-sided', text: 'Single-sided prints one side. Double-sided treats pages in pairs: front and back.',
    opts: [['single', 'Single-sided'], ['double', 'Double-sided']],
    pick: v => $('sidesSeg').querySelector(`button[data-v="${v}"]`).click(), next: askPaperStep });
}
function askBindingStep() {
  askChoice({ title: 'Next step: choose a binding', text: 'Booklet is chosen. Pick how it is bound, and the preview and output will follow.',
    opts: BIND_OPTS.booklet.map(([v, t]) => [v, t, BIND_ICON[v] || '']),
    pick: v => { $('binding').value = v; $('binding').dispatchEvent(new Event('change')); }, next: askPaperStep });
}
let lastLayoutForBinding;
$('layoutSeg').addEventListener('change', e => {
  const v = e.target.value, was = lastLayoutForBinding; lastLayoutForBinding = v;
  if (v === was) return;
  if (v === 'booklet') setTimeout(askBindingStep, 0);
  else if (['step', 'nup', 'cutstack', 'tickets'].includes(v)) setTimeout(askSidesStep, 0);   // single or double-sided, then paper
  else if (v === 'place') setTimeout(askPaperStep, 0);   // place cards have no sides control: paper only
});
// Spot colour names in the loaded PDFs, in file order, shown as the file info does (e.g. PANTONE 185 C (about red)). For the info bar.
function spotNamesOf(files) {
  const out = [];
  files.forEach(f => (f.colour && f.colour.spots || []).forEach(s => {
    const t = s.name + (s.approx ? ' (about ' + s.approx + ')' : '');
    if (s.name && !out.includes(t)) out.push(t);
  }));
  return out;
}
function pdfColour(doc) {   // 8.2.3: colour profile of a PDF: base colour, spot colour names, output intent
  try { return E.colourInfo(doc); } catch (e) { return { text: 'colour not read', base: 'colour not read', spots: [], intent: '' }; }
}
// Loading feedback: a progress bar in the drop area and a badge on the preview while a file is read and opened.
function readFileBytes(f, onProgress) {
  return new Promise((ok, no) => {
    const r = new FileReader();
    r.onprogress = e => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
    r.onload = () => ok(new Uint8Array(r.result));
    r.onerror = () => no(r.error || new Error('read failed'));
    r.readAsArrayBuffer(f);
  });
}
function loadShow(name, frac, stage) {
  const pct = frac == null ? null : Math.round(frac * 100);
  const text = `${stage} ${name}${pct == null ? '…' : ' · ' + pct + '%'}`;
  $('loadBadge').textContent = text; $('loadBadge').classList.remove('hide');
  $('dropProg').classList.remove('hide'); $('dropTxt').textContent = text;
  $('dropBar').style.width = pct == null ? '100%' : pct + '%';
  $('dropBar').classList.toggle('pulse', pct == null);
}
function loadHide() { $('loadBadge').classList.add('hide'); $('dropProg').classList.add('hide'); $('dropBar').classList.remove('pulse'); }

async function addFiles(list) {
  if (list && list.length) rememberFolder(list[0]);
  for (const f of list) {
    loadShow(f.name, 0, 'Reading');
    let bytes;
    try { bytes = await readFileBytes(f, frac => loadShow(f.name, frac, 'Reading')); }
    catch (e) { toast(`Could not read ${f.name}`); continue; }
    loadShow(f.name, null, 'Opening');
    const isPdf = /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name);
    if (isPdf) {
      try {
        let doc = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false }), data = bytes;
        const auto = localStorage.getItem('p3i.trimAuto') === 'true';   // Settings > Pre-file Checkbox: split on add, or leave it to Edit document
        const split = auto ? await E.splitTrimPages(doc) : null;   // 7.20.8: crop marks found, so each marked box becomes its own page
        if (split) { data = await split.save(); doc = await PDFLib.PDFDocument.load(data, { ignoreEncryption: true, updateMetadata: false });
          toast(`${f.name}: trim marks found, ${doc.getPageCount()} pieces taken from the marks`); }
        const info = doc.getPages().map(p => { const gm = E.geom(p); return { TW: gm.TW, TH: gm.TH, e: gm.e }; });
        const colour = pdfColour(doc);
        st.files.push({ name: f.name, kind: 'pdf', bytes: data, doc, info, colour, trimFound: auto ? 0 : E.trimPageCount(doc) });
      } catch (e) { toast(`Could not read ${f.name}: ${e.message}`); }
    } else if (/^image\/(jpeg|png)$/.test(f.type) || /\.(jpe?g|png)$/i.test(f.name)) {
      try { const bmp = await createImageBitmap(new Blob([bytes], { type: f.type || 'image/jpeg' })); st.files.push({ name: f.name, kind: 'img', bytes, bmp, cache: {} }); }
      catch (e) { toast(`Could not read ${f.name}`); }
    } else {   // any other document: pictures and text here; office files through the Windows app
      try { const r = await toPdf(f, bytes);
        if (r && r.png) await addFiles([new File([r.png], f.name.replace(/\.[^.]+$/, '') + '.png', { type: 'image/png' })]);
        else if (r) await addFiles([new File([r], f.name.replace(/\.[^.]+$/, '') + '.pdf', { type: 'application/pdf' })]); }
      catch (e) { toast(`${f.name}: ${e.message}`); }
    }
  }
  loadHide();
  paintFiles(); paintEditDoc(); if (val('sizeMode') === 'custom') prefillWH(); paintSizeHint(); schedule();
  askLayout();
}
function paintFiles() {
  $('imgSizeF').classList.toggle('hide', !(st.files.some(f => f.kind === 'img') && !st.files.some(f => f.kind === 'pdf')));
  queueMicrotask(() => nameTab(artName()));
  $('files').innerHTML = st.files.map((f, i) => {
    let d;
    if (f.kind === 'pdf') {
      const sizes = [...new Set(f.info.map(p => `${E.un(p.TW / IN)} x ${E.uq(p.TH / IN)}`))];
      const bl = [...new Set(f.info.map(p => p.e >= 9 - 0.1 ? 'has bleed' : p.e > 0.1 ? `${E.uq(p.e / IN)} bleed` : 'no bleed'))];
      const c = f.colour, pills = [];   // 8.2.4: every piece of PDF information is a filled label, like the selected buttons
      pills.push(`${f.info.length} page${f.info.length > 1 ? 's' : ''}`);
      sizes.forEach(t => pills.push(t));
      bl.forEach(t => pills.push(t));
      if (c && c.base) pills.push(esc(c.base));
      if (c && c.spots && c.spots.length) c.spots.forEach(n => pills.push(`spot colour: ${esc(n.name)}${n.approx ? ' (about ' + esc(n.approx) + ')' : ''}`));
      else if (c && c.kinds && c.kinds.includes('Spot')) pills.push('spot colour');
      if (c && c.intent) pills.push(`output intent ${esc(c.intent)}`);
      d = pills.map(t => `<span class="fpill">${t}</span>`).join(' ');
    } else d = `image · ${f.bmp.width} x ${f.bmp.height} px`;
    if (f.orig) d += ' · edited';
    return `<li><b title="${esc(f.name)}">${esc(f.name)}</b><button class="x" data-i="${i}" aria-label="Remove ${esc(f.name)}">×</button><small${f.kind === 'pdf' ? ' class="pdfinfo"' : ''}>${f.kind === 'pdf' ? d : esc(d)}</small></li>`;
  }).join('');
}
$('files').addEventListener('click', e => { const b = e.target.closest('.x'); if (!b) return; st.files.splice(+b.dataset.i, 1); paintFiles(); paintEditDoc(); schedule(); });
$('drop').addEventListener('click', () => $('fileIn').click());
$('drop').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('fileIn').click(); } });
$('fileIn').addEventListener('change', e => { addFiles([...e.target.files]); e.target.value = ''; });
for (const ev of ['dragenter', 'dragover']) document.addEventListener(ev, e => { e.preventDefault(); $(cutMode() ? 'cDrop' : 'drop').classList.add('over'); });
for (const ev of ['dragleave', 'drop']) document.addEventListener(ev, e => { e.preventDefault(); if (ev === 'drop' || !e.relatedTarget) { $('drop').classList.remove('over'); $('cDrop').classList.remove('over'); } });
document.addEventListener('drop', e => { if (cutMode() || MODE === 'image' || $('org') && !$('org').classList.contains('hide')) return; if (e.dataTransfer && e.dataTransfer.files.length) addFiles([...e.dataTransfer.files]); });
$('swap').addEventListener('click', () => { st.swap = !st.swap; toast(st.swap ? 'Each pair swapped: page 2 is now the front' : 'Pairs back in file order'); schedule(); });
$('newJob')?.addEventListener('click', () => {
  // start completely fresh: forget the last job's settings, data and view (saved presets and font access stay)
  const mine = k => MODE === 'all' ? k.startsWith('p3i.') && !/^p3i\.(layout|merge|mail)\./.test(k) : k.startsWith('p3i.' + MODE + '.');
  try { for (const k of Object.keys(localStorage)) if (mine(k) && !SHARED_KEYS.includes(k)) localStorage.removeItem(k); } catch (e) {}
  // 7.5.3: the mailings / data merge text blocks and loaded data always start empty for a new job
  try { for (const k of Object.keys(localStorage)) if (/^p3i\.(mfields|mfree|mart|(mail|merge|layout)\.(mfields|mfree)|mail\.mmode|merge\.mmode|mmode)$/.test(k)) localStorage.removeItem(k); } catch (e) {}
  MG.fields = []; MG.free = { on: false, text: '', size: 11, x: null, y: null, cells: {} }; ART.cells = {}; ART.sel = 0; MG.csv = null; MG.sel = -1; MG.rec = 0;
  // navigate instead of reload: a reload lets the browser put back the last typed values into the form fields
  const u = location.pathname + location.search;
  location.replace(u);
});

/* images: standard size closest to the shape (>= 250 dpi), centre-cropped, mirror bleed on a canvas */
async function imagePiece(job, f, B, sizeTxt) {
  const rot = +val('artRot') || 0;
  const rsx = resizeOpt(); const key = B + '|' + sizeTxt + '|' + rot + '|' + JSON.stringify(rsx);
  let im = f.bmp;
  if (rot) { const c0 = document.createElement('canvas'); const sw = rot % 180 !== 0;
    c0.width = sw ? im.height : im.width; c0.height = sw ? im.width : im.height;
    const x0 = c0.getContext('2d'); x0.translate(c0.width / 2, c0.height / 2); x0.rotate(rot * Math.PI / 180); x0.drawImage(im, -im.width / 2, -im.height / 2); im = c0; }
  let c = f.cache[key];
  if (!c) {
    let TW, TH; const rs = resizeOpt(); const forced = rs && rs.mode === 'custom' ? [rs.w / IN, rs.h / IN] : parseWH(sizeTxt);
    if (forced) [TW, TH] = forced;
    else {
      const r = im.width / im.height;
      let close = E.STANDARD.filter(s => Math.abs(s[0] / s[1] - r) / r < 0.03);
      if (!close.length) close = [E.STANDARD.reduce((a, s) => Math.abs(s[0] / s[1] - r) < Math.abs(a[0] / a[1] - r) ? s : a)];
      const good = close.filter(s => im.width / s[0] >= 250);
      [TW, TH] = good.length ? good.reduce((a, s) => s[0] * s[1] > a[0] * a[1] ? s : a) : close.reduce((a, s) => s[0] * s[1] < a[0] * a[1] ? s : a);
    }
    if (rsx && rsx.mode === 'pct') { TW *= rsx.s; TH *= rsx.s; }
    const dpi = Math.max(im.width / TW, im.height / TH);
    const W = Math.round(TW * dpi), H = Math.round(TH * dpi), b = Math.round((B / IN) * dpi);
    const c1 = document.createElement('canvas'); c1.width = W; c1.height = H;
    const s = Math.max(W / im.width, H / im.height), dw = im.width * s, dh = im.height * s;
    c1.getContext('2d').drawImage(im, (W - dw) / 2, (H - dh) / 2, dw, dh);
    const c2 = document.createElement('canvas'); c2.width = W + 2 * b; c2.height = H + 2 * b;
    const x = c2.getContext('2d');
    if (b > 0) for (const [sx, sy] of [[-1, 1], [1, -1], [-1, -1]]) for (const ex of (sx < 0 ? [2 * b, 2 * (b + W)] : [0])) for (const ey of (sy < 0 ? [2 * b, 2 * (b + H)] : [0])) {
      x.setTransform(sx, 0, 0, sy, ex, ey); x.drawImage(c1, b, b); }
    x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(c1, b, b);
    // A PNG keeps its transparent background (JPEG would turn it black); other pictures stay JPEG
    const isPng = !!f.bytes && f.bytes[0] === 0x89 && f.bytes[1] === 0x50 && f.bytes[2] === 0x4E && f.bytes[3] === 0x47;
    const blob = await new Promise(r => c2.toBlob(r, isPng ? 'image/png' : 'image/jpeg', 0.95));
    c = f.cache[key] = { bytes: new Uint8Array(await blob.arrayBuffer()), TW, TH, dpi, png: isPng };
  }
  return job.imagePiece(c.bytes, !!c.png, c.TW * IN, c.TH * IN, B,
    `${f.name}: image placed at ${E.uq(c.TW)} x ${E.uq(c.TH)} (${Math.round(c.dpi)} dpi${rsx ? ', resized' : ''})${B > 0 ? `, ${E.uq(B / IN)} mirror bleed added` : ''}`);
}

// every page of every file, in file order
function allPages() {
  const out = [];
  for (const f of st.files) { if (f.kind === 'pdf') f.info.forEach((_, i) => out.push({ f, i, label: `${f.name} p${i + 1}` })); else out.push({ f, label: f.name }); }
  return out;
}
// the pages in the order set in Edit document (or file order)
function srcPages() { return allPages(); }
function parseRange(txt, n) {
  if (!txt.trim()) return [...Array(n).keys()];
  const out = [];
  for (const part of txt.split(',')) { const m = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/); if (!m) continue;
    const a = +m[1], b = m[2] ? +m[2] : a; for (let i = Math.min(a, b); i <= Math.max(a, b); i++) if (i >= 1 && i <= n) out.push(i - 1); }
  return out;
}

/* ---------- build ---------- */
let timer = null;
function schedule() { clearTimeout(timer); timer = setTimeout(build, 280); }
// The must-choose boxes show red until a choice is made
function reqCue() {
  if (typeof pfColourAll === 'function') pfColourAll();
  const mail = st.layout === 'mail';   // mailing artwork is optional, so its box stays black
  const dz = $('drop'); if (dz) dz.classList.toggle('req-empty', !st.files.length && !mail);
  const cd = $('csvDrop'); if (cd && MODE === 'merge') cd.classList.toggle('req-empty', !(MG && MG.csv));
  const cz = $('cDrop'); if (cz) cz.classList.toggle('req-empty', !CT.raster);
  if (MODE === 'mail' && !MAIL.chosen && !MAIL_ASKED) askMailType();
}
// Mailings start with no label or envelope chosen: a pop-up asks for the choice first
function askMailType() {
  if (document.getElementById('nextStep')) return;
  const festive = document.documentElement.classList.contains('festive');
  const box = document.createElement('div'); box.id = 'nextStep';
  box.innerHTML = '<div class="nxt" role="dialog" aria-modal="true" aria-labelledby="nxtT"><h2 id="nxtT">Labels or envelopes?</h2><p>Choose what you are printing. The label sheet or envelope size is set under Paper, and the address list under Data merge.</p><div class="nxt-opts">' +
    `<button type="button" data-v="labels"${festive ? ` style="color:${popFest('#15803d')}"` : ''}>🏷 Labels</button><button type="button" data-v="env"${festive ? ` style="color:${popFest('#1d4ed8')}"` : ''}>✉ Envelopes</button>` +
    '</div><div class="nxt-foot"><button type="button" id="nxtLater">Choose later</button></div></div>';
  document.body.appendChild(box);
  const close = () => { box.remove(); document.removeEventListener('keydown', esc); };
  const esc = e => { if (e.key === 'Escape') { MAIL_ASKED = true; close(); } };
  document.addEventListener('keydown', esc);
  box.addEventListener('click', e => {
    const b = e.target.closest('button[data-v]');
    if (b) { $('mailType').querySelector(`[data-v="${b.dataset.v}"]`).click(); close(); }
    else if (e.target === box || e.target.id === 'nxtLater') { MAIL_ASKED = true; close(); }
  });
  box.querySelector('button').focus();
}
// progress for the Building indicator: a share of 0 to 1 shows a bar with the percentage; null pulses for a step that cannot report progress
function busyProg(frac, label) {
  const b = $('busy'), t = $('busyTxt'), bar = $('busyBar'); if (!b || !t || !bar) return;
  b.classList.remove('hide');
  t.textContent = label + (frac == null ? '…' : ' · ' + Math.round(frac * 100) + '%');
  bar.style.width = frac == null ? '100%' : Math.round(frac * 100) + '%';
  bar.classList.toggle('pulse', frac == null);
}
async function build() {
  reqCue();
  if (st.building) { st.again = true; return; }
  const ready = st.paper && (st.layout !== 'mail' || MAIL.chosen) && (st.layout || !['all', 'layout', 'merge'].includes(MODE)) && (st.files.length || (st.layout === 'mail' && (MG.csv || mailSpec().type === 'env' || (MG.free.on && MG.free.text.trim()))));
  $('errBox').classList.add('hide');
  if (!ready) { st.out = st.design = null; showEmpty(); paintPad(0); return; }
  st.building = true; $('busy').classList.remove('hide'); st.coverErr = null; busyProg(0, 'Building');
  try {
    const book = st.layout === 'booklet', fit = book && val('bookMode') === 'fit';
    const B = fit ? 0 : Math.max(0, val('bleed')) * IN;
    const o = {
      paper: st.paper, orient: val('orient'), bleed: val('bleed'), gaps: [val('g1'), val('g2')], gapSwap: val('gapSwap'), trimBack: val('trimBack'),
      minMargin: val('minMargin'), allowRotate: val('allowRotate') && !+val('artRot'), cols: Math.max(0, Math.round(val('cols'))), rows: Math.max(0, Math.round(val('rows'))),
      maxCount: Math.max(0, Math.round(val('maxCount'))), trimMarks: val('trimMarks'), infoBar: val('infoBar'), cutter: val('cutter') && (!book || isLeaves() || !fit),
      cutterOffset: val('cutterOffset'), rotateBack: val('rotateBack'), rotateBackFit: val('rotateBack'), regMarks: val('regMarks'),
      sizeName: (val('sizeName') || '').trim() || 'Finish size', note: noteText(), spotNames: spotNamesOf(st.files), finQty: ['ncr', 'tickets', 'mail', 'booklet'].includes(st.layout) ? 0 : Math.max(0, Math.round(val('finQty'))), bookletMode: val('bookMode'), binding: val('binding'),
      padOff: !val('padOn'), padWhere: val('padWhere'), padColor: null,
      bindEdge: bindInfo() ? val('bindEdge') : null, foldMarks: val('foldMarks') && !(st.layout === 'booklet' && val('binding') === 'coil'), foldTurn: val('fold') === 'french' ? 'w' : val('foldAxis'),
      bindText: bindInfo() ? `${val('binding') === 'coil' ? 'Coil bound' : 'Perfect bound'}: ${EDGE_NAME[val('bindEdge')]} edge` : '',
      pageSize: parseWH(val('pageSize')), creep: val('creep'), enlarge: val('enlarge'), printMargin: val('printMargin'),
    };
    // fit edge to edge: no margins or gaps, so nothing can print outside the pieces (cut positions stay in Job details)
    const edge = edgeOn();
    if (edge) Object.assign(o, { gaps: [0, 0], gapSwap: false, minMargin: 0, trimMarks: false, infoBar: false, cutter: false, foldMarks: false, regMarks: false, edgeFit: true });
    const job = new E.Job(); await job.init(); job.fontLoader = sysFontBytes;
    // all source pages in file order, then the page range
    const src = srcPages();
    const pick = parseRange(val('range'), src.length);
    if (!pick.length && !(st.layout === 'mail' && !src.length)) throw new Error('The page range selects no pages.');
    paintPad(pick.length);
    const padNeed = isLeaves() ? pick.length % 2 : (4 - pick.length % 4) % 4;
    if (book && padNeed && val('padOn') && val('padFill') !== 'white') {
      let rgb;
      if (val('padFill') === 'match') { rgb = await pageColor(Math.round(val('padPage')) || 1); setVal('padColor', hex(rgb)); }
      else rgb = unhex(val('padColor'));
      o.padColor = rgb.map(v => v / 255);
    }
    // heavy artwork pages (many full-size images) are previewed from a light copy; the saved file uses the originals
    // a job is also heavy when its pages add up to many image pixels (each page alone may be small): then every PDF page is previewed light
    const pxOf = k => src[k].f.kind === 'pdf' ? pagePixels(src[k].f.doc.getPage(src[k].i)) : 0;
    const pxAll = FULL_BUILD ? 0 : pick.reduce((t, k) => t + pxOf(k), 0);
    const jobHeavy = pxAll > JOB_HEAVY_PX;
    const heavy = pick.map(k => !FULL_BUILD && src[k].f.kind === 'pdf' && (jobHeavy || pxOf(k) > HEAVY_PX));
    if (!FULL_BUILD) st.lite = heavy.some(Boolean);
    const pieces = [];
    for (const [n, k] of pick.entries()) {
      busyProg(0.6 * n / pick.length, 'Preparing pages');
      const s = src[k];
      pieces.push(s.f.kind === 'pdf' ? await job.preparePdfPage(heavy[n] ? await rasterPage(s.f, s.i) : s.f.doc.getPage(s.i), B, `Page ${k + 1}`, +val('artRot'), resizeOpt())
        : await imagePiece(job, s.f, B, val('imgSize')));
      pieces[pieces.length - 1].srcIndex = k + 1;
    }
    busyProg(null, 'Laying out the sheets');
    if (st.swap) for (let i = 0; i + 1 < pieces.length; i += 2) [pieces[i], pieces[i + 1]] = [pieces[i + 1], pieces[i]];
    // perfect-bound cover: first and last pages become the cover (optionally taken out of the inside pages)
    const coverMode = book && ['perfect', 'perfectFlat'].includes(val('binding')) && val('coverOn');
    let coverSrc = null;
    if (coverMode) {
      if (pieces.length < 3) throw new Error('A cover needs at least 3 pages: front cover, inside pages and back cover.');
      coverSrc = { f: src[pick[0]], b: src[pick[pick.length - 1]], fi: pick[0] + 1 };
      if (val('coverOut')) { pieces.shift(); pieces.pop(); }
    }
    const base = ((st.files[0] ? st.files[0].name : MG.csv ? MG.csv.name : 'mailing').replace(/\.[^.]+$/, '') || 'job').replace(/[\\/:*?"<>|]+/g, '_');
    // ---- folding ----
    if (foldOn() && !book && pieces[0]) { o.folds = foldLines(pieces[0].TW, pieces[0].TH);
      const fm = foldMachine(pieces[0].TW, pieces[0].TH);
      o.foldText = `${FOLDS[val('fold')].name} · FOLDER: ` + fm.steps.map(([t, v]) => `${t.replace(/ stop$/, '').replace(/,$/, '')} ${E.uq(v / IN)}`).join(' · '); }
    // ---- mailings: the label or envelope is the artwork the address block is placed on ----
    const mailSp = st.layout === 'mail' ? mailSpec() : null;
    leSrc = pick.length ? src[pick[0]] : null;
    let fitCache = null;   // the artwork is prepared once per job; each label then gets its own form
    const mailBase = async (j, k = 0) => {
      const W = mailSp.W, H = mailSp.H; let p;
      if (pick.length) { const s = src[pick[0]];
        if (!fitCache || fitCache.j !== j) { const raw = s.f.kind === 'pdf' ? await j.preparePdfPage(await lightOrPage(s), 0, '', +val('artRot'), resizeOpt()) : await imagePiece(j, s.f, 0, val('imgSize'));
          fitCache = { j, p: j.fitPiece(raw, W, H, 0, true, 0) }; }
        p = fitCache.p;
        // this label's size and offset, cut off at the label edge (a circle for round labels)
        if (mailSp.type === 'labels' && p.ref) {
          const A = cellArt(k), sw = A.sw ?? 1, sh = A.sh ?? 1, tx = W / 2 * (1 - sw) + A.ax * IN, ty = H / 2 * (1 - sh) - A.ay * IN;
          const clipOps = mailSp.T.round ? circleClip(W / 2, H / 2, Math.min(W, H) / 2) : [PDFLib.rectangle(0, 0, W, H), PDFLib.clip(), PDFLib.endPath()];
          p = { ...p, ref: j.form([PDFLib.pushGraphicsState(), ...clipOps, PDFLib.concatTransformationMatrix(sw, 0, 0, sh, tx, ty), PDFLib.drawObject('P'), PDFLib.popGraphicsState()], [0, 0, W, H], { P: p.ref }) }; } }
      else p = j.blankPiece(W, H, 0);
      if (mailSp.type !== 'env') return p;
      // return address: an optional logo (PNG, JPG or PDF) and optional text, top left
      const ret = val('retAddr').trim(), L = st.retLogo, m = 0.3 * IN;
      let tx = m, ty = m;
      if (L) { const lw = Math.max(0.25, val('retLogoW') || 1.25) * IN, lh = lw * L.h / L.w;
        const lx = Math.min(Math.max(0, val('retLogoX')) * IN, W - lw), ly = Math.min(Math.max(0, val('retLogoY')) * IN, H - lh);
        st.logoBox = { x: lx, y: ly, w: lw, h: lh };
        let lp;
        if (L.kind === 'pdf') { const d = await PDFLib.PDFDocument.load(L.bytes, { ignoreEncryption: true }); lp = await j.preparePdfPage(d.getPage(0), 0, '', 0, resizeOpt()); }
        else lp = await j.imagePiece(L.bytes, L.kind === 'png', L.w, L.h, 0);
        const s = lw / lp.TW, xo = { L: lp.ref }, ops = [];
        if (p.ref && !p.blank) { xo.P = p.ref; ops.push(PDFLib.pushGraphicsState(), PDFLib.drawObject('P'), PDFLib.popGraphicsState()); }
        ops.push(PDFLib.pushGraphicsState(), PDFLib.concatTransformationMatrix(s, 0, 0, s, p.B + lx - lp.B * s, p.B + H - ly - lh - lp.B * s), PDFLib.drawObject('L'), PDFLib.popGraphicsState());
        p = { ...p, blank: false, ref: j.form(ops, [0, 0, p.W, p.H], xo) };
        const pos = val('retLogoPos'); if (pos === 'above') { tx = lx; ty = ly + lh + 0.08 * IN; } else if (pos !== 'corner') { tx = lx + lw + 0.12 * IN; ty = ly; } }
      else st.logoBox = null;
      if (ret) p = await j.mergedPiece(p, [{ text: ret, x: tx, y: ty, size: val('retSize') || 9, font: 'helv', color: [0, 0, 0], align: 'l', lineH: 1.2, skipEmpty: true }]);
      return p;
    };
    // ---- data merge ----
    const mmode = mergeOn() && MG.fields.length ? $('mergeMode').value : null;
    let mergedDesigns = null, mergeNote = '';
    if (MG.csv) {   // preset preview for the field editor
      const tj = new E.Job(); await tj.init(); const tp = [];
      const tcount = st.sides === 'double' && !book ? 2 : 1;
      if (mailSp) tp.push(await mailBase(tj, 0));
      else for (const k of pick.slice(0, tcount)) { const s = src[k];
        tp.push(s.f.kind === 'pdf' ? await tj.preparePdfPage(await lightOrPage(s), B, '', +val('artRot'), resizeOpt()) : await imagePiece(tj, s.f, B, val('imgSize'))); }
      E.designPages(tj, tp); MG.tbytes = await tj.save(); MG.tmpl = tp.map(p => ({ W: p.W, H: p.H, B: p.B, TW: p.TW, TH: p.TH }));
      if (st.files.length) detectArtFont();
      if (mailSp && MG.relayout && MG.fields.length) {   // the label or envelope size changed: put the address block where it belongs on the new size
        const d = newField(''); MG.fields.forEach((f, i) => Object.assign(f, { x: d.x, y: d.y + (i ? i * 0.5 : 0), size: d.size, maxW: d.maxW, align: 'l', side: 0 }));
        saveFields(); paintMerge(); }
      if (mailSp) MG.relayout = false;
    }
    if (mmode && !mailSp) {
      if (st.layout === 'tent' || st.layout === 'place') throw new Error('Data merge does not work with Table tents or Place cards. Set Data merge Process to "Layout only".');
      if (st.layout === 'tickets') throw new Error('Data merge does not work with Event tickets. Use the numbering option, or set Data merge Process to "Layout only".');
      if (st.layout === 'ncr') throw new Error('Data merge does not work with NCR forms. Use the numbering option, or set Data merge Process to "Layout only".');
      if (book) throw new Error('Data merge works with Step & repeat, N-up and Cut & stack. Choose one of those layouts, or set Process to "Layout only".');
      
      const ids = recIdx(); if (!ids.length) throw new Error('The records range selects no records.');
      const dbl = st.sides === 'double', t0 = pieces[0], t1 = dbl ? (val('sameBoth') ? pieces[0] : pieces[1] || null) : null;
      mergedDesigns = [];
      for (const r of ids) { const row = MG.csv.rows[r];
        const f = await mergeSide(job, t0, 0, row), b = t1 ? await mergeSide(job, t1, 1, row) : null;
        f.slotLabel = `Record ${r + 1}`; if (b) b.slotLabel = `Record ${r + 1}`;
        mergedDesigns.push({ front: f, back: b, name: `R${r + 1}` }); }
      mergeNote = `Data merge: ${ids.length} record${ids.length > 1 ? 's' : ''} from ${MG.csv.name}, ${MG.fields.length} field${MG.fields.length > 1 ? 's' : ''}` +
        (pieces.length > (dbl ? 2 : 1) ? ` (preset: page${dbl ? 's 1–2' : ' 1'} of the artwork; other pages are not used)` : '') + '.';
    }
    let res, name; const book_ = book;
    if (mailSp) {
      const cellsN = mailSp.type === 'labels' ? mailSp.T.cols * mailSp.T.rows : 1, st0 = mailSp.type === 'labels' ? Math.min(cellsN - 1, Math.max(0, Math.round(val('labStart')) - 1)) : 0;
      const cellBase = {}, baseFor = async k => cellBase[k] || (cellBase[k] = await mailBase(job, k));
      const useData = mergeOn() && MG.fields.length;
      let list = [];
      if (useData) { const ids = recIdx(); if (!ids.length) throw new Error('The records range selects no records.');
        for (const r of ids) { const k = (list.length + st0) % cellsN; const f = await addFree(job, await mergeSide(job, await baseFor(k), 0, MG.csv.rows[r]), mailSp, k); f.slotLabel = `Record ${r + 1}`; list.push(f); } }
      else { const per = mailSp.type === 'labels' ? cellsN - st0 : 1, typed = mailSp.type === 'env' ? val('delAddr').trim() : '';
        const n = Math.round(val('mailCopies')) > 0 ? Math.round(val('mailCopies')) : per;
        for (let i = 0; i < n; i++) { const k = (i + st0) % cellsN; let pc = await baseFor(k);
  if (typed) { const d = MG.fields[0] || { x: Math.round(mailSp.W / IN * 0.42 * 100) / 100, y: Math.round(mailSp.H / IN * 0.45 * 100) / 100, size: 11 }; pc = await job.mergedPiece(pc, [{ text: typed, x: d.x * IN, y: d.y * IN, size: d.size || 11, font: d.font || 'helv', color: unhex(d.color || '#000000').map(v => v / 255), align: 'l', lineH: d.lineH || 1.15, skipEmpty: true }]); }
          pc = await addFree(job, pc, mailSp, k);
          list.push({ ...pc, slotLabel: mailSp.type === 'env' ? (n > 1 ? `Envelope ${i + 1}` : 'Envelope') : `Copy ${i + 1}` }); } }
      if (mailSp.type === 'labels') res = await E.labelsJob(job, list, mailSp.T, { start: Math.round(val('labStart')), outline: val('labOutline') });
      else res = await E.envJob(job, list, mailSp.W, mailSp.H);
      res.mail = { ...mailSp, count: list.length, data: !!useData, recs: useData ? list.length : 0 };
      name = `${base}_${mailSp.type === 'labels' ? 'labels_' + mailSp.id : 'envelopes_' + mailSp.id}_${list.length}.pdf`.replace(/[#\s/]+/g, '-');
    } else if (st.layout === 'ncr') {
      // NCR (carbonless) sets: page k of the artwork is part k (one page = the same artwork on every part)
      const P = +val('ncrParts'), half = val('ncrSize') === 'half', qty = Math.max(1, Math.round(val('ncrQty')));
      const land = pieces[0].TW > pieces[0].TH + 1;
      let PW = (half ? 5.5 : 8.5) * IN, PH = (half ? 8.5 : 11) * IN; if (land) [PW, PH] = [PH, PW];
      const parts = []; for (let k = 0; k < P; k++) parts.push(job.fitPiece(pieces[Math.min(k, pieces.length - 1)], PW, PH, 0, true, 0));
      const num = numOpts();
      const names = val('ncrNamesOn') ? $('ncrNames').value.split(',').map(t => t.trim()) : null;
      const sheetV = val('ncrPaper'), sheet = sheetV === 'fit' ? null : sheetV.split('x').map(v => +v * IN);
      res = await E.ncrJob(job, parts, { half, qty, order: val('ncrOrder'), numOrder: val('ncrNumOrder'), num, names, sheet, trimMarks: val('trimMarks'), cutter: val('cutter'), offset: val('cutterOffset') });
      res.numInfo = num; Object.assign(res.ncr, { scales: parts.map(f => Math.round(f.scale * 1000) / 10), used: pieces.length, half, order: val('ncrOrder'), numOrder: val('ncrNumOrder'), num, names });
      name = `${base}_NCR-${P}part_${qty}sets_${half ? 'half-page-2up' : 'full-page'}${num.on ? `_${num.start}-${num.start + qty - 1}` : ''}.pdf`;
    } else if (st.layout === 'tickets') {
      // event tickets: n-up from the quantity, every ticket its own number, optional perforations
      const qty = Math.max(1, Math.round(val('tixQty'))), dbl = st.sides === 'double', t0 = pieces[0];
      const back0 = dbl ? (val('sameBoth') ? pieces[0] : pieces[1] || null) : null;
      const num = numOpts();
      if (num.on && (num.x > t0.TW - 12 || num.y > t0.TH - 6)) {   // keep the number on the ticket
        setVal('numX', E.un(Math.max(0.1, Math.round((t0.TW / IN - 1.1) * 16) / 16))); setVal('numY', 0.15); num.x = val('numX') * IN; num.y = val('numY') * IN; }
      const fmt = i => (num.prefix || '') + String(num.start + i).padStart(num.digits || 0, '0');
      const perfs = perfLines(t0.TW, t0.TH);
      if (num.on && perfs && val('num2On')) {   // the same number again on the other side of the perforation
        let x2 = val('numX2') * IN, y2 = val('numY2') * IN;
        const pv = perfs.find(p => p.axis === 'w'), ph = perfs.find(p => p.axis === 'h');
        const sameSide = pv ? (x2 < pv.pos[0]) === (num.x < pv.pos[0]) : ph ? (y2 < ph.pos[0]) === (num.y < ph.pos[0]) : false;
        if (sameSide || x2 > t0.TW - 12 || y2 > t0.TH - 6) {   // start it on the other part
          if (pv) { const P = pv.pos[0]; x2 = num.x < P ? P + 0.1 * IN : 0.15 * IN; y2 = num.y; }
          else { const P = ph.pos[0]; y2 = num.y < P ? P + 0.1 * IN : 0.15 * IN; x2 = num.x; }
          x2 = Math.min(x2, t0.TW - 12); setVal('numX2', E.un(Math.round(x2 / IN * 100) / 100)); setVal('numY2', E.un(Math.round(y2 / IN * 100) / 100));
          x2 = val('numX2') * IN; y2 = val('numY2') * IN; }
        num.second = { x: x2, y: y2 };
      }
      const designs = [];
      for (let i = 0; i < qty; i++) {
        const txt = [{ text: fmt(i), x: num.x, y: num.y, size: num.size, font: num.font, color: num.color, align: 'l' }];
        if (num.second) txt.push({ ...txt[0], x: num.second.x, y: num.second.y });
        const f = num.on ? await job.mergedPiece(t0, txt) : t0;
        designs.push({ front: { ...f, readIdx: num.on ? i : undefined, slotLabel: num.on ? fmt(i) : 'Ticket' }, back: back0, name: `T${i + 1}` });
      }
      if (perfs) { o.folds = perfs; o.foldMarks = true; o.foldTurn = 'w'; o.perfGuide = val('perfGuide');
        o.foldText = 'Perforations: ' + perfs.map(p => (p.axis === 'w' ? 'up/down at ' : 'across at ') + p.pos.map(v => E.uq(Math.round(v / IN * 1000) / 1000)).join(', ') + (p.axis === 'w' ? ' from left' : ' from top')).join(' · '); }
      o.sizeName = 'Ticket';
      const order = val('tixOrder') === 'seq' ? 'seq' : 'cutstack';
      res = await E.gridJob(job, designs, o, E.modes[order](designs));
      res.tix = { qty, num, order, perfs, fmt }; res.numInfo = num; res.designs = qty;
      const sn = E.sheetName(res.SW, res.SH);
      name = `${base}_tickets_${qty}_${res.G.count}up_${sn}${num.on ? `_${num.start}-${num.start + qty - 1}` : ''}${res.sides === 2 ? '_double-sided' : ''}.pdf`;
    } else if (st.layout === 'tent') {
      // table tents: strips the full length of the sheet, a base at each end, the two faces meeting on the centre line; only lengthwise cuts
      const faces = val('faces'), art = pieces[0], artLand = art.TW > art.TH + 1;
      const sz = val('tentSize') === 'custom' ? parseWH(val('tentCustom')) : val('tentSize').split('x').map(Number);
      if (!sz) throw new Error('Type the tent face size, e.g. 4.5x6.5.');
      let [fw, fh] = [Math.min(sz[0], sz[1]), Math.max(sz[0], sz[1])];
      const dir = val('tentDir'); if (dir === 'landscape' || (dir === 'auto' && artLand)) [fw, fh] = [fh, fw];
      let PW = fw * IN; const PH = fh * IN, half = val('tentWidth') === 'half';
      const SL = Math.max(...st.paper) * IN, SS = Math.min(...st.paper) * IN, M = 0.375 * IN;
      const cands = [['portrait', SS, SL], ['landscape', SL, SS]].map(([orient, SW, SH]) => {
        const baseD = SH / 2 - PH;
        const n = half ? 2 : Math.floor((SW - 2 * M - 2 * B) / PW + 1e-9), w = half ? SW / 2 : PW;
        return { orient, SW, SH, n, w, x0: half ? 0 : (SW - n * PW) / 2, baseD }; })
        .filter(c => c.n >= 1 && c.baseD >= 0.5 * IN).sort((x, y) => ((y.baseD >= 1.5 * IN) - (x.baseD >= 1.5 * IN)) || (y.n - x.n) || (y.baseD - x.baseD));   // a usable base (1.5"+) first, then the most tents
      if (!cands.length) throw new Error(`A ${E.un(fw)} × ${E.uq(fh)} tent needs two ${E.uq(fh)} faces plus a base at each end: it does not fit on ${st.paper.map(E.un).join(' × ')}${E.suffix()}. Choose a smaller tent or 13 × 19" paper.`);
      const c = cands[0]; PW = c.w;
      const fit = p => p ? job.fitPiece(p, PW, PH, B, true, 0) : null;
      const pairs = [];
      if (faces === 'diff') for (let i = 0; i < pieces.length; i += 2) pairs.push([pieces[i], pieces[i + 1] || null]);
      else pieces.forEach(p => pairs.push(faces === 'same' ? [p, p] : [null, p]));
      const list0 = pairs.map(([A, Bf], k) => ({ a: fit(A), b: fit(Bf), label: `Tent ${k + 1}` }));
      const copies = Math.round(val('tentQty'));
      const list = copies > 0 ? list0.flatMap(d => Array.from({ length: copies }, () => d)) : list0.length === 1 ? Array.from({ length: c.n }, () => list0[0]) : list0;
      res = await E.tentSheetJob(job, list, { SW: c.SW, SH: c.SH, PW, PH, n: c.n, x0: c.x0, B, offset: val('cutterOffset'), trimMarks: val('trimMarks'), foldMarks: true });
      const scales = list0.flatMap(d => [d.a, d.b]).filter(Boolean).map(f => Math.round(f.scale * 1000) / 10);
      res.tent = { tent: true, sheetMode: true, PW, PH, base: c.baseD, faces, designs: list0.length, copies, n: c.n, half, x0: c.x0, total: list.length, scales };
      name = `${base}_table-tent_${E.g(PW / IN)}x${E.g(PH / IN)}_${c.n}up_${E.sheetName(c.SW, c.SH)}.pdf`;
    } else if (st.layout === 'place') {
      // table tents and place cards: faces A (turned) + B (upright) on one strip, with fold marks; tents add a base
      const tent = st.layout === 'tent', faces = val('faces');
      const art = pieces[0], artLand = art.TW > art.TH + 1;
      let PW, PH;
      if (tent) { const sz = val('tentSize') === 'custom' ? parseWH(val('tentCustom')) : val('tentSize').split('x').map(Number);
        if (!sz) throw new Error('Type the tent face size, e.g. 4.5x6.5.');
        let [w, h] = [Math.min(sz[0], sz[1]), Math.max(sz[0], sz[1])];
        const dir = val('tentDir'), land = dir === 'landscape' || (dir === 'auto' && artLand); if (land) [w, h] = [h, w];
        PW = w * IN; PH = h * IN; }
      else { PW = val('pcW') * IN; PH = val('pcH') * IN / 2; if (!(PW > 0 && PH > 0)) throw new Error('Enter the place card size.'); }
      const fit = p => p ? job.fitPiece(p, PW, PH, B, true, 0) : null;
      const pairs = [];
      if (faces === 'diff') for (let i = 0; i < pieces.length; i += 2) pairs.push([pieces[i], pieces[i + 1] || null, `p${pieces[i].srcIndex}${pieces[i + 1] ? '/' + pieces[i + 1].srcIndex : ''}`]);
      else pieces.forEach(p => pairs.push(faces === 'same' ? [p, p, `p${p.srcIndex}`] : [null, p, `p${p.srcIndex}`]));
      let tb = 0, M = val('minMargin') * IN;
      if (tent) {   // the strip runs along the sheet: base = what is left after two faces and the margins
        const [a, bb] = st.paper.map(v => v * IN), SL = Math.max(a, bb), SS = Math.min(a, bb), gap = 0.25 * IN, step = IN / 16;
        const opts = [['portrait', SL, SS], ['landscape', SS, SL]].map(([orient, len, across]) => {
          // the fold between the two faces sits on the sheet's centre line: each face starts from the centre, the base takes what is left below
          let room = Math.floor((len / 2 - PH - M - B) / step) * step; const want = room;
          return { orient, base: Math.min(want, room), room, top: len / 2 - PH - B >= M, count: Math.floor((across - 2 * M + gap) / (PW + 2 * B + gap) + 1e-9) }; })
          .filter(c => c.top && c.base >= 0.5 * IN && c.count >= 1).sort((x, y) => (y.count - x.count) || (y.base - x.base));
        if (!opts.length) throw new Error(`Two ${E.un(PW / IN)} × ${E.uq(PH / IN)} faces plus a base do not fit on ${st.paper.map(E.un).join(' × ')}${E.suffix()}. Choose a smaller tent or 13 × 19" paper.`);
        tb = opts[0].base; o.orient = opts[0].orient; o.allowRotate = false; o.anchorTop = PH;
      }
      const list0 = pairs.map(([A, Bf, nm], k) => { const c = E.tentPiece(job, fit(A), fit(Bf), PW, PH, tb, B); c.slotLabel = `${tent ? 'Tent' : 'Card'} ${k + 1}`; c.srcIndex = k + 1; return { front: c, back: null, name: nm }; });
      const copies = Math.round(val('tentQty'));
      const list = copies > 0 ? list0.flatMap(d => Array.from({ length: copies }, () => d)) : list0;
      o.folds = [{ axis: 'h', pos: tent ? [PH, 2 * PH] : [PH], kind: 'fold' }]; o.foldMarks = true; o.foldTurn = 'h';
      o.sizeName = tent ? 'Tent (flat)' : 'Card (flat)';
      o.foldText = tent ? `Table tent ${E.un(PW / IN)}x${E.un(PH / IN)}: fold at ${E.uq(PH / IN)} and ${E.uq(2 * PH / IN)} from the top, base ${E.uq(tb / IN)}` : `Place card: fold at ${E.uq(PH / IN)} from the top`;
      const mode = copies > 0 ? 'seq' : list0.length > 1 ? 'nupOrder' : 'step';
      res = await E.gridJob(job, list, o, E.modes[mode](list));
      res.tent = { tent, PW, PH, base: tb, faces, designs: list0.length, copies, total: copies > 0 ? list.length : res.G.count * res.sheets };
      name = `${base}_${tent ? 'table-tent' : 'place-card'}_${E.g(PW / IN)}x${E.g(PH / IN)}_${res.G.count}up_${E.sheetName(res.SW, res.SH)}.pdf`;
    } else if (book && isLeaves()) {
      // single leaves (perfect bound / coil): pad to an even count, then cut & stack or one leaf per sheet
      const tag = val('binding') === 'coil' ? 'coil-bound' : 'perfect-bound';
      let leaves = pieces;
      if (!fit) {
        let PW, PH; if (o.pageSize) [PW, PH] = [o.pageSize[0] * IN, o.pageSize[1] * IN]; else { PW = pieces[0].TW; PH = pieces[0].TH; }
        leaves = pieces.map(p => { const f = job.fitPiece(p, PW, PH, B, true, 0); f.srcIndex = p.srcIndex; return f; });
      }
      const need = leaves.length % 2;
      if (need) {
        if (!val('padOn')) throw new Error(`${tag === 'coil-bound' ? 'Coil' : 'Perfect'} binding prints each leaf front and back, so it needs an even number of pages; this job has ${leaves.length}. Tick "Add 1 extra page", or change the pages to use.`);
        const L0 = leaves[0];
        const padP = o.padColor ? job.colorPiece(L0.TW, L0.TH, L0.B, o.padColor) : job.blankPiece(L0.TW, L0.TH, L0.B);
        padP.extra = true;
        const at = val('padWhere') === 'afterFront' ? 1 : val('padWhere') === 'end' ? leaves.length : leaves.length - 1;
        leaves = leaves.slice(); leaves.splice(at, 0, padP);
      }
      leaves.forEach((p, i) => { p.readIdx = i; p.slotLabel = `Page ${i + 1}` + (p.extra ? ' · extra' : ''); });
      if (fit) res = await E.leavesJob(job, leaves, o);
      else {
        const designs = []; for (let i = 0; i < leaves.length; i += 2) designs.push({ front: leaves[i], back: leaves[i + 1], name: `p${i + 1}/${i + 2}` });
        res = await E.gridJob(job, designs, { ...o, sizeName: 'Page size' }, E.modes.cutstack(designs));
      }
      res.leafBook = { n: leaves.length, PW: leaves[0].TW, PH: leaves[0].TH, pad: need, blanks: leaves.map((p, i) => p.blank ? i : -1).filter(i => i >= 0),
        extras: leaves.map((p, i) => p.extra ? i : -1).filter(i => i >= 0) };
      name = `${base}_${tag}_${res.G ? res.G.count + 'up_' : ''}${E.sheetName(res.SW, res.SH)}.pdf`;
    } else if (mmode === 'merge') {
      const list = []; mergedDesigns.forEach(d => { list.push(d.front); if (d.back) list.push(d.back); });
      E.designPages(job, list);
      const per = mergedDesigns[0].back ? 2 : 1;
      res = { mergeOnly: true, SW: list[0].W, SH: list[0].H, sides: per, sheets: mergedDesigns.length, notes: [], scales: [], warn: [],
        pages: list.map(p => ({ side: '', v: [], h: [], slots: [{ r: [p.B, p.B, p.B + p.TW, p.B + p.TH], label: p.slotLabel }] })) };
      name = `${base}_${mergedDesigns.length}records-merged.pdf`;
    } else if (book) {
      res = await E.bookletJob(job, pieces, o);
      name = `${base}_booklet_${E.sheetName(res.SW, res.SH)}.pdf`;
    } else {
      const dbl = st.sides === 'double';
      const designs = mergedDesigns ? mergedDesigns : [];
      if (mergedDesigns) {} else if (dbl && val('sameBoth')) pieces.forEach(p => designs.push({ front: p, back: p, name: `p${p.srcIndex}` }));   // same artwork front and back
      else if (dbl) for (let i = 0; i < pieces.length; i += 2) designs.push({ front: pieces[i], back: pieces[i + 1] || null,
        name: `p${pieces[i].srcIndex}` + (pieces[i + 1] ? `/${pieces[i + 1].srcIndex}` : '') });
      else if (!mergedDesigns) pieces.forEach(p => designs.push({ front: p, back: null, name: `p${p.srcIndex}` }));
      const mkey = mmode === 'layoutMerge' ? 'seq' : st.layout === 'nup' ? val('arrange') : st.layout;
      res = await E.gridJob(job, designs, o, E.modes[mkey](designs));
      const sn = E.sheetName(res.SW, res.SH), side = res.sides === 2 ? 'double-sided' : 'single-sided';
      name = st.layout === 'step' ? `${base}_${res.G.count}up_${sn}_${side}.pdf`
        : st.layout === 'cutstack' ? `${base}_cut-and-stack_${res.G.count}up_${sn}_${side}.pdf`
        : mkey === 'nupOrder' ? `${base}_${pieces.length}pages_${res.G.count}up_${sn}_${side}.pdf`
        : `${base}_${designs.length}designs_${res.G.count}up_${sn}_${side}.pdf`;
      if (bindInfo()) name = name.replace(/\.pdf$/, `_${val('binding') === 'coil' ? 'coil' : 'perfect-bound'}.pdf`);
      if (mergedDesigns) name = name.replace(/\.pdf$/, `_${mergedDesigns.length}records.pdf`);
      if (dbl && val('sameBoth')) name = name.replace('_double-sided', '_same-both-sides');
      res.designs = designs.length;
    }
    if (mmode !== 'merge') name = name.replace(/\.pdf$/i, '-imposed.pdf');
    // spine width and cover
    st.cover = null; st.spine = null;
    if (book && ['perfect', 'perfectFlat'].includes(val('binding'))) {
      const n = res.leafBook ? res.leafBook.n : res.n, cal = val('caliper') === 'custom' ? val('caliperC') : +val('caliper');
      const S = n / 2 * cal * IN, PW = res.leafBook ? res.leafBook.PW : res.PW, PH = res.leafBook ? res.leafBook.PH : res.PH;
      st.spine = { S, n, cal, PW, PH };
      if (coverMode) {
        try {
          const cj = new E.Job(); await cj.init(); cj.fontLoader = sysFontBytes;
          const Bc = Math.max(0, val('bleed')) * IN;
          const prep = async s => s.f.kind === 'pdf' ? cj.preparePdfPage(await lightPage(s), Bc, '', +val('artRot'), resizeOpt()) : imagePiece(cj, s.f, Bc, val('imgSize'));
          const fp = cj.fitPiece(await prep(coverSrc.f), PW, PH, Bc, true, 0), bp = cj.fitPiece(await prep(coverSrc.b), PW, PH, Bc, true, 0);
          let spinePiece = null, rgb = null;
          if (val('spineSrc') === 'upload') {
            const sf = st.spineFile; if (!sf) throw new Error('Choose the spine artwork file, or set Spine to "Make it from the covers".');
            spinePiece = sf.kind === 'pdf' ? await cj.preparePdfPage(await lightPage({ f: sf, i: 0 }), 0, 'spine') : await cj.imagePiece(sf.bytes, sf.png, sf.bmp.width, sf.bmp.height, 0, 'spine');
          } else {
            if (!st.spineColUser) { rgb = await pageColor(coverSrc.fi); $('spineCol').value = hex(rgb); } else rgb = unhex(val('spineCol'));
          }
          const c01 = (rgb || [255, 255, 255]).map(v => v / 255), lum = 0.3 * c01[0] + 0.59 * c01[1] + 0.11 * c01[2];
          const ci = await E.coverJob(cj, fp, bp, { paper: st.paper, PW, PH, b: Bc, S, spineColor: c01, spinePiece, spineText: val('spineSrc') === 'auto' ? val('spineText').trim() : '',
            spineTextColor: lum < 0.55 ? [1, 1, 1] : [0, 0, 0], trimMarks: val('trimMarks'), infoBar: val('infoBar'), note: noteText(), spotNames: spotNamesOf(st.files) });
          st.cover = { bytes: await cj.save(), name: `${base}_cover_spine-${E.uq(S / IN)}in.pdf`, info: ci };
        } catch (e) { st.coverErr = e.message || String(e); }
      }
    }
    paintSpine();
    res.mergeNote = mergeNote; res.badChars = job.badChars || 0; res.fontMissing = job.fontMissing ? [...job.fontMissing] : [];
    busyProg(null, 'Saving the PDF');
    const outBytes = await job.save();
    if (FULL_BUILD) { st.fullBytes = outBytes; st.fullCover = st.cover ? st.cover.bytes : null; return; }
    st.out = outBytes; st.outName = name; st.res = res; st.pieces = pieces;
    paintMerge(true);
    st.designName = `${base}_print-ready.pdf`; st.design = null;
    busyProg(0.9, 'Drawing the preview');
    await showPdf(st.out, true);
    st.bind = bindInfo();
    if (book_ && res.leafBook) await makeLeafPages(res); else if (book_) { await makeBookPages(res); } else { rd.r = null; rd.pages = []; }
    await redraw();
    renderCards(res, pieces, o);
    $('saveOut').disabled = false; $('saveDesign').disabled = fit; sheetReady(true);
    if (val('safeCheck') && !fit) safeArea(pieces).then(w => { if (w.length && st.res === res) addSafe(w); });
  } catch (e) {
    if (FULL_BUILD) throw e;
    console.error(e); st.out = null; $('saveOut').disabled = true; $('saveDesign').disabled = true; sheetReady(false);
    $('errBox').textContent = e.message || String(e); $('errBox').classList.remove('hide'); $('cards').innerHTML = '';
  } finally {
    st.building = false; $('busy').classList.add('hide');
    if (st.again) { st.again = false; schedule(); }
  }
}
/* ---------- light preview of heavy artwork (the saved print file always keeps the originals) ---------- */
let FULL_BUILD = false;
const HEAVY_PX = 40e6;     // total image pixels on one artwork page above which the preview uses a light copy
const JOB_HEAVY_PX = 150e6; // total image pixels across the whole job above which all PDF pages preview light
const RASTER_DPI = 110;   // preview resolution for heavy pages (on screen only; the saved file uses the originals)
function pagePixels(page) {
  const ctx = page.node.context, N = k => PDFLib.PDFName.of(k), seen = new Set(); let total = 0;
  const num = v => { const o = v && ctx.lookup(v); return o && o.asNumber ? o.asNumber() : 0; };
  const walk = (resRef, depth) => {
    const res = resRef && ctx.lookup(resRef); if (!res || !res.get || depth > 6) return;
    const xo = res.get(N('XObject')), xd = xo && ctx.lookup(xo); if (!xd || !xd.entries) return;
    for (const [, ref] of xd.entries()) {
      const key = ref.toString(); if (seen.has(key)) continue; seen.add(key);
      const o = ctx.lookup(ref), d = o && (o.dict || o); if (!d || !d.get) continue;
      const sub = d.get(N('Subtype')) && d.get(N('Subtype')).toString();
      if (sub === '/Image') total += num(d.get(N('Width'))) * num(d.get(N('Height')));
      else if (sub === '/Form') walk(d.get(N('Resources')), depth + 1);
    }
  };
  try { walk(page.node.Resources(), 0); } catch (e) { console.warn('image scan', e); }
  return total;
}
// a page of a PDF artwork as a light, same-size copy: the page rendered at RASTER_DPI, with the same rotation and boxes
// the page a preset preview lays out: heavy artwork is the light copy the preview uses (the saved file keeps the originals)
const lightOrPage = s => (!FULL_BUILD && s.f.kind === 'pdf' && pagePixels(s.f.doc.getPage(s.i)) > HEAVY_PX) ? rasterPage(s.f, s.i) : s.f.doc.getPage(s.i);
async function rasterPage(f, i) {
  f.raster = f.raster || new Map();
  if (!f.raster.has(i)) f.raster.set(i, (async () => {
    const doc = await pjs(f), p = await doc.getPage(i + 1);
    const [vx, vy, vx2, vy2] = p.view, vw = vx2 - vx, vh = vy2 - vy;
    const vp = p.getViewport({ scale: RASTER_DPI / 72, rotation: 0 });
    const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height);
    await p.render({ canvasContext: cx, viewport: vp }).promise;
    const jpg = new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/jpeg', 0.8))).arrayBuffer());
    p.cleanup(); c.width = c.height = 0; doc.cleanup();   // release decoded images so memory does not build up page after page
    const out = await PDFLib.PDFDocument.create(), pg = out.addPage([vw, vh]);
    const img = await out.embedJpg(jpg); pg.drawImage(img, { x: 0, y: 0, width: vw, height: vh });
    const op = f.doc.getPage(i);
    pg.setRotation(PDFLib.degrees(op.getRotation().angle));
    for (const [name, set] of [['TrimBox', 'setTrimBox'], ['BleedBox', 'setBleedBox']]) {
      const b = rawBoxOf(op, name); if (b) pg[set](b[0] - vx, b[1] - vy, b[2] - b[0], b[3] - b[1]); }
    f.rasterJpg = f.rasterJpg || new Map(); f.rasterJpg.set(i, jpg);
    // reload the copy: pdf-lib drops images when a page built in memory is embedded directly
    return (await PDFLib.PDFDocument.load(await out.save(), { ignoreEncryption: true })).getPage(0);
  })());
  return f.raster.get(i);
}
function rawBoxOf(page, name) {   // the raw box entry of a page, or null when the page does not set it
  const ctx = page.node.context, v = page.node.get(PDFLib.PDFName.of(name)), a = v && ctx.lookup(v);
  if (!a || !a.size || !a.size()) return null; const n = [0, 1, 2, 3].map(k => { const o = ctx.lookup(a.get(k)); return o && o.asNumber ? o.asNumber() : NaN; });
  return n.some(Number.isNaN) ? null : [Math.min(n[0], n[2]), Math.min(n[1], n[3]), Math.max(n[0], n[2]), Math.max(n[1], n[3])];
}
// the page to build from for an artwork item {f, i}: the light copy when the page is heavy and this is not a full save
async function lightPage(s) {
  if (!FULL_BUILD && s.f.kind === 'pdf' && pagePixels(s.f.doc.getPage(s.i)) > HEAVY_PX) return rasterPage(s.f, s.i);
  return s.f.doc.getPage(s.i);
}
// the full-quality output, built on demand for saving (the preview keeps the light copy)
async function fullOutput() {
  while (st.building) await new Promise(r => setTimeout(r, 150));
  FULL_BUILD = true; st.fullBytes = null;
  try { await build(); } catch (e) { $('errBox').textContent = e.message || String(e); $('errBox').classList.remove('hide'); }
  finally { FULL_BUILD = false; }
  const b = st.fullBytes, c = st.fullCover; st.fullBytes = st.fullCover = null; return { out: b, cover: c };
}
async function designBytes(light) {   // light: for previews, heavy artwork pages come from their light copy
  const job = new E.Job(); await job.init();
  // re-prepare into a fresh document so it stands alone
  const B = Math.max(0, val('bleed')) * IN, src = srcPages();
  const ps = [];
  for (const k of parseRange(val('range'), src.length)) { const s = src[k];
    const hv = light && s.f.kind === 'pdf' && pagePixels(s.f.doc.getPage(s.i)) > HEAVY_PX;
    ps.push(s.f.kind === 'pdf' ? await job.preparePdfPage(hv ? await rasterPage(s.f, s.i) : s.f.doc.getPage(s.i), B, '', +val('artRot'), resizeOpt()) : await imagePiece(job, s.f, B, val('imgSize'))); }
  E.designPages(job, ps);
  return await job.save();
}

function resizeOpt() {
  const m = val('sizeMode');
  if (m === 'pct') { const p = val('scalePct'); return p > 0 && p !== 100 ? { mode: 'pct', s: p / 100 } : null; }
  if (m === 'custom') { const wh = parseWH(val('newSize')); return wh ? { mode: 'custom', w: wh[0] * IN, h: wh[1] * IN, fit: val('lockAR') ? 'fill' : val('fitMode') } : null; }
  return null;
}
/* colour of a page: the most common colour around its edges (its background / theme colour) */
const colorCache = {};
async function pageColor(k) {
  const src = srcPages();
  const s = src[k - 1]; if (!s) throw new Error(`There is no page ${k} to match the colour of.`);
  const key = s.f.name + '|' + (s.i || 0) + '|' + s.f.bytes.length;
  if (colorCache[key]) return colorCache[key];
  const c = document.createElement('canvas'); const ctx = c.getContext('2d', { willReadFrequently: true });
  if (s.f.kind === 'pdf' && pagePixels(s.f.doc.getPage(s.i)) > HEAVY_PX) {
    await rasterPage(s.f, s.i); const bmp = await createImageBitmap(new Blob([s.f.rasterJpg.get(s.i)], { type: 'image/jpeg' }));
    const sc = 220 / Math.max(bmp.width, bmp.height); c.width = Math.ceil(bmp.width * sc); c.height = Math.ceil(bmp.height * sc); ctx.drawImage(bmp, 0, 0, c.width, c.height);
  } else if (s.f.kind === 'pdf') {
    const d = await pdfjsLib.getDocument({ data: s.f.bytes.slice(0), isEvalSupported: false }).promise;
    const p = await d.getPage(s.i + 1); const v0 = p.getViewport({ scale: 1 }); const vp = p.getViewport({ scale: 220 / Math.max(v0.width, v0.height) });
    c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height); await p.render({ canvasContext: ctx, viewport: vp }).promise; d.destroy();
  } else { const im = s.f.bmp, sc = 220 / Math.max(im.width, im.height); c.width = Math.ceil(im.width * sc); c.height = Math.ceil(im.height * sc); ctx.drawImage(im, 0, 0, c.width, c.height); }
  const D = ctx.getImageData(0, 0, c.width, c.height).data, cnt = new Map(), band = Math.max(3, Math.round(Math.min(c.width, c.height) * 0.08));
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    if (x >= band && x < c.width - band && y >= band && y < c.height - band) continue;
    const i = (y * c.width + x) * 4, q = ((D[i] >> 3) << 10) | ((D[i + 1] >> 3) << 5) | (D[i + 2] >> 3);
    const e = cnt.get(q) || [0, 0, 0, 0]; e[0]++; e[1] += D[i]; e[2] += D[i + 1]; e[3] += D[i + 2]; cnt.set(q, e);
  }
  let best = null; for (const e of cnt.values()) if (!best || e[0] > best[0]) best = e;
  const rgb = best ? [best[1] / best[0], best[2] / best[0], best[3] / best[0]].map(Math.round) : [255, 255, 255];
  return (colorCache[key] = rgb);
}
const hex = rgb => '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('');
const unhex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
function paintPad(count) {
  const book = st.layout === 'booklet', lv = isLeaves(), need = lv ? count % 2 : (4 - count % 4) % 4;
  $('padBox').classList.toggle('hide', !book || !count);
  if (!book || !count) return;
  $('padBox').classList.toggle('ok', !need);
  $('padMsg').textContent = lv
    ? (need ? `${count} pages: each leaf is printed front and back, so 1 more page is needed.` : `${count} pages: an even number, no extra pages needed.`)
    : (need ? `${count} page${count > 1 ? 's' : ''}: a booklet needs a multiple of 4, so ${need} more ${need > 1 ? 'are' : 'is'} needed.` : `${count} pages: a multiple of 4, no extra pages needed.`);
  $('padLab').textContent = `Add ${need || 'no'} extra page${need === 1 ? '' : 's'}`;
  $('padOn').disabled = !need; $('padOpts').classList.toggle('hide', !need || !val('padOn'));
}

/* ---------- new artwork size: width / height boxes ---------- */
const MM = 25.4;
function artSize() {   // current artwork trim size in inches (after the orientation buttons)
  const f = st.files[0]; if (!f) return null;
  let w, h;
  if (f.kind === 'pdf') { const p = f.info[0]; w = p.TW / IN; h = p.TH / IN; } else { w = f.bmp.width; h = f.bmp.height; }
  if (+val('artRot') % 180) [w, h] = [h, w];
  return { w, h, px: f.kind !== 'pdf' };
}
const UM = { in: 1, mm: 25.4, cm: 2.54 };
const unitK = () => UM[val('sizeUnit')] || 1;
const fmtU = v => val('sizeUnit') === 'in' ? String(Math.round(v * 1000) / 1000) : String(Math.round(v * (UM[val('sizeUnit')] || 1) * 100) / 100);
function showWH() {   // newSize (inches) -> width/height boxes in the chosen unit
  const wh = parseWH(val('newSize'));
  $('newW').value = wh ? fmtU(wh[0]) : ''; $('newH').value = wh ? fmtU(wh[1]) : '';
  const st_ = val('sizeUnit') === 'in' ? '0.01' : '0.5'; $('newW').step = st_; $('newH').step = st_;
}
function storeWH(w, h) { if (w > 0 && h > 0) setVal('newSize', `${Math.round(w * 10000) / 10000}x${Math.round(h * 10000) / 10000}`); paintSizeHint(); schedule(); remember(); }
function aspect() { const a = artSize(); if (a) return a.w / a.h; const wh = parseWH(val('newSize')); return wh ? wh[0] / wh[1] : 1; }
function prefillWH() { if (parseWH(val('newSize'))) return; const a = artSize(); if (a && !a.px) setVal('newSize', `${Math.round(a.w * 1000) / 1000}x${Math.round(a.h * 1000) / 1000}`); showWH(); }
$('newW').addEventListener('input', () => { const w = (+$('newW').value || 0) / unitK(); let h = (+$('newH').value || 0) / unitK();
  if (val('lockAR') && w > 0) { h = w / aspect(); $('newH').value = fmtU(h); } $('sizePreset').value = ''; storeWH(w, h); });
$('newH').addEventListener('input', () => { const h = (+$('newH').value || 0) / unitK(); let w = (+$('newW').value || 0) / unitK();
  if (val('lockAR') && h > 0) { w = h * aspect(); $('newW').value = fmtU(w); } $('sizePreset').value = ''; storeWH(w, h); });
$('sizeUnit').addEventListener('change', () => {   // the Size unit is the tool's measurement unit: remember it and apply it everywhere
  try { const p = JSON.parse(localStorage.getItem('p3i.prefs') || '{}'); p.units = val('sizeUnit'); localStorage.setItem('p3i.prefs', JSON.stringify(p)); } catch (e) {}
  if (window.p3iApplyUnits) window.p3iApplyUnits(val('sizeUnit'));
  showWH();
});
$('lockAR').addEventListener('change', () => { if (val('lockAR')) { const w = (+$('newW').value || 0) / unitK(); if (w > 0) { const h = w / aspect(); $('newH').value = fmtU(h); storeWH(w, h); } } });
$('swapWH').addEventListener('click', () => { const wh = parseWH(val('newSize')); if (!wh) return; setVal('newSize', `${wh[1]}x${wh[0]}`); showWH(); storeWH(wh[1], wh[0]); });
$('sizePreset').addEventListener('change', () => {
  const v = $('sizePreset').value; if (!v) return;
  const mm = v.startsWith('mm:'); let [w, h] = parseWH(v.replace('mm:', ''));
  if (mm) { w /= MM; h /= MM; setVal('sizeUnit', 'mm'); }
  const a = artSize(); if (a && (a.w > a.h) !== (w > h) && v !== '2x3.5' && v !== '3.5x2') [w, h] = [h, w];   // match the artwork's orientation
  setVal('lockAR', false); setVal('newSize', `${w}x${h}`); showWH(); segs(); storeWH(w, h);
});
$('sizeMode').addEventListener('change', () => { if (val('sizeMode') === 'custom') prefillWH(); });
function paintSizeHint() {
  const el = $('sizeHint'), a = artSize(), m = val('sizeMode');
  if (!a || m === 'orig') { el.textContent = ''; return; }
  const both = (w, h) => `${E.uq(w)} × ${E.uq(h)} (${Math.round(w * MM)} × ${Math.round(h * MM)} mm)`;
  const from = a.px ? 'Image' : `Artwork ${both(a.w, a.h)}`;
  let to = '';
  if (m === 'pct') { const s = val('scalePct') / 100; to = a.px ? `scaled ${Math.round(s * 100)}%` : both(a.w * s, a.h * s); }
  else { const wh = parseWH(val('newSize')); if (wh) to = both(wh[0], wh[1]) + (a.px || val('lockAR') ? '' : ` · ${({ fill: 'fill, edges cropped', fit: 'fit inside', stretch: 'stretched' })[val('fitMode')]}`); }
  el.innerHTML = `${esc(from)} → <b>${esc(to || 'enter a size')}</b>`;
}

/* ---------- preview ---------- */
$('view').addEventListener('click', e => {
  if ($('empty').classList.contains('hide') || e.target.closest('.mbar, .fbar')) return;
  if (!st.files.length) $('fileIn').click();
  else if (!st.paper) { const p = $('secPaper'); p.classList.remove('closed'); p.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); p.classList.remove('flash'); void p.offsetWidth; p.classList.add('flash'); }
});
new MutationObserver(() => $('view').classList.toggle('isempty', !$('empty').classList.contains('hide'))).observe($('empty'), { attributes: true, attributeFilter: ['class'] });
function showEmpty() {
  ['fold3d', 'fbar', 'medit', 'mbar'].forEach(id => $(id).classList.add('hide')); $('cards').innerHTML = '';
  $('empty').classList.remove('hide'); $('cv').classList.add('hide'); $('book').classList.add('hide'); $('slist').classList.add('hide'); $('pgBadge').classList.add('hide'); { const ps = $('pgSel'); ps.innerHTML = '<option>No sheet yet</option>'; ps.disabled = true; selSig = ''; } $('zhint').classList.add('hide'); $('dSum').textContent = ''; $('cards').innerHTML = '';
  $('pgLab').textContent = 'No sheet yet'; $('saveOut').disabled = true; $('saveDesign').disabled = true; sheetReady(false);
  $('empty').querySelector('h1').textContent = st.files.length ? 'Now choose the paper' : 'Lay out a print job';
  $('empty').querySelector('p').textContent = !st.files.length ? 'Click here or drop your artwork (PDF, JPG or PNG) to start.'
    : 'Pick the paper size in the options on the right (click here to go there).';
}
async function showPdf(bytes, noDraw) {
  try { if (st.pdf) st.pdf.destroy(); } catch (e) {}
  if (st.spotView) bytes = await spotBytes(bytes);   // 8.2.4: preview only, the saved file is not changed
  st.pdf = await pdfjsLib.getDocument({ data: bytes.slice(0), isEvalSupported: false }).promise;
  st.page = Math.min(st.page, st.pdf.numPages) || 1;
  if (!noDraw) await drawPage();
  queueGuides();
}
/* 8.2.4: spot colours highlighted on the preview */
st.spotView = false;
async function spotBytes(bytes) {
  try { const d = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false }); E.highlightSpots(d); return new Uint8Array(await d.save()); }
  catch (e) { return bytes; }
}
function paintSpot() { $('spotT').setAttribute('aria-pressed', st.spotView); }
$('spotT').addEventListener('click', async () => { st.spotView = !st.spotView; paintSpot(); if (st.out) { await showPdf(st.out, false); redraw(); } });
paintSpot();
/* zoom: 'fit' | 'w' | number (1 = actual size) */
let zoom = 'fit', renderTask = null, lastCss = 1;
const ZSTEPS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8];
function cssScaleFor(z, w, h) {
  const v = $('view'); const W = v.clientWidth - 48, H = v.clientHeight - 48;
  if (z === 'fit') return Math.max(0.05, Math.min(W / w, H / h));
  if (z === 'w') return Math.max(0.05, W / w);
  return z * 96 / 72;
}
function zoomPct() { return Math.round(lastCss * 72 / 96 * 100); }
function paintZoom() {
  const sel = $('zSel');
  const known = [...sel.options].some(o => !o.dataset.c && o.value === String(zoom));
  let cust = sel.querySelector('option[data-c]');
  if (!known) { if (!cust) { cust = document.createElement('option'); cust.dataset.c = 1; sel.appendChild(cust); } cust.value = String(zoom); cust.textContent = Math.round(zoom * 100) + '%'; }
  else if (cust) cust.remove();
  sel.value = String(zoom);
  if (zoom === 'fit' || zoom === 'w') sel.options[sel.selectedIndex].textContent = (zoom === 'fit' ? 'Fit' : 'Fit width') + (st.pdf ? ` (${zoomPct()}%)` : '');
}
async function drawPage(anchor) {
  if (!st.pdf) return;
  const n = st.pdf.numPages, p = await st.pdf.getPage(st.page);
  const v1 = p.getViewport({ scale: 1 });
  const view = $('view');
  // remember the point under the anchor (sheet fraction) to keep it in place
  let fx = 0.5, fy = 0.5, ax = view.clientWidth / 2, ay = view.clientHeight / 2;
  const cv = $('cv');
  if (anchor && !cv.classList.contains('hide')) {
    const r = cv.getBoundingClientRect(), vr = view.getBoundingClientRect();
    ax = anchor.x - vr.left; ay = anchor.y - vr.top;
    fx = (anchor.x - r.left) / r.width; fy = (anchor.y - r.top) / r.height;
  } else if (!cv.classList.contains('hide')) {
    const r = cv.getBoundingClientRect(), vr = view.getBoundingClientRect();
    fx = (vr.left + vr.width / 2 - r.left) / r.width; fy = (vr.top + vr.height / 2 - r.top) / r.height;
  }
  const css = cssScaleFor(zoom, v1.width, v1.height); lastCss = css;
  const dpr = window.devicePixelRatio || 1;
  let px = css * dpr;
  const maxSide = 14000, maxArea = 120e6;
  px = Math.min(px, maxSide / Math.max(v1.width, v1.height), Math.sqrt(maxArea / (v1.width * v1.height)));
  const vp = p.getViewport({ scale: px });
  if (renderTask) { try { renderTask.cancel(); } catch (e) {} }
  const off = document.createElement('canvas'); off.width = Math.ceil(vp.width); off.height = Math.ceil(vp.height);
  renderTask = p.render({ canvasContext: off.getContext('2d'), viewport: vp });
  try { await renderTask.promise; } catch (e) { return; }
  renderTask = null;
  cv.width = off.width; cv.height = off.height; cv.getContext('2d').drawImage(off, 0, 0);
  drawMarkers(cv.getContext('2d'), px, px / css, v1.height);
  cv.style.width = (v1.width * css) + 'px'; cv.style.height = (v1.height * css) + 'px';
  $('empty').classList.add('hide'); $('book').classList.add('hide'); cv.classList.remove('hide'); $('zhint').classList.remove('hide'); $('zhint').textContent = 'Ctrl + scroll to zoom · drag to move';
  // scroll so the anchored point stays put
  const r = cv.getBoundingClientRect(), vr = view.getBoundingClientRect();
  view.scrollLeft += (r.left + fx * r.width) - (vr.left + ax);
  view.scrollTop += (r.top + fy * r.height) - (vr.top + ay);
  const rr = st.res, perSheet = rr && rr.sides === 2 ? 2 : 1;
  const sheet = Math.ceil(st.page / perSheet), side = perSheet === 2 ? (st.page % 2 ? 'front' : 'back') : '';
  $('pgLab').textContent = `Sheet ${sheet} of ${Math.ceil(n / perSheet)}${side ? ' · ' + side : ''}`;
  $('prev').disabled = st.page <= 1; $('next').disabled = st.page >= n;
  paintZoom(); syncSel(); paintBadge();
}
function setZoom(z, anchor) { zoom = z; paintZoom(); redraw(anchor); }
function stepZoom(dir, anchor) {
  const cur = lastCss * 72 / 96;
  const nxt = dir > 0 ? ZSTEPS.find(s => s > cur + 1e-3) : [...ZSTEPS].reverse().find(s => s < cur - 1e-3);
  if (nxt) setZoom(nxt, anchor);
}
$('zIn').addEventListener('click', () => stepZoom(1));
$('zOut').addEventListener('click', () => stepZoom(-1));
$('zFit').addEventListener('click', () => setZoom('fit'));
$('z100').addEventListener('click', () => setZoom(1));
$('zW')?.addEventListener('click', () => setZoom('w'));
$('zSel').addEventListener('change', e => { const v = e.target.value; setZoom(v === 'fit' || v === 'w' ? v : +v); });
$('view').addEventListener('wheel', e => {
  if (!st.pdf || !(e.ctrlKey || e.metaKey)) return;
  e.preventDefault();
  stepZoom(e.deltaY < 0 ? 1 : -1, { x: e.clientX, y: e.clientY });
}, { passive: false });
$('view').addEventListener('dblclick', e => { if (!st.pdf || e.target.closest('.book')) return; if (zoom === 'fit') setZoom(2, { x: e.clientX, y: e.clientY }); else setZoom('fit'); });
{ // drag to pan; a click (no drag) on a booklet page turns it
  const v = $('view'); let d = null;
  v.addEventListener('pointerdown', e => { if (e.button !== 0 || !st.pdf) return; if (numDragStart(e)) return; d = { x: e.clientX, y: e.clientY, l: v.scrollLeft, t: v.scrollTop, moved: false }; v.classList.add('drag'); v.setPointerCapture(e.pointerId); });
  v.addEventListener('pointermove', e => { if (!d) return; if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 4) d.moved = true; v.scrollLeft = d.l - (e.clientX - d.x); v.scrollTop = d.t - (e.clientY - d.y); });
  v.addEventListener('pointerup', e => {
    if (d && !d.moved && viewMode === 'book') { const el = document.elementFromPoint(e.clientX, e.clientY);
      if (el && el.closest('.half.r, .leaf:not(.back)')) turnPage(1); else if (el && el.closest('.half.l, .leaf.back')) turnPage(-1); }
    d = null; v.classList.remove('drag'); });
  v.addEventListener('pointercancel', () => { d = null; v.classList.remove('drag'); });
}
$('prev').addEventListener('click', () => { if (viewMode === 'book' && rd.r) return turnPage(-1); if (st.page > 1) { st.page--; if (scrollMode) scrollToPage(st.page); else drawPage(); } });
$('next').addEventListener('click', () => { if (viewMode === 'book' && rd.r) return turnPage(1); if (st.pdf && st.page < st.pdf.numPages) { st.page++; if (scrollMode) scrollToPage(st.page); else drawPage(); } });
document.addEventListener('keydown', e => {
  if (cutMode() || e.target.closest('input,select,textarea')) return;
  if (e.key === 'ArrowLeft' || e.key === 'PageUp') $('prev').click(); else if (e.key === 'ArrowRight' || e.key === 'PageDown') $('next').click();
  else if (e.key === '+' || e.key === '=') { e.preventDefault(); stepZoom(1); }
  else if (e.key === '-' || e.key === '_') { e.preventDefault(); stepZoom(-1); }
  else if (e.key === '0') setZoom('fit'); else if (e.key === '1') setZoom(1);
  else if (e.key === 'i' || e.key === 'I') toggleDetails();
  else if ((e.key === 's' || e.key === 'S') && !(viewMode === 'book' && rd.r)) setScroll(!scrollMode);
  else if (e.key === 'p' || e.key === 'P') toggleMk('pg');
  else if (e.key === 'c' || e.key === 'C') toggleMk('cut');
  else if ((e.key === 'h' || e.key === 'H') && st.bind) toggleMk('bind');
  else if ((e.key === 'f' || e.key === 'F') && foldOn()) toggleMk('fold');
  else if ((e.key === 'b' || e.key === 'B') && st.layout === 'booklet') setView(viewMode === 'book' ? 'sheet' : 'book');
});
{ let rt; new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => { if (zoom === 'fit' || zoom === 'w') redraw(); }, 120); }).observe($('view')); }

/* ---------- preview markers (not printed) ---------- */
const mk = { pg: store.get('p3i.mkpg') !== false, cut: store.get('p3i.mkcut') !== false, bind: store.get('p3i.mkbind') !== false, fold: store.get('p3i.mkfold') !== false };
function paintMk() { $('pgT').setAttribute('aria-pressed', mk.pg); $('cutT').setAttribute('aria-pressed', mk.cut); $('bindT').setAttribute('aria-pressed', mk.bind); $('foldT').setAttribute('aria-pressed', mk.fold); $('view').classList.toggle('nopg', !mk.pg); $('view').classList.toggle('nobind', !mk.bind); }
function toggleMk(k) { mk[k] = !mk[k]; store.set('p3i.mk' + k, mk[k]); paintMk(); redraw(); }
$('pgT').addEventListener('click', () => toggleMk('pg'));
$('noteOn').addEventListener('change', () => { $('noteF').classList.toggle('hide', !$('noteOn').checked); schedule(); });
$('cutT').addEventListener('click', () => toggleMk('cut'));
$('bindT').addEventListener('click', () => toggleMk('bind'));
$('foldT').addEventListener('click', () => toggleMk('fold'));
paintMk();
function drawMarkers(ctx, px, k, SHpt, pno) {
  const info = st.res && st.res.pages && st.res.pages[(pno || st.page) - 1];
  if (!info || (!mk.pg && !mk.cut && !mk.bind && !mk.fold)) return;
  const X = x => x * px, Y = y => (SHpt - y) * px, W = ctx.canvas.width, H = ctx.canvas.height;
  ctx.save();
  const tag = (txt, x, y, bg, fg, align) => {
    ctx.font = `700 ${11 * k}px Archivo, system-ui, sans-serif`;
    const w = ctx.measureText(txt).width + 10 * k, h = 17 * k;
    let lx = align === 'c' ? x - w / 2 : align === 'r' ? x - w : x;
    lx = Math.max(1, Math.min(W - w - 1, lx));
    const ly = Math.max(1, Math.min(H - h - 1, y));
    ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(lx, ly, w, h, 4 * k) : ctx.rect(lx, ly, w, h); ctx.fill();
    ctx.fillStyle = fg; ctx.textBaseline = 'middle'; ctx.fillText(txt, lx + 5 * k, ly + h / 2 + 0.5 * k);
  };
  if (mk.cut) {
    ctx.strokeStyle = 'rgba(0,163,224,.95)'; ctx.lineWidth = 1.4 * k; ctx.setLineDash([7 * k, 4 * k]);
    for (const c of info.v) { ctx.beginPath(); ctx.moveTo(X(c.x), 0); ctx.lineTo(X(c.x), H); ctx.stroke(); }
    for (const c of info.h) { ctx.beginPath(); ctx.moveTo(0, Y(c.y)); ctx.lineTo(W, Y(c.y)); ctx.stroke(); }
    if (info.fold && info.fold.length) { ctx.strokeStyle = 'rgba(236,0,140,.9)'; ctx.setLineDash([3 * k, 3 * k]);
      for (const f of info.fold) { ctx.beginPath(); ctx.moveTo(X(f), 0); ctx.lineTo(X(f), H); ctx.stroke(); tag('Fold', X(f), H * 0.5, '#ec008c', '#fff', 'c'); } }
    ctx.setLineDash([]);
    // the cutter numbers, placed by the same rule as the PDF (Settings > Cutter numbers)
    ctx.font = `700 ${11 * k}px Archivo, system-ui, sans-serif`;
    const cs = (info.cut || []).slice().sort((p, q) => p.yCut - q.yCut || p.xCut - q.xCut);
    const sideN = cs.filter(s => s.kind === 'side');
    cs.forEach(s => {
      const txt = s.kind === 'side' ? `${sideN.length - sideN.indexOf(s)}. ${s.text}` : s.text;
      if (!s.rot) { tag(txt, X(s.pdfX), Y(s.pdfY) - 13 * k, '#00a3e0', '#fff', 'l'); return; }
      // rotated like the cut mark: reads up the page
      ctx.save(); ctx.translate(X(s.pdfX), Y(s.pdfY)); ctx.rotate(-Math.PI / 2);
      const wt = ctx.measureText(txt).width + 10 * k, h = 17 * k;
      ctx.fillStyle = '#00a3e0'; ctx.fillRect(0, -h / 2, wt, h);
      ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillText(txt, 5 * k, 0);
      ctx.restore();
    });
  }
  if (mk.fold) for (const sl of info.slots) for (const f of (sl.folds || [])) {
    ctx.setLineDash([]); ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 3.6 * k;
    ctx.beginPath(); ctx.moveTo(X(f[0][0]), Y(f[0][1])); ctx.lineTo(X(f[1][0]), Y(f[1][1])); ctx.stroke();
    const pf = f.kind === 'perf'; ctx.strokeStyle = pf ? '#e07b00' : '#0f8a4a'; ctx.lineWidth = 1.8 * k; ctx.setLineDash(pf ? [2.5 * k, 3 * k] : [9 * k, 4 * k, 2 * k, 4 * k]);
    ctx.beginPath(); ctx.moveTo(X(f[0][0]), Y(f[0][1])); ctx.lineTo(X(f[1][0]), Y(f[1][1])); ctx.stroke(); ctx.setLineDash([]);
  }
  if (mk.fold) { const seen = new Set(); for (const sl of info.slots) for (const f of (sl.folds || [])) {
    const vert = Math.abs(f[0][0] - f[1][0]) < 0.5, key = vert ? 'x' + Math.round(f[0][0]) : 'y' + Math.round(f[0][1]);
    if (seen.has(key) || f.v === undefined || info.side === 'BACK') continue; seen.add(key);
    const pf = f.kind === 'perf', tx = `${pf ? 'PERF' : 'FOLD'} ${E.uq(f.v / IN)}`, col = pf ? '#e07b00' : '#0f8a4a';
    if (vert) tag(tx, X(f[0][0]), Math.min(Y(f[0][1]), Y(f[1][1])) + 22 * k, col, '#fff', 'c'); else tag(tx, Math.max(X(f[0][0]), X(f[1][0])) - 4 * k, Y(f[0][1]) - 8.5 * k, col, '#fff', 'r'); } }
  if (mk.bind && st.bind) {
    const bi = st.bind;
    for (const sl of info.slots) {
      if (!sl.edge) continue;
      const [l, b, r, t] = sl.r, vert = sl.edge === 'l' || sl.edge === 'r';
      if (bi.type === 'perfectFlat') {
        const w = bi.glue;
        const rx = sl.edge === 'l' ? [l, b, l + w, t] : sl.edge === 'r' ? [r - w, b, r, t] : sl.edge === 'b' ? [l, b, r, b + w] : [l, t - w, r, t];
        ctx.fillStyle = 'rgba(236,0,140,.28)'; ctx.fillRect(X(rx[0]), Y(rx[3]), X(rx[2]) - X(rx[0]), Y(rx[1]) - Y(rx[3]));
        ctx.strokeStyle = '#ec008c'; ctx.lineWidth = 1.5 * k; ctx.setLineDash([]);
        ctx.beginPath(); if (vert) { const xx = X(sl.edge === 'l' ? rx[2] : rx[0]); ctx.moveTo(xx, Y(t)); ctx.lineTo(xx, Y(b)); } else { const yy = Y(sl.edge === 'b' ? rx[3] : rx[1]); ctx.moveTo(X(l), yy); ctx.lineTo(X(r), yy); } ctx.stroke();
      } else {
        const len = vert ? t - b : r - l, cs = holeCenters(len, bi);
        ctx.lineWidth = 1.2 * k; ctx.setLineDash([]);
        for (const c of cs) {
          const hx = sl.edge === 'l' ? l + bi.dist : sl.edge === 'r' ? r - bi.dist : l + c;
          const hy = sl.edge === 'b' ? b + bi.dist : sl.edge === 't' ? t - bi.dist : b + c;
          ctx.beginPath(); ctx.arc(X(hx), Y(hy), Math.max(1.5 * k, bi.dia / 2 * px), 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(25,25,25,.85)'; ctx.fill(); ctx.strokeStyle = '#ec008c'; ctx.stroke();
        }
      }
    }
  }
  if (mk.pg) for (const sl of info.slots) {
    if (!sl.label) continue;
    const cx = X((sl.r[0] + sl.r[2]) / 2), cy = Y(sl.r[3]) + 6 * k;
    tag(sl.label, cx, cy, sl.label === 'Blank' ? '#6b6b6b' : '#ec008c', '#fff', 'c');
  }
  ctx.restore();
}

/* ---------- view mode: press sheets or the finished booklet ---------- */
let viewMode = 'sheet', lastLayout = null;
const rd = { pages: [], spreads: [], i: 0, urls: [], busy: false, r: null };
function setView(m) {
  viewMode = m;
  for (const b of $('viewSeg').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.v === m);
  selSig = ''; redraw();
}
$('viewSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setView(b.dataset.v); });
function redraw(anchor) {
  st.bind = bindInfo();   // the binding marks always follow the current Binding setting, even when a preview finishes later
  if (typeof paintShare === 'function') setTimeout(paintShare, 0);
  if (viewMode !== 'fold') { $('fold3d').classList.add('hide'); $('fbar').classList.add('hide'); }
  if (viewMode === 'cover' && st.cover && !MG.editing) { $('scrollSeg').classList.add('hide'); paintShare(); return drawCover(); }
  if (viewMode === 'fold' && foldOn() && !MG.editing) { $('scrollSeg').classList.add('hide'); $('mbar').classList.add('hide'); $('medit').classList.add('hide'); return drawFold(); }
  if (MG.editing) { $('scrollSeg').classList.add('hide'); return drawEditor(); }
  $('mbar').classList.add('hide'); $('medit').classList.add('hide');
  $('scrollSeg').classList.toggle('hide', viewMode === 'book' && !!rd.r);
  if (viewMode === 'book' && rd.r && rd.pages.length) { $('slist').classList.add('hide'); return drawBook(); }
  $('book').classList.add('hide');
  if (scrollMode && st.pdf) return drawScroll();
  $('slist').classList.add('hide');
  if (st.pdf) $('cv').classList.remove('hide');
  return drawPage(anchor);
}
async function makeBookPages(r) {
  rd.urls.forEach(u => URL.revokeObjectURL(u)); rd.urls = [];
  const pages = new Array(r.n).fill(null);
  const s = Math.min(3, 1500 / r.PH);
  for (let k = 0; k < r.order.length; k++) for (const side of [0, 1]) {
    busyProg(0.9 + 0.1 * (k * 2 + side) / (r.order.length * 2), 'Drawing the preview');
    const pair = side ? r.order[k].back : r.order[k].front;
    const pg = await st.pdf.getPage(k * 2 + side + 1);
    const vp = pg.getViewport({ scale: s });
    let c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    if (side && r.rotBack) { const c2 = document.createElement('canvas'); c2.width = c.width; c2.height = c.height;
      const x = c2.getContext('2d'); x.translate(c.width, c.height); x.rotate(Math.PI); x.drawImage(c, 0, 0); c = c2; }
    for (const j of [0, 1]) {
      // When the back sheet is rotated 180°, left and right positions swap in the canvas,
      // so we also swap which page index we assign to position j.
      const idx = (side && r.rotBack) ? pair[1 - j] : pair[j];
      const shift = (j === 0 ? 1 : -1) * r.creepIn * k;
      const sx = (r.x0 + j * r.PW + shift) * s, sy = (r.SH - r.y0 - r.PH) * s;
      const pc = document.createElement('canvas'); pc.width = Math.round(r.PW * s); pc.height = Math.round(r.PH * s);
      const x = pc.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, pc.width, pc.height); x.drawImage(c, -sx, -sy);
      const blob = await new Promise(res => pc.toBlob(res, 'image/jpeg', 0.88));
      const url = URL.createObjectURL(blob); rd.urls.push(url);
      pages[idx] = { url, blank: r.blanks.includes(idx) };
    }
  }
  const n = r.n, sp = [[null, 0]];
  for (let i = 1; i + 1 <= n - 2; i += 2) sp.push([i, i + 1]);
  sp.push([n - 1, null]);
  rd.pages = pages; rd.spreads = sp; rd.r = r; rd.i = Math.min(rd.i, sp.length - 1);
}
async function makeLeafPages(res) {
  rd.urls.forEach(u => URL.revokeObjectURL(u)); rd.urls = [];
  const L = res.leafBook, pages = new Array(L.n).fill(null);
  const s = Math.min(3, 1500 / L.PH);
  for (let pi = 0; pi < res.pages.length; pi++) {
    busyProg(0.9 + 0.1 * pi / res.pages.length, 'Drawing the preview');
    const info = res.pages[pi]; if (!info.slots.some(sl => sl.idx !== undefined && sl.idx !== null && !pages[sl.idx])) continue;
    const pg = await st.pdf.getPage(pi + 1), vp = pg.getViewport({ scale: s });
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    for (const sl of info.slots) {
      if (sl.idx === undefined || sl.idx === null || pages[sl.idx]) continue;
      const [l, b, r, t] = sl.r, cw = (r - l) * s, ch = (t - b) * s;
      const turn = sl.rot % 180 !== 0;
      const pc = document.createElement('canvas'); pc.width = Math.round(turn ? ch : cw); pc.height = Math.round(turn ? cw : ch);
      const x = pc.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, pc.width, pc.height);
      x.translate(pc.width / 2, pc.height / 2); x.rotate(sl.rot * Math.PI / 180);
      x.drawImage(c, l * s, (res.SH - t) * s, cw, ch, -cw / 2, -ch / 2, cw, ch);
      const blob = await new Promise(rs => pc.toBlob(rs, 'image/jpeg', 0.88));
      const url = URL.createObjectURL(blob); rd.urls.push(url);
      pages[sl.idx] = { url, blank: L.blanks.includes(sl.idx) };
    }
  }
  const n = L.n, sp = [[null, 0]];
  for (let i = 1; i + 1 <= n - 2; i += 2) sp.push([i, i + 1]);
  if (n > 1) sp.push([n - 1, null]);
  rd.pages = pages; rd.spreads = sp; rd.r = { n, PW: L.PW, PH: L.PH, extras: L.extras, blanks: L.blanks }; rd.i = Math.min(rd.i, sp.length - 1);
}
function setHalf(el, idx) {
  const p = idx === null || idx === undefined ? null : rd.pages[idx];
  el.classList.toggle('none', !p); el.classList.toggle('blank', !!(p && p.blank));
  el.style.backgroundImage = p && !p.blank ? `url("${p.url}")` : 'none';
  el.innerHTML = p ? `<span class="pgn">${idx === 0 ? 'Page 1 · front cover' : idx === rd.r.n - 1 ? `Page ${idx + 1} · back cover` : `Page ${idx + 1}`}${p.blank ? ' (blank)' : rd.r.extras && rd.r.extras.includes(idx) ? ' (extra)' : ''}</span>` : '';
}
function bookLabel() {
  const n = rd.r.n, i = rd.i, sp = rd.spreads[i];
  return i === 0 ? `Front cover · 1 of ${n}` : i === rd.spreads.length - 1 ? `Back cover · ${n} of ${n}` : `Pages ${sp[0] + 1}–${sp[1] + 1} of ${n}`;
}
function placeBook() {
  const sp = rd.spreads[rd.i], bk = $('book');
  setHalf($('bl'), sp[0]); setHalf($('br'), sp[1]);
  bk.classList.toggle('cover', rd.i === 0); bk.classList.toggle('backc', rd.i === rd.spreads.length - 1);
  $('pgLab').textContent = bookLabel();
  $('prev').disabled = rd.i <= 0; $('next').disabled = rd.i >= rd.spreads.length - 1;
  syncSel(); paintBadge(); paintShare();
}
function drawBook() {
  const r = rd.r, view = $('view');
  const css = cssScaleFor(zoom, 2 * r.PW + 20, r.PH + 30); lastCss = css;
  const bk = $('book');
  bk.style.setProperty('--pw', (r.PW * css) + 'px'); bk.style.setProperty('--ph', (r.PH * css) + 'px');
  $('cv').classList.add('hide'); $('empty').classList.add('hide'); bk.classList.remove('hide'); $('zhint').classList.remove('hide');
  $('zhint').textContent = 'Click a page or use ← → to turn · Ctrl + scroll to zoom';
  const hl = $('holes'), bi = st.bind;
  hl.innerHTML = ''; hl.removeAttribute('style');
  { const coilBooklet = !!(bi && bi.type === 'coil' && st.layout === 'booklet'), sp = bk.querySelector('.spine'); if (sp) sp.style.display = coilBooklet ? 'none' : ''; }
  if (bi && bi.type === 'coil' && st.layout === 'booklet') {
    // the chosen bound edge of each page of the spread
    const pw = r.PW * css, ph = r.PH * css, d = Math.max(3, bi.dia * css), dist = bi.dist * css;
    hl.style.cssText = `left:0;top:0;bottom:auto;width:${2 * pw}px;height:${ph}px;background:none`;
    const dot = (x, y) => { const e = document.createElement('div');
      e.style.cssText = `position:absolute;left:${x - d / 2}px;top:${y - d / 2}px;width:${d}px;height:${d}px;border-radius:50%;border:1px solid #2a2a2a`; hl.appendChild(e); };
    // the bound edge of each page, as the book will look: the left page on the left half, the right page on the right half (no fold line);
    // the cover and back cover show the one page that is there
    for (const pg of [0, 1]) {
      if (pg === 0 && bk.classList.contains('cover')) continue;
      if (pg === 1 && bk.classList.contains('backc')) continue;
      // Left: the holes sit at the spine, on the right-hand side of the left page and the left-hand side of the right page;
      // Right: the holes sit on the outer side of each page
      if (bi.edge === 'l' || bi.edge === 'r') { const xx = bi.edge === 'l' ? (pg === 0 ? pw - dist : pw + dist) : (pg === 0 ? dist : 2 * pw - dist); for (const y of holeCenters(r.PH, bi)) dot(xx, y * css); }
      else { const yy = bi.edge === 't' ? dist : ph - dist; for (const x of holeCenters(r.PW, bi)) dot(pg * pw + x * css, yy); }
    }
    hl.classList.remove('hide');
  } else if (bi && bi.type === 'coil' && (bi.edge === 'l' || bi.edge === 'r')) {
    const cs = holeCenters(r.PH, bi);
    bk.style.setProperty('--hd', Math.max(3, bi.dia * css) + 'px'); bk.style.setProperty('--hx', (bi.dist * css) + 'px'); bk.style.setProperty('--hp', (bi.pitch * css) + 'px');
    hl.style.top = ((r.PH - cs[cs.length - 1] - bi.pitch / 2) * css) + 'px'; hl.style.height = (cs.length * bi.pitch * css) + 'px'; hl.style.bottom = 'auto';
    hl.classList.remove('hide');
  } else hl.classList.add('hide');
  placeBook(); paintZoom();
  if (zoom !== 'fit') { view.scrollLeft = (view.scrollWidth - view.clientWidth) / 2; }
}
function turnPage(dir) {
  if (rd.busy || !rd.r) return;
  const ni = rd.i + dir; if (ni < 0 || ni >= rd.spreads.length) return;
  const cur = rd.spreads[rd.i], nxt = rd.spreads[ni];
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) { rd.i = ni; placeBook(); return; }
  rd.busy = true;
  const leaf = $('leaf'), bk = $('book');
  leaf.classList.toggle('back', dir < 0);
  if (dir > 0) { setHalf($('lf'), cur[1]); setHalf($('lb'), nxt[0]); setHalf($('br'), nxt[1]); $('br').classList.toggle('none', nxt[1] === null); $('br').style.visibility = cur[1] === null ? 'hidden' : ''; }
  else { setHalf($('lf'), cur[0]); setHalf($('lb'), nxt[1]); setHalf($('bl'), nxt[0]); }
  leaf.style.transition = 'none'; leaf.style.transform = 'rotateY(0deg)'; leaf.classList.remove('hide');
  bk.classList.toggle('cover', ni === 0); bk.classList.toggle('backc', ni === rd.spreads.length - 1);
  void leaf.offsetWidth;
  leaf.style.transition = 'transform .7s cubic-bezier(.45,.05,.35,1)';
  leaf.style.transform = dir > 0 ? 'rotateY(-180deg)' : 'rotateY(180deg)';
  let done = false;
  const fin = () => { if (done) return; done = true; rd.i = ni; $('br').style.visibility = ''; leaf.classList.add('hide'); placeBook(); rd.busy = false; };
  leaf.addEventListener('transitionend', fin, { once: true }); setTimeout(fin, 900);
  $('pgLab').textContent = (rd.i = ni, bookLabel()); rd.i = ni - dir;
}

/* ---------- folded view: the finished piece in 3D ---------- */
const FV = { key: '', front: null, back: null, W: 0, H: 0, t: 1, rx: 22, ry: -28, anim: 0 };
function paintViewSeg() {
  const book = st.layout === 'booklet' && !!rd.r, fo = foldOn();
  $('viewSeg').classList.toggle('hide', !(st.layout === 'booklet' || fo || st.cover));
  $('viewSeg').querySelector('[data-v=book]').classList.toggle('hide', st.layout !== 'booklet');
  $('viewSeg').querySelector('[data-v=fold]').classList.toggle('hide', !fo);
  $('viewSeg').querySelector('[data-v=cover]').classList.toggle('hide', !st.cover);
  if (viewMode === 'cover' && !st.cover) viewMode = st.layout === 'booklet' ? 'book' : 'sheet';
  if (viewMode === 'fold' && !fo) viewMode = 'sheet';
  if (viewMode === 'book' && st.layout !== 'booklet') viewMode = 'sheet';
  for (const b of $('viewSeg').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.v === viewMode);
}
async function foldImages() {
  const key = st.outName + '|' + (st.out ? st.out.length : 0) + '|' + val('fold');
  if (FV.key === key && FV.front) return true;
  const bytes = await designBytes(true); const doc = await pdfjsLib.getDocument({ data: bytes, isEvalSupported: false }).promise;
  const imgs = [];
  for (let i = 1; i <= Math.min(2, doc.numPages); i++) {
    const p = await doc.getPage(i), v1 = p.getViewport({ scale: 1 }), sc = Math.min(4, 1800 / v1.width), vp = p.getViewport({ scale: sc });
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    await p.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    const B = (st.pieces[i - 1] || st.pieces[0]).B * sc, o = document.createElement('canvas');
    o.width = Math.round(c.width - 2 * B); o.height = Math.round(c.height - 2 * B);
    o.getContext('2d').drawImage(c, -B, -B); imgs.push(o.toDataURL('image/jpeg', 0.9));
  }
  doc.destroy();
  FV.front = imgs[0]; FV.back = st.sides === 'double' ? (val('sameBoth') ? imgs[0] : imgs[1] || null) : null;
  FV.W = st.pieces[0].TW; FV.H = st.pieces[0].TH; FV.key = key;
  return true;
}
// which panel folds first, then the next, ...: the order the user picks in the fold bar (one step per fold)
function foldOrderKids() { const spec = FOLDS[val('fold')]; return !spec || spec.french ? [] : spec.h.slice().sort((a, b) => a[3] - b[3]).map(h => h[1]); }
// always left / right, in reading order (panel 1 is the left-most, or the first one read): the same names for every fold
function panelName(i, n) { return i === 0 ? 'Left panel' : i === n - 1 ? 'Right panel' : `Middle panel (panel ${i + 1})`; }
['fold', 'foldAxis'].forEach(id => $(id).addEventListener('change', () => renderOrder()));
$('fold').addEventListener('change', () => { printDefaults('fold'); segs(); schedule(); });
function renderOrder() {
  const box = $('fOrderRows'), wrap = $('fOrder'), kids = foldOrderKids(), spec = FOLDS[val('fold')];
  FV.orders = FV.orders || {};
  box.innerHTML = '';
  if (kids.length < 2) { wrap.classList.add('hide'); return; }
  wrap.classList.remove('hide');
  const cur = FV.orders[val('fold')] || kids, ax = val('foldAxis');
  for (let k = 0; k < kids.length; k++) {
    const sel = document.createElement('select'), lab = document.createElement('span');
    lab.textContent = ['1st', '2nd', '3rd', '4th', '5th'][k] + ' fold';
    sel.setAttribute('aria-label', `Fold ${k + 1} of ${kids.length}`); sel.title = 'Which panel folds at this step';
    const taken = cur.slice(0, k);
    kids.filter(c => !taken.includes(c)).forEach(c => { const o = document.createElement('option'); o.value = c; o.textContent = panelName(c, spec.n); sel.appendChild(o); });
    sel.value = cur[k];
    sel.addEventListener('change', () => {
      const rest = kids.filter(c => !taken.includes(c) && c !== +sel.value);
      FV.orders[val('fold')] = [...taken, +sel.value, ...rest];
      cancelAnimationFrame(FV.anim); buildFold();
    });
    box.appendChild(lab); box.appendChild(sel);
  }
}
function foldTree() {
  const spec = FOLDS[val('fold')], W = FV.W, H = FV.H;
  if (spec.french) {
    const P = [[0, 0, W / 2, H / 2], [W / 2, 0, W, H / 2], [0, H / 2, W / 2, H], [W / 2, H / 2, W, H]];
    return { P, root: 0, kids: { 0: [[1, 'r', 1, 0], [2, 'b', 1, 1]], 2: [[3, 'r', 1, 0]] }, steps: 2, turn: 'w' };
  }
  const ax = val('foldAxis'), ps = panelSizes(spec, ax === 'w' ? W : H, val('foldComp') * IN);
  const P = []; let c = 0; ps.forEach(v => { P.push(ax === 'w' ? [c, 0, c + v, H] : [0, c, W, c + v]); c += v; });
  const kids = {}; let steps = 0;
  const ord = FV.orders && FV.orders[val('fold')];   // the user's fold order, when chosen: one fold after another
  for (const [a, b, d, s0] of spec.h) { const s = ord ? ord.indexOf(b) : s0; (kids[a] = kids[a] || []).push([b, b > a ? (ax === 'w' ? 'r' : 'b') : (ax === 'w' ? 'l' : 't'), d, s]); steps = Math.max(steps, s + 1); }
  return { P, root: spec.root, kids, steps, turn: ax };
}
function buildFold() {
  renderOrder();
  const view = $('view'), T = foldTree(), W = FV.W, H = FV.H;
  const s = Math.min((view.clientWidth - 80) / W, (view.clientHeight - 140) / H) * 0.8;
  const M = $('fmodel'); M.innerHTML = ''; M.style.width = W * s + 'px'; M.style.height = H * s + 'px';
  FV.hinges = [];
  const face = (r, back) => {
    const f = document.createElement('div'); f.className = 'ff';
    const img = back ? FV.back : FV.front;
    if (img) { f.style.backgroundImage = `url("${img}")`; f.style.backgroundSize = `${W * s}px ${H * s}px`; }
    let bx = r[0], by = r[1];
    if (back) { if (T.turn === 'w') { bx = W - r[2]; f.style.transform = 'rotateY(180deg)'; } else { by = H - r[3]; f.style.transform = 'rotateX(180deg)'; } }
    f.style.backgroundPosition = `${-bx * s}px ${-by * s}px`;
    return f;
  };
  const make = (i, parentRect, side, dir, step) => {
    const r = T.P[i], el = document.createElement('div'); el.className = 'fp';
    el.style.width = (r[2] - r[0]) * s + 'px'; el.style.height = (r[3] - r[1]) * s + 'px';
    if (!parentRect) { el.style.left = r[0] * s + 'px'; el.style.top = r[1] * s + 'px'; }
    else if (side === 'r') { el.style.left = (parentRect[2] - parentRect[0]) * s + 'px'; el.style.top = (r[1] - parentRect[1]) * s + 'px'; el.style.transformOrigin = 'left center'; }
    else if (side === 'l') { el.style.left = -(r[2] - r[0]) * s + 'px'; el.style.top = (r[1] - parentRect[1]) * s + 'px'; el.style.transformOrigin = 'right center'; }
    else if (side === 'b') { el.style.top = (parentRect[3] - parentRect[1]) * s + 'px'; el.style.left = (r[0] - parentRect[0]) * s + 'px'; el.style.transformOrigin = 'center top'; }
    else { el.style.top = -(r[3] - r[1]) * s + 'px'; el.style.left = (r[0] - parentRect[0]) * s + 'px'; el.style.transformOrigin = 'center bottom'; }
    el.appendChild(face(r, false)); el.appendChild(face(r, true));
    if (parentRect) FV.hinges.push({ el, side, dir, step });
    for (const [b, sd, d, st_] of (T.kids[i] || [])) el.appendChild(make(b, r, sd, d, st_));
    return el;
  };
  M.appendChild(make(T.root, null));
  FV.steps = T.steps; FV.s = s;
  const sp = FOLDS[val('fold')];
  $('fName').textContent = sp.name;
  $('fInfo').textContent = sp.french ? `${E.inch(W)} x ${E.inch(H)} → ${E.inch(W / 2)} x ${E.inch(H / 2)}` :
    `${E.inch(W)} x ${E.inch(H)} · panels ${panelSizes(sp, val('foldAxis') === 'w' ? W : H, val('foldComp') * IN).map(v => E.inch(v)).join(' | ')}`;
  applyFold();
}
function applyFold() {
  const t = FV.t, S = FV.steps || 1;
  for (const h of FV.hinges || []) {
    // later folds sit a little further out, so stacked panels never show through each other
    const k = Math.max(0, Math.min(1, t * S - h.step)), a = 180 * k * h.dir, z = (h.step + 1) * 1.6 * k * h.dir;
    const rot = h.side === 'r' ? `rotateY(${a}deg)` : h.side === 'l' ? `rotateY(${-a}deg)` : h.side === 'b' ? `rotateX(${a}deg)` : `rotateX(${-a}deg)`;
    h.el.style.transform = `${rot} translateZ(${z}px)`;
  }
  $('fscene').style.transform = `translate(${FV.px || 0}px, ${FV.py || 0}px) rotateX(${FV.rx}deg) rotateY(${FV.ry}deg)`;
  $('fT').value = Math.round(t * 100);
}
async function drawFold() {
  ['cv', 'book', 'slist', 'empty', 'medit', 'pgBadge', 'zhint'].forEach(id => $(id).classList.add('hide'));
  $('fold3d').classList.remove('hide'); $('fbar').classList.remove('hide');
  if (!st.out || !st.pieces || !st.pieces.length) return;
  await foldImages(); buildFold();
  $('pgLab').textContent = FOLDS[val('fold')].name;
}
// the folded view as one HTML file the client opens in any browser: plays the folding, slider, flat / folded, turn over, drag to rotate
$('fSave').addEventListener('click', async () => {
  if (!st.out || !st.pieces || !st.pieces.length) return;
  await foldImages();
  const T = foldTree(), sp = FOLDS[val('fold')];
  const data = { name: sp.name, info: $('fInfo').textContent, W: FV.W, H: FV.H, front: FV.front, back: FV.back, T, mode: $('fMode').value, speed: FOLD_SPEED[$('fSpeed').value] || 1, title: ((st.files[0] && st.files[0].name) || st.outName || 'job').replace(/\.[^.]+$/, '') };
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(data.title)} · ${esc(sp.name)} preview</title>
<style>
*{box-sizing:border-box}html,body{margin:0;height:100%;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#2b2b2e;color:#222}
header{position:fixed;top:0;left:0;right:0;display:flex;align-items:center;gap:12px;padding:10px 16px;background:#1d1d1f;color:#fff;z-index:5}
header b{font-size:16px}header span{opacity:.75;font-size:13px}
.stage{position:fixed;inset:52px 0 0 0;display:grid;place-items:center;perspective:2200px;cursor:grab;touch-action:none}.stage.drag{cursor:grabbing}
.fscene,.fmodel,.fp{transform-style:preserve-3d}.fscene,.fmodel{position:relative}.fp{position:absolute}
.ff{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden;background-color:#fff;background-repeat:no-repeat;box-shadow:inset 0 0 0 .5px rgba(0,0,0,.15)}
.bar{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:8px;background:#fff;border-radius:12px;padding:8px 14px;box-shadow:0 6px 24px rgba(0,0,0,.4);z-index:5;font-size:14px;max-width:calc(100% - 24px)}
.bar button{border:1px solid #ccc;background:#f4f3ef;border-radius:8px;min-height:36px;padding:0 12px;font:inherit;font-weight:600;cursor:pointer}.bar button:hover{border-color:#e11d48;color:#e11d48}
.bar input{width:200px;accent-color:#e11d48}.hint{position:fixed;top:60px;left:50%;transform:translateX(-50%);color:#ddd;font-size:12.5px;z-index:4}
</style></head><body>
<header><b>${esc(sp.name)}</b><span>${esc(data.info)}</span><span style="margin-left:auto">${esc(data.title)}</span></header>
<div class="hint">Drag to turn it around · double-click to reset</div>
<div class="stage" id="stage"><div class="fscene" id="scene"><div class="fmodel" id="model"></div></div></div>
<div class="bar"><button id="play">▶ Play</button><input type="range" id="t" min="0" max="100" value="0" aria-label="How far folded"><button id="flat">Flat</button><button id="done">Folded</button><button id="turn">Turn over</button></div>
<script>
const D = ${JSON.stringify(data).replace(/</g, '\\u003c')};
const V = { t: 0, rx: 22, ry: -28, anim: 0, hinges: [] };
function build() {
  const T = D.T, W = D.W, H = D.H, stage = document.getElementById('stage');
  const s = Math.min((stage.clientWidth - 60) / W, (stage.clientHeight - 140) / H) * 0.8;
  const M = document.getElementById('model'); M.innerHTML = ''; M.style.width = W * s + 'px'; M.style.height = H * s + 'px'; V.hinges = [];
  const face = (r, back) => { const f = document.createElement('div'); f.className = 'ff'; const img = back ? D.back : D.front;
    if (img) { f.style.backgroundImage = 'url("' + img + '")'; f.style.backgroundSize = W * s + 'px ' + H * s + 'px'; }
    let bx = r[0], by = r[1];
    if (back) { if (T.turn === 'w') { bx = W - r[2]; f.style.transform = 'rotateY(180deg)'; } else { by = H - r[3]; f.style.transform = 'rotateX(180deg)'; } }
    f.style.backgroundPosition = (-bx * s) + 'px ' + (-by * s) + 'px'; return f; };
  const make = (i, pr, side, dir, step) => { const r = T.P[i], el = document.createElement('div'); el.className = 'fp';
    el.style.width = (r[2] - r[0]) * s + 'px'; el.style.height = (r[3] - r[1]) * s + 'px';
    if (!pr) { el.style.left = r[0] * s + 'px'; el.style.top = r[1] * s + 'px'; }
    else if (side === 'r') { el.style.left = (pr[2] - pr[0]) * s + 'px'; el.style.top = (r[1] - pr[1]) * s + 'px'; el.style.transformOrigin = 'left center'; }
    else if (side === 'l') { el.style.left = -(r[2] - r[0]) * s + 'px'; el.style.top = (r[1] - pr[1]) * s + 'px'; el.style.transformOrigin = 'right center'; }
    else if (side === 'b') { el.style.top = (pr[3] - pr[1]) * s + 'px'; el.style.left = (r[0] - pr[0]) * s + 'px'; el.style.transformOrigin = 'center top'; }
    else { el.style.top = -(r[3] - r[1]) * s + 'px'; el.style.left = (r[0] - pr[0]) * s + 'px'; el.style.transformOrigin = 'center bottom'; }
    el.appendChild(face(r, false)); el.appendChild(face(r, true));
    if (pr) V.hinges.push({ el, side, dir, step });
    for (const k of (T.kids[i] || [])) el.appendChild(make(k[0], r, k[1], k[2], k[3]));
    return el; };
  M.appendChild(make(T.root, null)); apply();
}
function apply() { const S = D.T.steps || 1;
  for (const h of V.hinges) { const k = Math.max(0, Math.min(1, V.t * S - h.step)), a = 180 * k * h.dir, z = (h.step + 1) * 1.6 * k * h.dir;
    const rot = h.side === 'r' ? 'rotateY(' + a + 'deg)' : h.side === 'l' ? 'rotateY(' + (-a) + 'deg)' : h.side === 'b' ? 'rotateX(' + a + 'deg)' : 'rotateX(' + (-a) + 'deg)';
    h.el.style.transform = rot + ' translateZ(' + z + 'px)'; }
  document.getElementById('scene').style.transform = 'rotateX(' + V.rx + 'deg) rotateY(' + V.ry + 'deg)';
  document.getElementById('t').value = Math.round(V.t * 100); }
function curve(m, p) { return m === 'out' ? 1 - p : m === 'in' ? p : (p < 0.5 ? p * 2 : (1 - p) * 2); }
function play() { cancelAnimationFrame(V.anim); const m = D.mode || 'in', dur = (900 * (D.T.steps || 1) + 600) * (D.speed || 1) * (m === 'both' || m === 'loop' ? 1.8 : 1), t0 = performance.now();
  const tick = now => { const p = (now - t0) / dur; if (m === 'loop') { V.t = curve('both', p % 1); apply(); V.anim = requestAnimationFrame(tick); return; }
    V.t = curve(m, Math.min(1, p)); apply(); if (p < 1) V.anim = requestAnimationFrame(tick); };
  tick(t0); }
document.getElementById('play').onclick = play;
document.getElementById('t').oninput = e => { cancelAnimationFrame(V.anim); V.t = e.target.value / 100; apply(); };
document.getElementById('flat').onclick = () => { cancelAnimationFrame(V.anim); V.t = 0; apply(); };
document.getElementById('done').onclick = () => { cancelAnimationFrame(V.anim); V.t = 1; apply(); };
document.getElementById('turn').onclick = () => { V.ry += 180; apply(); };
{ const st = document.getElementById('stage'); let d = null;
  st.addEventListener('pointerdown', e => { d = { x: e.clientX, y: e.clientY, rx: V.rx, ry: V.ry }; st.classList.add('drag'); st.setPointerCapture(e.pointerId); });
  st.addEventListener('pointermove', e => { if (!d) return; V.ry = d.ry + (e.clientX - d.x) * 0.4; V.rx = Math.max(-85, Math.min(85, d.rx - (e.clientY - d.y) * 0.4)); apply(); });
  const up = () => { d = null; st.classList.remove('drag'); }; st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
  st.addEventListener('dblclick', () => { V.rx = 22; V.ry = -28; apply(); }); }
addEventListener('resize', build); build(); setTimeout(play, 500);
<\/script></body></html>`;
  saveFile(`${data.title}_${sp.name.replace(/[^\w]+/g, '-').replace(/^-|-$/g, '')}_folding-preview.html`, new TextEncoder().encode(html), 'text/html');
});
$('fT').addEventListener('input', e => { cancelAnimationFrame(FV.anim); FV.t = +e.target.value / 100; applyFold(); });
$('fFlat').addEventListener('click', () => { cancelAnimationFrame(FV.anim); FV.t = 0; applyFold(); });
$('fDone').addEventListener('click', () => { cancelAnimationFrame(FV.anim); FV.t = 1; applyFold(); });
$('fTurn').addEventListener('click', () => { FV.ry += 180; applyFold(); });
// how the folding plays: fold closed, unfold, fold then unfold, or repeat; and how fast (the saved playback file uses the same)
const FOLD_SPEED = { slow: 1.8, normal: 1, fast: 0.55 };
function foldCurve(mode, p) { return mode === 'out' ? 1 - p : mode === 'in' ? p : (p < 0.5 ? p * 2 : (1 - p) * 2); }
function playFoldView() {
  cancelAnimationFrame(FV.anim);
  const mode = $('fMode').value, k = FOLD_SPEED[$('fSpeed').value] || 1;
  const dur = (900 * (FV.steps || 1) + 600) * k * (mode === 'both' || mode === 'loop' ? 1.8 : 1), t0 = performance.now();
  const tick = now => {
    const p = (now - t0) / dur;
    if (mode === 'loop') { FV.t = foldCurve('both', p % 1); applyFold(); FV.anim = requestAnimationFrame(tick); return; }
    FV.t = foldCurve(mode, Math.min(1, p)); applyFold(); if (p < 1) FV.anim = requestAnimationFrame(tick);
  };
  tick(t0);
}
$('fPlay').addEventListener('click', playFoldView);
{ let d = null; const f3 = $('fold3d');
  // drag turns the folded piece; Shift + drag, or right-button drag, moves it across the view
  f3.addEventListener('contextmenu', e => e.preventDefault());
  f3.addEventListener('pointerdown', e => { e.stopPropagation(); d = { x: e.clientX, y: e.clientY, rx: FV.rx, ry: FV.ry, px: FV.px || 0, py: FV.py || 0, pan: e.shiftKey || e.button === 2 }; f3.classList.add('drag'); f3.setPointerCapture(e.pointerId); });
  f3.addEventListener('pointermove', e => { if (!d) return; if (d.pan) { FV.px = d.px + (e.clientX - d.x); FV.py = d.py + (e.clientY - d.y); } else { FV.ry = d.ry + (e.clientX - d.x) * 0.4; FV.rx = Math.max(-85, Math.min(85, d.rx - (e.clientY - d.y) * 0.4)); } applyFold(); });
  const up = () => { d = null; f3.classList.remove('drag'); }; f3.addEventListener('pointerup', up); f3.addEventListener('pointercancel', up);
  f3.addEventListener('dblclick', e => { e.stopPropagation(); FV.rx = 22; FV.ry = -28; FV.px = 0; FV.py = 0; applyFold(); }); }

/* ---------- page / sheet labels, picker and scroll mode ---------- */
let scrollMode = true, sObs = null, sGen = 0;   // Scroll is the default view (Single for Mailings)
function compactPages(labels) {
  const nums = [...new Set(labels.map(l => parseInt(String(l).replace(/^\D+/, ''), 10)).filter(v => !isNaN(v)))].sort((x, y) => x - y);
  if (!nums.length) return '';
  const parts = []; let s0 = nums[0], pv = nums[0];
  for (const v of nums.slice(1).concat([null])) { if (v === pv + 1) { pv = v; continue; } parts.push(s0 === pv ? `${s0}` : `${s0}–${pv}`); s0 = pv = v; }
  const w = /^Record/.test(labels[0]) ? 'Record' : 'Page';
  return (nums.length > 1 ? w + 's ' : w + ' ') + parts.join(', ');
}
function sheetInfo(i) {
  const n = st.pdf ? st.pdf.numPages : 0, per = st.res && st.res.sides === 2 ? 2 : 1;
  const sheet = Math.ceil(i / per), of = Math.ceil(n / per), side = per === 2 ? (i % 2 ? 'Front' : 'Back') : 'Single side';
  const info = st.res && st.res.pages && st.res.pages[i - 1];
  const pages = info ? compactPages(info.slots.map(s => s.label).filter(Boolean)) : '';
  return { sheet, of, side, pages, n };
}
function capText(i) { const s = sheetInfo(i); return `Sheet ${s.sheet} of ${s.of} · ${s.side}${s.pages ? ' — ' + s.pages : ''} · PDF page ${i} of ${s.n}`; }
function printedOn(idx) {   // reading page index -> where it is printed
  if (!st.res || !st.res.pages) return '';
  const per = st.res.sides === 2 ? 2 : 1, out = new Set();
  st.res.pages.forEach((info, pi) => info.slots.forEach(sl => {
    const n = sl.idx !== undefined && sl.idx !== null ? sl.idx : parseInt(String(sl.label).replace(/^\D+/, ''), 10) - 1;
    if (n === idx) out.add(`sheet ${Math.floor(pi / per) + 1} ${per === 2 ? (pi % 2 ? 'back' : 'front') : ''}`.trim());
  }));
  return [...out].slice(0, 2).join(', ');
}
function paintBadge() {
  const b = $('pgBadge');
  if (!st.pdf || !st.res || (scrollMode && !(viewMode === 'book' && rd.r))) { b.classList.add('hide'); return; }
  if (viewMode === 'book' && rd.r) {
    const sp = rd.spreads[rd.i] || [];
    const where = sp.filter(v => v !== null).map(v => `p${v + 1} on ${printedOn(v)}`).join(' · ');
    b.innerHTML = `<b>${esc(bookLabel())}</b>${where ? ' · ' + esc(where) : ''}`;
  } else { const s = sheetInfo(st.page); b.innerHTML = `<b>Sheet ${s.sheet}</b> of ${s.of} · ${s.side}${s.pages ? ' · ' + esc(s.pages) : ''} · PDF page ${st.page} of ${s.n}`; }
  b.classList.remove('hide');
}
let selSig = '';
function syncSel() {
  const sel = $('pgSel');
  if (!st.pdf) { sel.innerHTML = '<option>No sheet yet</option>'; sel.disabled = true; selSig = ''; return; }
  sel.disabled = false;
  const book = viewMode === 'book' && rd.r;
  const sig = (book ? 'b' : 's') + '|' + (book ? rd.spreads.length : st.pdf.numPages) + '|' + st.outName + '|' + (st.res ? st.res.pages && st.res.pages.length : 0);
  if (sig !== selSig) {
    selSig = sig;
    if (book) {
      const n = rd.r.n;
      sel.innerHTML = rd.spreads.map((sp, i) => `<option value="${i}">${i === 0 ? 'Front cover · page 1' : i === rd.spreads.length - 1 ? `Back cover · page ${n}` : `Pages ${sp[0] + 1}–${sp[1] + 1}`}</option>`).join('');
    } else {
      sel.innerHTML = Array.from({ length: st.pdf.numPages }, (_, k) => { const s = sheetInfo(k + 1);
        return `<option value="${k + 1}">Sheet ${s.sheet} · ${s.side}${s.pages ? ' — ' + esc(s.pages) : ''}</option>`; }).join('');
    }
  }
  sel.value = String(book ? rd.i : st.page);
}
$('pgSel').addEventListener('change', e => {
  const v = +e.target.value;
  if (viewMode === 'book' && rd.r) { rd.i = v; placeBook(); return; }
  st.page = v; if (scrollMode) scrollToPage(v); else drawPage();
});
function setScroll(on) {
  scrollMode = on; store.set('p3i.scroll', on);
  for (const b of $('scrollSeg').querySelectorAll('button')) b.setAttribute('aria-pressed', (b.dataset.v === 'scroll') === on);
  redraw();
}
$('scrollSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setScroll(b.dataset.v === 'scroll'); });
for (const b of $('scrollSeg').querySelectorAll('button')) b.setAttribute('aria-pressed', (b.dataset.v === 'scroll') === scrollMode);
async function drawScroll() {
  const list = $('slist'), view = $('view'), n = st.pdf.numPages, gen = ++sGen, pdf = st.pdf;
  $('cv').classList.add('hide'); $('book').classList.add('hide'); $('empty').classList.add('hide'); list.classList.remove('hide');
  const p1 = await pdf.getPage(1); if (gen !== sGen) return;
  const v1 = p1.getViewport({ scale: 1 });
  const css = cssScaleFor(zoom, v1.width, v1.height + 40); lastCss = css;
  list.innerHTML = Array.from({ length: n }, (_, k) => `<div class="sitem" data-p="${k + 1}"><div class="scap">${esc(capText(k + 1))}</div><canvas width="1" height="1" style="width:${v1.width * css}px;height:${v1.height * css}px"></canvas></div>`).join('');
  if (sObs) sObs.disconnect();
  sObs = new IntersectionObserver(ents => { for (const en of ents) if (en.isIntersecting) renderItem(en.target, gen, css, pdf); }, { root: view, rootMargin: '600px 0px' });
  list.querySelectorAll('.sitem').forEach(it => sObs.observe(it));
  $('zhint').classList.remove('hide'); $('zhint').textContent = 'Scroll through the sheets · Ctrl + scroll to zoom';
  scrollToPage(st.page, true); paintZoom(); syncSel(); paintBadge();
  $('prev').disabled = st.page <= 1; $('next').disabled = st.page >= n;
}
async function renderItem(it, gen, css, pdf) {
  if (it.dataset.done) return; it.dataset.done = '1';
  const pno = +it.dataset.p, p = await pdf.getPage(pno); if (gen !== sGen) return;
  const v1 = p.getViewport({ scale: 1 }), dpr = window.devicePixelRatio || 1;
  let px = Math.min(css * dpr, 14000 / Math.max(v1.width, v1.height), Math.sqrt(60e6 / (v1.width * v1.height)));
  const vp = p.getViewport({ scale: px }), c = it.querySelector('canvas');
  const off = document.createElement('canvas'); off.width = Math.ceil(vp.width); off.height = Math.ceil(vp.height);
  await p.render({ canvasContext: off.getContext('2d'), viewport: vp }).promise; if (gen !== sGen) return;
  c.width = off.width; c.height = off.height; const ctx = c.getContext('2d'); ctx.drawImage(off, 0, 0);
  drawMarkers(ctx, px, px / css, v1.height, pno);
}
function scrollToPage(p, instant) {
  const it = $('slist').querySelector(`.sitem[data-p="${p}"]`); if (!it) return;
  const view = $('view');
  view.scrollTo({ top: it.offsetTop - 12, left: Math.max(0, it.offsetLeft + it.offsetWidth / 2 - view.clientWidth / 2), behavior: instant ? 'auto' : 'smooth' });
  markCur(p);
}
function markCur(p) {
  $('slist').querySelectorAll('.sitem').forEach(it => it.classList.toggle('cur', +it.dataset.p === p));
  st.page = p; syncSel(); paintBadge();
  $('prev').disabled = p <= 1; $('next').disabled = !st.pdf || p >= st.pdf.numPages;
}
{ let tk = 0; $('view').addEventListener('scroll', () => { if (!scrollMode || viewMode === 'book' || tk) return; tk = requestAnimationFrame(() => { tk = 0;
  const view = $('view'), mid = view.scrollTop + view.clientHeight * 0.35; let best = null;
  for (const it of $('slist').querySelectorAll('.sitem')) { const d = Math.abs(it.offsetTop + it.offsetHeight / 2 - mid); if (!best || d < best[0]) best = [d, +it.dataset.p]; }
  if (best && best[1] !== st.page) markCur(best[1]); }); }); }

/* ---------- data merge ---------- */
const ART = Object.assign({ drag: 'art', guide: true, sel: 0, cells: {} }, store.get('p3i.mart') || {});
delete ART.s; delete ART.ax; delete ART.ay;   // older builds kept one placement for all labels; that is replaced by per-label ones
const cellArt = k => ART.cells[k] || { ax: 0, ay: 0, sw: 1, sh: 1 };
const setCellArt = (k, p) => { ART.cells[k] = { ...cellArt(k), ...p }; };
const cellFree = k => (MG.free.cells || {})[k] || null;
const setCellFree = (k, p) => { MG.free.cells = MG.free.cells || {}; MG.free.cells[k] = { ...(MG.free.cells[k] || { x: MG.free.x ?? null, y: MG.free.y ?? null }), ...p }; };
const MG = { free: store.get('p3i.mfree') || { on: false, text: '', size: 11, x: null, y: null }, csv: null, fields: store.get('p3i.mfields') || [], rec: 0, side: 0, sel: -1, editing: false, tmpl: null, tdoc: null, tbytes: null };
if (store.get('p3i.mmode')) $('mergeMode').value = store.get('p3i.mmode');
const FONTS = [['helv', 'Helvetica'], ['helvB', 'Helvetica Bold'], ['times', 'Times'], ['timesB', 'Times Bold'], ['cour', 'Courier'], ['courB', 'Courier Bold']];
const CSSFONT = { helv: "400 X Arial,Helvetica,sans-serif", helvB: "700 X Arial,Helvetica,sans-serif", times: "400 X 'Times New Roman',Times,serif", timesB: "700 X 'Times New Roman',Times,serif", cour: "400 X 'Courier New',Courier,monospace", courB: "700 X 'Courier New',Courier,monospace" };
function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/)[0] || '';
  const delim = [',', ';', '\t', '|'].map(d => [d, first.split(d).length]).sort((x, y) => y[1] - x[1])[0][0];
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  const data = rows.filter(r => r.some(v => v.trim() !== ''));
  if (!data.length) throw new Error('The data file is empty.');
  let cols = data[0].map((h, i) => h.trim() || `Column ${i + 1}`);
  const seen = {}; cols = cols.map(c => { seen[c] = (seen[c] || 0) + 1; return seen[c] > 1 ? `${c} ${seen[c]}` : c; });
  return { cols, rows: data.slice(1).map(r => Object.fromEntries(cols.map((c, i) => [c, (r[i] || '').trim()]))) };
}
/* ---------- spreadsheets as data: .xlsx and .ods read here (zip + XML), .xls through Excel in the Windows app ---------- */
async function unzip(bytes) {   // { name: Uint8Array } for every file in a zip
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); let e = bytes.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a zip file');
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const out = {};
  for (let i = 0; i < n; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const meth = dv.getUint16(p + 10, true), csz = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
    const ds = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), raw = bytes.subarray(ds, ds + csz);
    out[name] = { meth, raw };
  }
  const get = async name => { const f = out[name]; if (!f) return null; if (f.meth === 0) return f.raw;
    return new Uint8Array(await new Response(new Blob([f.raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); };
  return { names: Object.keys(out), get, text: async n => { const b = await get(n); return b ? new TextDecoder().decode(b) : null; } };
}
const xmlDoc = t => new DOMParser().parseFromString(t, 'application/xml');
const byTag = (el, tag) => [...el.getElementsByTagNameNS('*', tag)];
async function readSheets(bytes) {   // [{ name, rows: [[cell text]] }]
  const z = await unzip(bytes);
  if (z.names.includes('content.xml') && !z.names.some(n => n.startsWith('xl/'))) {   // OpenDocument spreadsheet
    const d = xmlDoc(await z.text('content.xml')), A = (el, k) => el.getAttributeNS('urn:oasis:names:tc:opendocument:xmlns:table:1.0', k) || el.getAttribute('table:' + k);
    const O = (el, k) => el.getAttributeNS('urn:oasis:names:tc:opendocument:xmlns:office:1.0', k) || el.getAttribute('office:' + k);
    return byTag(d, 'table').map(tb => { const rows = [];
      for (const tr of byTag(tb, 'table-row')) {
        const row = [];
        for (const c of [...tr.children].filter(c => /table-cell$/.test(c.localName))) {
          const t = O(c, 'value-type'), v = t === 'date' ? O(c, 'date-value') : t === 'boolean' ? O(c, 'boolean-value') : ['float', 'percentage', 'currency'].includes(t) ? O(c, 'value') : byTag(c, 'p').map(p => p.textContent).join('\n');
          const rep = Math.min(+A(c, 'number-columns-repeated') || 1, v ? 1000 : 1000); for (let k = 0; k < rep; k++) row.push(v || '');
        }
        while (row.length && !row[row.length - 1]) row.pop();
        const rr = Math.min(+A(tr, 'number-rows-repeated') || 1, row.length ? 10000 : 1); for (let k = 0; k < rr; k++) rows.push(row.slice());
        if (rows.length > 200000) break;
      }
      while (rows.length && !rows[rows.length - 1].length) rows.pop();
      return { name: A(tb, 'name') || 'Sheet', rows }; });
  }
  if (!z.names.includes('xl/workbook.xml')) throw new Error('this is not an Excel (.xlsx) or OpenDocument (.ods) spreadsheet');
  const wb = xmlDoc(await z.text('xl/workbook.xml')), rels = xmlDoc(await z.text('xl/_rels/workbook.xml.rels') || '<r/>');
  const relT = {}; byTag(rels, 'Relationship').forEach(r => relT[r.getAttribute('Id')] = r.getAttribute('Target'));
  const ss = await z.text('xl/sharedStrings.xml'), shared = ss ? byTag(xmlDoc(ss), 'si').map(si => byTag(si, 't').filter(t => !t.closest || !byTag(si, 'rPh').some(ph => ph.contains(t))).map(t => t.textContent).join('')) : [];
  // which styles are dates
  const st_ = await z.text('xl/styles.xml'), dateXf = [];
  if (st_) { const sd = xmlDoc(st_), custom = {}; byTag(sd, 'numFmt').forEach(f => custom[f.getAttribute('numFmtId')] = f.getAttribute('formatCode') || '');
    const xfs = byTag(sd, 'cellXfs')[0]; if (xfs) byTag(xfs, 'xf').forEach((x, i) => { const id = +x.getAttribute('numFmtId'); const code = custom[id] || '';
      dateXf[i] = (id >= 14 && id <= 22) || (id >= 45 && id <= 47) || (/[dmyh]/i.test(code.replace(/\[[^\]]*\]|"[^"]*"|\\./g, '')) && !/^[#0.,%\s]*$/.test(code)) ? (/h/i.test(code) || id === 22 ? 'dt' : 'd') : null; }); }
  const fmtDate = (v, k) => { const d = new Date(Math.round((v - 25569) * 86400000)), p = n => String(n).padStart(2, '0');
    const s = `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`; return k === 'dt' ? `${s} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}` : s; };
  const colN = ref => { let n = 0; for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  const out = [];
  for (const sh of byTag(wb, 'sheet')) {
    const rid = sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || sh.getAttribute('r:id');
    let path = relT[rid] || ''; path = path.startsWith('/') ? path.slice(1) : 'xl/' + path.replace(/^\.\//, '');
    const x = await z.text(path); if (!x) continue;
    const rows = [];
    for (const r of byTag(xmlDoc(x), 'row')) {
      const ri = (+r.getAttribute('r') || rows.length + 1) - 1, row = [];
      for (const c of byTag(r, 'c')) {
        const ref = c.getAttribute('r'), ci = ref ? colN(ref) : row.length, t = c.getAttribute('t'), vEl = byTag(c, 'v')[0], v = vEl ? vEl.textContent : '';
        let val = t === 's' ? (shared[+v] || '') : t === 'inlineStr' ? byTag(c, 't').map(e => e.textContent).join('') : t === 'b' ? (v === '1' ? 'TRUE' : 'FALSE') : v;
        if ((!t || t === 'n') && v !== '' && dateXf[+c.getAttribute('s') || 0]) val = fmtDate(+v, dateXf[+c.getAttribute('s') || 0]);
        while (row.length < ci) row.push(''); row[ci] = val;
      }
      while (rows.length < ri) rows.push([]); rows[ri] = row;
      if (rows.length > 200000) break;
    }
    out.push({ name: sh.getAttribute('name') || 'Sheet', rows });
  }
  return out;
}
const csvText = rows => rows.map(r => r.map(v => /[",\r\n]/.test(v) ? '"' + String(v).replace(/"/g, '""') + '"' : v).join(',')).join('\r\n');
function sheetToCSV(src, k) {   // the chosen sheet as CSV text: empty rows and columns at the start are skipped
  let rows = (src.sheets[k] || src.sheets[0]).rows.filter(r => r.some(v => String(v).trim() !== ''));
  const first = Math.min(...rows.map(r => r.findIndex(v => String(v).trim() !== '')).filter(i => i >= 0));
  if (isFinite(first) && first > 0) rows = rows.map(r => r.slice(first));
  return csvText(rows);
}
async function loadCSV(file, sheetIdx) {
  try {
    const buf = new Uint8Array(await file.arrayBuffer());
    let text, src = null;
    const isZip = buf[0] === 0x50 && buf[1] === 0x4b, isOle = buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0;
    if (isZip) { src = { file, sheets: (await readSheets(buf)).filter(s => s.rows.length) }; if (!src.sheets.length) throw new Error('the spreadsheet is empty');
      const filled = sh => sh.rows.filter(r => r.some(v => String(v).trim() !== '')).length >= 2;   // a header row and at least one record
      src.k = sheetIdx !== undefined ? Math.min(sheetIdx, src.sheets.length - 1) : Math.max(0, src.sheets.findIndex(filled));
      if (sheetIdx !== undefined && !filled(src.sheets[src.k])) { toast(`Sheet “${src.sheets[src.k].name}” has no records`); paintMerge(); return; }
      text = sheetToCSV(src, src.k); }
    else if (isOle || /\.xls$/i.test(file.name)) {   // old binary Excel: Excel on this PC makes the CSV (Windows app)
      const d = deskApi(); let p = ''; try { p = d && d.pathForFile(file) || ''; } catch (x) {}
      if (!d || !d.toCSV || !p) throw new Error('open old .xls files in the Windows app, or save the sheet as .xlsx or CSV');
      toast(`Converting ${file.name} with Excel…`); const r = await d.toCSV(p);
      if (!r || !r.ok) throw new Error(r && r.error ? r.error : 'could not convert it'); text = r.csv;
    } else { text = new TextDecoder('utf-8').decode(buf); if (text.includes('�')) text = new TextDecoder('windows-1252').decode(buf); }
    const d = parseCSV(text);
    if (src || isOle) toast(`${file.name}${src && src.sheets.length > 1 ? ` (${src.sheets[src.k].name})` : ''} converted to CSV`);
    if (!d.rows.length) throw new Error('The data file has a header row but no records.');
    MG.csv = { name: file.name, ...d, src, text }; MG.rec = 0; rememberFolder(file, true);
    paintMerge(); schedule();
    if ((st.files.length || st.layout === 'mail') && st.paper) setTimeout(() => setEditing(true), 400);
    toast(MG.fields.length ? 'Data loaded. Drag the fields into place, or click a column to add one.' : 'Data loaded. Click a column to place it on the artwork.');
  } catch (e) { toast(`Could not read ${file.name}: ${e.message}`); }
}
function newField(text) {
  // a text block, placed automatically: centred across the artwork, about a third of the way down
  const side = MG.tmpl && MG.tmpl[MG.side] ? MG.side : 0;
  const t = MG.tmpl && MG.tmpl[side] ? { w: MG.tmpl[side].TW / IN, h: MG.tmpl[side].TH / IN } : (artSize() && !artSize().px ? { w: artSize().w, h: artSize().h } : { w: 3.5, h: 2 });
  const size = MG.artFont ? MG.artFont.size : Math.max(8, Math.min(24, Math.round(t.h * 72 * 0.09)));
  const same = MG.fields.filter(f => f.side === side);
  const y = same.length ? Math.max(...same.map(f => f.y + (String(f.text).split('\n').length) * f.size * (f.lineH || 1.2) / 72 + 0.1)) : t.h * 0.3;
  if (st.layout === 'mail' && MG.tmpl && MG.tmpl[0]) { const env = mailSpec().type === 'env', w = t.w, h = t.h;
    const sz = MG.artFont && st.files.length ? MG.artFont.size : env ? 12 : Math.max(7, Math.min(12, Math.round(h * 72 * 0.13)));
    return { text, side: 0, x: env ? Math.round(w * 0.42 * 100) / 100 : 0.15, y: Math.round((env ? h * 0.45 : Math.max(0.08, h * 0.15)) * 100) / 100, size: sz, font: 'helv', color: '#000000',
      align: 'l', maxW: Math.round((env ? w * 0.55 : w - 0.3) * 100) / 100, lineH: 1.15, skipEmpty: true, center: !env }; }
  return { text, side, x: Math.round(t.w / 2 * 1000) / 1000, y: Math.round(Math.min(y, t.h - size / 72 - 0.1) * 1000) / 1000, size, font: 'helv', color: '#000000',
    align: 'c', maxW: Math.round((t.w - 0.3) * 100) / 100, lineH: 1.2, skipEmpty: true, font: MG.artFont ? MG.artFont.font : 'helv' };
}
function addColumnField(col) {
  const tok = `{{${col}}}`;
  let i = MG.sel >= 0 && MG.fields[MG.sel] ? MG.sel : MG.fields.findIndex(f => f.side === MG.side);
  if (i < 0) { MG.fields.push(newField(tok)); i = MG.fields.length - 1; MG.caret = { i, pos: tok.length }; }
  else {   // add to the text block, at the cursor if it is in the box, otherwise on the same line after what is there
    const f = MG.fields[i], c = MG.caret && MG.caret.i === i ? Math.min(MG.caret.pos, f.text.length) : f.text.length;
    const before = f.text.slice(0, c), after = f.text.slice(c);
    // mailings: each column on its own line, except city / province / postal code, which share the last line of an address
    const cityish = s => /city|town|prov|state|region|postal|post.?code|zip|^st$|^pc$/i.test(s);
    const prevTok = (before.match(/\{\{([^}]+)\}\}\s*$/) || [])[1];
    const nl = st.layout === 'mail' && before && !(cityish(col) && prevTok && cityish(prevTok));
    const pre = !before ? '' : nl ? (/\n$/.test(before) ? '' : '\n') : (/[\s]$/.test(before) ? '' : ' ');
    f.text = before + pre + tok + after; MG.caret = { i, pos: (before + pre + tok).length };
  }
  MG.sel = i; saveFields(); paintMerge(); schedule();
  const ta = document.querySelector(`.mblk[data-i="${i}"] textarea`);
  if (ta) { const keep = { ...MG.caret }; ta.focus(); ta.setSelectionRange(keep.pos, keep.pos); MG.caret = keep; }
  if ((st.files.length || st.layout === 'mail') && st.paper && !MG.editing) setEditing(true);
}
// Data merge takes part only when it is switched on under Layout (Mailings always merges)
const dataOn = () => MODE === 'merge' || MODE === 'mail' || st.layout === 'mail' || (MODE === 'all' && !!val('mergeUse'));
const mergeOn = () => dataOn() && MG.csv && $('mergeMode').value !== 'off';
function paintEditBtn() { $('editT2').classList.toggle('hide', !(mergeOn() && !MG.editing)); }
$('editT2').addEventListener('click', () => setEditing(true));
const fillT = (t, row) => String(t).replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, k) => row && row[k] !== undefined ? row[k] : '');
function recIdx() { return parseRange(val('recRange'), MG.csv ? MG.csv.rows.length : 0); }
function saveFields() { store.set('p3i.mfields', MG.fields); }
function paintMerge(light) {
  if (MODE === 'mail') queueMicrotask(() => nameTab(artName()));
  const on = !!MG.csv;
  if (light && on && $('fieldList').children.length === MG.fields.length) {   // after a rebuild: only the counters, never the text boxes (keeps typing focus)
    $('mergeSum').textContent = $('mergeMode').value === 'off' ? 'Data loaded, not used' : `${recIdx().length} records · ${MG.fields.length} text block${MG.fields.length === 1 ? '' : 's'}`;
    const ids = recIdx(); $('recLab').textContent = ids.length ? `${MG.rec + 1} of ${ids.length}` : 'none'; paintEditBtn();
    if (MG.editing) drawEditor(); return;
  }
  $('mergeBody').classList.toggle('hide', !on); $('csvDrop').classList.toggle('hide', on);
  $('mergeSum').textContent = on ? ($('mergeMode').value === 'off' ? 'Data loaded, not used' : `${recIdx().length} records · ${MG.fields.length} text block${MG.fields.length === 1 ? '' : 's'}`) : 'Off';
  paintEditBtn();
  if (!on) { if (MG.editing) setEditing(false); return; }
  $('csvName').textContent = MG.csv.name;
  const src = MG.csv.src, conv = !!src || /\.xls$/i.test(MG.csv.name);
  $('sheetRow').classList.toggle('hide', !conv); $('sheetF').classList.toggle('hide', !(src && src.sheets.length > 1));
  if (src && src.sheets.length > 1) { $('sheetSel').innerHTML = src.sheets.map((sh, i) => `<option value="${i}">${esc(sh.name)} (${Math.max(0, sh.rows.filter(r => r.some(v => String(v).trim())).length - 1)} rows)</option>`).join(''); $('sheetSel').value = src.k; }
  $('csvInfo').textContent = `${MG.csv.rows.length} records · ${MG.csv.cols.length} columns`;
  $('csvCols').innerHTML = MG.csv.cols.map(c => `<button type="button" data-c="${esc(c)}">+ ${esc(c)}</button>`).join('');
  const ids = recIdx(); MG.rec = Math.min(MG.rec, Math.max(0, ids.length - 1));
  $('recLab').textContent = ids.length ? `${MG.rec + 1} of ${ids.length}` : 'none';
  const dbl = st.sides === 'double';
  $('fieldList').innerHTML = MG.fields.map((f, i) => `<div class="mblk${i === MG.sel ? ' sel' : ''}" data-i="${i}">
    <div class="bh"><span>Text block${MG.fields.length > 1 ? ' ' + (i + 1) : ''}${f.side === 1 ? ' · back' : ''}</span><button class="x" data-del="${i}" aria-label="Delete text block" data-help="mDel">×</button></div>
    <textarea data-k="text" data-help="mText" rows="4" placeholder="Click a column name above to add it here, or type. Enter starts a new line.">${esc(f.text)}</textarea>
    <div class="mrow">
      <label class="w2" data-help="mFont">Font<select data-k="font" data-cur="${esc(f.font)}">${fontOptions(f.font)}</select></label>
      <label data-help="mSize">Size<input type="number" data-k="size" min="4" max="200" step="0.5" value="${f.size}"></label>
      <label data-help="mColor">Colour<input type="color" data-k="color" value="${f.color}"></label>
      <label data-help="mAlign">Align<select data-k="align"><option value="l"${f.align === 'l' ? ' selected' : ''}>Left</option><option value="c"${f.align === 'c' ? ' selected' : ''}>Centre</option><option value="r"${f.align === 'r' ? ' selected' : ''}>Right</option></select></label>
      <label data-help="mSide">Side<select data-k="side"><option value="0"${f.side === 0 ? ' selected' : ''}>Front</option>${dbl ? `<option value="1"${f.side === 1 ? ' selected' : ''}>Back</option>` : ''}</select></label>
      <label data-help="mLine">Spacing<input type="number" data-k="lineH" min="0.8" max="4" step="0.05" value="${f.lineH || 1.2}"></label>
      ${st.layout === 'mail' && mailSpec().type === 'labels' ? `<label class="w2 mcen" data-help="mCenter"><input type="checkbox" data-k="center"${f.center ? ' checked' : ''}> Centre on the label</label>` : ''}
      <label data-help="mX">X<input type="number" data-k="x" step="0.01" value="${+f.x.toFixed(3)}"></label>
      <label data-help="mY">Y<input type="number" data-k="y" step="0.01" value="${+f.y.toFixed(3)}"></label>
      <label data-help="mMaxW">Max W<input type="number" data-k="maxW" min="0" step="0.05" value="${f.maxW}"></label>
      <label data-help="mSkip">Empty<select data-k="skipEmpty"><option value="1"${f.skipEmpty !== false ? ' selected' : ''}>Skip</option><option value="0"${f.skipEmpty === false ? ' selected' : ''}>Keep</option></select></label>
    </div></div>`).join('');
  $('fieldList').querySelectorAll('select[data-k=font]').forEach(s => { s.value = s.dataset.cur; if (s.value !== s.dataset.cur) s.value = 'helv'; });
  $('mcols').innerHTML = MG.csv.cols.length ? '<b>Add:</b>' + MG.csv.cols.map(c => `<button type="button" data-c="${esc(c)}">+ ${esc(c)}</button>`).join('') : '';
  if (MG.editing) drawEditor();
}
$('csvDrop').addEventListener('click', () => $('csvIn').click());
$('sheetSel').addEventListener('change', () => { const s = MG.csv && MG.csv.src; if (s) loadCSV(s.file, +$('sheetSel').value); });
$('saveCsv').addEventListener('click', () => { if (!MG.csv || !MG.csv.text) return;
  const sh = MG.csv.src && MG.csv.src.sheets.length > 1 ? '_' + MG.csv.src.sheets[MG.csv.src.k].name.replace(/[^\w-]+/g, '-') : '';
  saveFile(MG.csv.name.replace(/\.[^.]+$/, '') + sh + '.csv', new TextEncoder().encode('\ufeff' + MG.csv.text), 'text/csv'); });
// Free text: the same text printed on every label or envelope (its own block, no data needed)
function saveFree() { store.set('p3i.mfree', MG.free); }
function paintFree() {
  $('freeOn').checked = !!MG.free.on; $('freeBody').classList.toggle('hide', !MG.free.on);
  $('freeText').value = MG.free.text || ''; $('freeSize').value = MG.free.size || 11;
  const F = freeAt(ART.sel); $('freeX').value = F.x == null ? '' : F.x; $('freeY').value = F.y == null ? '' : F.y;
  $('freeSum').textContent = MG.free.on && MG.free.text.trim() ? 'On' : 'Off';
}
async function addFree(job, piece, sp, k = 0) {   // prints the free text on top of one label or envelope
  const t = (MG.free.text || '').trim(); if (!MG.free.on || !t || !piece || !sp) return piece;
  const o = freeAt(k);
  const auto = o.x == null || o.x === '';
  const cx = auto ? sp.W / IN / 2 : +o.x, cy = o.y == null || o.y === '' ? sp.H / IN / 2 : +o.y;
  return job.mergedPiece(piece, [{ text: t, x: cx * IN, y: cy * IN, size: +MG.free.size || 11, font: 'helv', color: [0, 0, 0], align: 'l', lineH: 1.15, skipEmpty: true, center: auto }]);
}
$('freeOn').addEventListener('change', () => { MG.free.on = $('freeOn').checked; saveFree(); paintFree(); schedule(); });
$('freeText').addEventListener('input', () => { MG.free.text = $('freeText').value; saveFree(); paintFree(); schedule(); });
for (const k of ['freeSize', 'freeX', 'freeY']) $(k).addEventListener('input', () => {
  const v = $(k).value.trim();
  if (k === 'freeSize') MG.free.size = +v || 11;
  else setCellFree(ART.sel, k === 'freeX' ? { x: v === '' ? null : Math.max(0, +v) } : { y: v === '' ? null : Math.max(0, +v) });
  saveFree(); schedule(); });
$('mergeUse').addEventListener('change', () => { if (!val('mergeUse') && MG.editing) setEditing(false); segs(); paintMerge(); schedule(); });
$('csvDrop').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('csvIn').click(); } });
$('csvIn').addEventListener('change', e => { if (e.target.files[0]) loadCSV(e.target.files[0]); e.target.value = ''; });
$('csvX').addEventListener('click', () => { MG.csv = null; paintMerge(); schedule(); });
$('mergeMode').addEventListener('change', () => { store.set('p3i.mmode', $('mergeMode').value); paintMerge(); });
$('recRange').addEventListener('input', () => paintMerge());
$('recPrev').addEventListener('click', () => { if (MG.rec > 0) { MG.rec--; paintMerge(); } });
$('recNext').addEventListener('click', () => { if (MG.rec < recIdx().length - 1) { MG.rec++; paintMerge(); } });
$('csvCols').addEventListener('click', e => { const b = e.target.closest('button'); if (b) addColumnField(b.dataset.c); });
$('mcols').addEventListener('click', e => { const b = e.target.closest('button'); if (b) addColumnField(b.dataset.c); });
$('addField').addEventListener('click', () => { MG.fields.push(newField('')); MG.sel = MG.fields.length - 1; saveFields(); paintMerge(); schedule(); const ta = document.querySelector(`.mblk[data-i="${MG.sel}"] textarea`); if (ta) ta.focus(); if ((st.files.length || st.layout === 'mail') && st.paper && !MG.editing) setEditing(true); });
$('fieldList').addEventListener('click', e => { const d = e.target.closest('[data-del]');
  if (d) { MG.fields.splice(+d.dataset.del, 1); MG.sel = -1; saveFields(); paintMerge(); schedule(); return; }
  const r = e.target.closest('.mblk'); if (r && MG.sel !== +r.dataset.i) { MG.sel = +r.dataset.i; document.querySelectorAll('.mblk').forEach(x => x.classList.toggle('sel', +x.dataset.i === MG.sel)); if (MG.editing) drawEditor(); } });
$('fieldList').addEventListener('input', e => { const k = e.target.dataset.k, r = e.target.closest('.mblk'); if (!k || !r) return;
  const f = MG.fields[+r.dataset.i]; let v = e.target.value;
  if (['size', 'x', 'y', 'maxW', 'lineH'].includes(k)) v = parseFloat(v) || 0; if (k === 'side') v = +v; if (k === 'skipEmpty') v = v === '1';
  if (k === 'center') v = e.target.checked; if (k === 'x' || k === 'y') { f.center = false; const cb = r.querySelector('[data-k=center]'); if (cb) cb.checked = false; }
  f[k] = v; MG.sel = +r.dataset.i; if (k === 'text') MG.caret = { i: MG.sel, pos: e.target.selectionStart };
  saveFields(); $('mergeSum').textContent = `${recIdx().length} records · ${MG.fields.length} text block${MG.fields.length === 1 ? '' : 's'}`;
  if (MG.editing) drawEditor(); schedule(); });
for (const ev of ['keyup', 'click', 'focusin']) $('fieldList').addEventListener(ev, e => { if (e.target.tagName === 'TEXTAREA') { const r = e.target.closest('.mblk'); MG.caret = { i: +r.dataset.i, pos: e.target.selectionStart }; MG.sel = +r.dataset.i; } });
$('fieldList').addEventListener('change', e => { if (e.target.dataset.k === 'side') paintMerge(); });
async function mergeSide(job, base, side, row) {
  const fs = MG.fields.filter(f => f.side === side); if (!base) return null;
  if (!fs.length) return { ...base };
  return job.mergedPiece(base, fs.map(f => ({ text: fillT(f.text, row), x: f.x * IN, y: f.y * IN, size: f.size, font: f.font,
    color: unhex(f.color).map(v => v / 255), align: f.align, maxW: (f.maxW || 0) * IN, lineH: f.lineH || 1.2, skipEmpty: f.skipEmpty !== false, center: !!f.center && st.layout === 'mail' })));
}

/* ---------- fonts installed on this computer ---------- */
const SYS = { list: null, byPs: {}, bytes: {}, opts: '', faces: new Set() };
async function loadSysFonts(silent) {
  if (!window.queryLocalFonts) { if (!silent) toast('Computer fonts are available in the Windows app (this browser cannot list them).'); return false; }
  try {
    const fs = await window.queryLocalFonts();
    if (!fs.length) throw new Error('none');
    SYS.list = fs.slice().sort((x, y) => (x.family + x.style).localeCompare(y.family + y.style));
    SYS.byPs = {}; SYS.list.forEach(f => SYS.byPs[f.postscriptName] = f);
    const fam = new Map(); SYS.list.forEach(f => { if (!fam.has(f.family)) fam.set(f.family, []); fam.get(f.family).push(f); });
    SYS.opts = '<optgroup label="Fonts on this computer">' + SYS.list.map(f => `<option value="sys:${esc(f.postscriptName)}">${esc(f.family)}${f.style && f.style !== 'Regular' ? ' · ' + esc(f.style) : ''}</option>`).join('') + '</optgroup>';
    $('fontsInfo').textContent = `${fam.size} font families available`; $('fontsB').textContent = 'Reload computer fonts';
    store.set('p3i.sysfonts', true); mapArtFont(); paintMerge(); return true;
  } catch (e) { if (!silent) toast('Font access was not allowed, so only the standard fonts can be used.'); return false; }
}
$('fontsB').addEventListener('click', () => loadSysFonts(false));
async function sysFontBytes(ps) {
  if (SYS.bytes[ps]) return SYS.bytes[ps];
  const f = SYS.byPs[ps]; if (!f) throw new Error('font not available');
  return (SYS.bytes[ps] = new Uint8Array(await (await f.blob()).arrayBuffer()));
}
function cssFontFor(f, px) {
  if (f.font && f.font.startsWith('sys:')) {
    const ps = f.font.slice(4), fd = SYS.byPs[ps];
    if (!SYS.faces.has(ps)) { SYS.faces.add(ps); const st_ = document.createElement('style');
      st_.textContent = `@font-face{font-family:"p3i-${ps.replace(/["'<>&]/g, '')}";src:local("${(fd ? fd.fullName : ps).replace(/"/g, '')}"),local("${ps.replace(/"/g, '')}")}`; document.head.appendChild(st_); }
    return `400 ${px}px 'p3i-${ps.replace(/["'<>&]/g, '')}',Arial,sans-serif`;
  }
  return CSSFONT[f.font || 'helv'].replace('X', px + 'px');
}
function fontOptions(cur) {
  let h = '<optgroup label="Standard">' + FONTS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('') + '</optgroup>';
  if (SYS.opts) h += SYS.opts;
  else if (cur && cur.startsWith('sys:')) h += `<optgroup label="Computer font"><option value="${esc(cur)}">${esc(cur.slice(4))}</option></optgroup>`;
  return h;
}

/* the font and size used most in the artwork (weighted by number of characters) */
async function detectArtFont() {
  if (!MG.tbytes) return;
  const key = MG.tbytes.length + '|' + (st.files[0] && st.files[0].name);
  if (MG.artKey === key) { mapArtFont(); return; }
  MG.artKey = key;
  try {
    const doc = await pdfjsLib.getDocument({ data: MG.tbytes.slice(0), isEvalSupported: false }).promise;
    const fonts = new Map(), sizes = new Map();
    for (let i = 1; i <= Math.min(2, doc.numPages); i++) {
      const p = await doc.getPage(i); await p.getOperatorList(); const tc = await p.getTextContent();
      for (const it of tc.items) {
        const n = (it.str || '').replace(/\s/g, '').length; if (!n) continue;
        const sz = Math.round(Math.hypot(it.transform[0], it.transform[1]) * 2) / 2;
        let nm = ''; try { const fo = p.commonObjs.get(it.fontName); nm = (fo && (fo.name || fo.loadedName)) || ''; } catch (e) {}
        nm = String(nm).replace(/^[A-Z]{6}\+/, '');
        if (nm) fonts.set(nm, (fonts.get(nm) || 0) + n); sizes.set(sz, (sizes.get(sz) || 0) + n);
      }
    }
    doc.destroy();
    const top = m => [...m.entries()].sort((x, y) => y[1] - x[1])[0];
    const tf = top(fonts), ts = top(sizes);
    MG.artRaw = tf || ts ? { name: tf ? tf[0] : '', size: ts ? ts[0] : 0 } : null;
  } catch (e) { MG.artRaw = null; }
  mapArtFont();
}
function mapArtFont() {
  const r = MG.artRaw; if (!r) { MG.artFont = null; $('artFontHint').textContent = ''; return; }
  const nm = r.name, norm = v => String(v).toLowerCase().replace(/[^a-z0-9]/g, '');
  let font = null, label = nm;
  if (SYS.list && nm) {   // the same font installed on this computer
    const n = norm(nm); const hit = SYS.list.find(f => norm(f.postscriptName) === n) || SYS.list.find(f => norm(f.fullName) === n);
    if (hit) { font = 'sys:' + hit.postscriptName; label = `${hit.family}${hit.style && hit.style !== 'Regular' ? ' ' + hit.style : ''}`; }
  }
  if (!font) {   // closest standard font
    const b = /bold|black|heavy|semibold|demi/i.test(nm);
    font = /times|serif|roman|garamond|georgia|minion|palatino/i.test(nm) && !/sans/i.test(nm) ? (b ? 'timesB' : 'times') : /courier|mono/i.test(nm) ? (b ? 'courB' : 'cour') : (b ? 'helvB' : 'helv');
    const exact = ['helvetica', 'helveticabold', 'timesroman', 'timesbold', 'courier', 'courierbold', 'arialmt', 'arialboldmt', 'arial', 'arialbold'].includes(norm(nm).replace('psmt', '').replace('mt', ''));
    label = `${FONTS.find(f => f[0] === font)[1]}${nm && !exact ? ` (closest to ${nm})` : ''}`;
  }
  const size = r.size >= 4 && r.size <= 200 ? r.size : 12;
  MG.artFont = { font, size, label };
  $('artFontHint').textContent = `New text uses the artwork's main font: ${label}, ${size} pt. You can change it.`;
}

/* field editor: the preset page with draggable text boxes */
function setEditing(on) {
  MG.editing = on; $('editT').setAttribute('aria-pressed', on); $('editT').textContent = on ? 'Done placing fields' : '✎ Edit field placement';
  paintEditBtn();
  $('mbar').classList.toggle('hide', !on); if (!on) { $('medit').classList.add('hide'); } redraw();
}
$('editT').addEventListener('click', () => setEditing(!MG.editing));
$('mDone').addEventListener('click', () => setEditing(false));
$('mSide').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; MG.side = +b.dataset.s;
  for (const x of $('mSide').querySelectorAll('button')) x.setAttribute('aria-pressed', +x.dataset.s === MG.side); drawEditor(); });
let edGen = 0;
async function drawEditor() {
  const gen = ++edGen;
  $('cv').classList.add('hide'); $('book').classList.add('hide'); $('slist').classList.add('hide'); $('empty').classList.add('hide'); $('pgBadge').classList.add('hide');
  const box = $('medit'); box.classList.remove('hide'); $('mbar').classList.remove('hide');
  $('mSide').classList.toggle('hide', !(MG.tmpl && MG.tmpl.length > 1));
  if (!MG.tbytes) { $('mbarLab').textContent = 'Load artwork and a paper size first'; return; }
  if (!MG.tdoc || MG.tdoc._b !== MG.tbytes) { MG.tdoc = await pdfjsLib.getDocument({ data: MG.tbytes.slice(0), isEvalSupported: false }).promise; MG.tdoc._b = MG.tbytes; }
  if (gen !== edGen) return;
  const side = Math.min(MG.side, MG.tmpl.length - 1), g = MG.tmpl[side];
  const p = await MG.tdoc.getPage(side + 1), v1 = p.getViewport({ scale: 1 });
  const view = $('view'), css = Math.max(0.2, Math.min((view.clientWidth - 60) / v1.width, (view.clientHeight - 110) / v1.height, 6)), dpr = window.devicePixelRatio || 1;
  const vp = p.getViewport({ scale: css * dpr }), c = $('mcv');
  const off = document.createElement('canvas'); off.width = Math.ceil(vp.width); off.height = Math.ceil(vp.height);
  await p.render({ canvasContext: off.getContext('2d'), viewport: vp }).promise; if (gen !== edGen) return;
  c.width = off.width; c.height = off.height; c.getContext('2d').drawImage(off, 0, 0);
  c.style.width = v1.width * css + 'px'; c.style.height = v1.height * css + 'px';
  const L = $('mlayer'); const ids = recIdx(); const row = MG.csv && ids.length ? MG.csv.rows[ids[MG.rec]] : null;
  const B = g.B;
  let html = `<div class="mtrim" style="left:${B * css}px;top:${B * css}px;width:${g.TW * css}px;height:${g.TH * css}px"></div>
    <div class="msafe" style="left:${(B + 9) * css}px;top:${(B + 9) * css}px;width:${(g.TW - 18) * css}px;height:${(g.TH - 18) * css}px"></div>`;
  MG.fields.forEach((f, i) => { if (f.side !== side) return;
    let lines = (row ? fillT(f.text, row) : f.text).split('\n'); if (f.skipEmpty !== false) lines = lines.filter(l => l.trim() !== '');
    const t = lines.join('\n') || f.text || 'Text';
    html += `<div class="mbox${i === MG.sel ? ' sel' : ''}" data-i="${i}" tabindex="0" style="left:${(B + f.x * IN) * css}px;top:${(B + f.y * IN) * css}px;font:${cssFontFor(f, f.size * css)};color:${f.color};line-height:${f.lineH || 1.2};text-align:${({ l: 'left', c: 'center', r: 'right' })[f.align]};transform:translateX(${f.align === 'c' ? '-50%' : f.align === 'r' ? '-100%' : '0'})">${esc(t)}<i></i></div>`; });
  L.innerHTML = html;
  L.querySelectorAll('.mbox').forEach(el => { const f = MG.fields[+el.dataset.i];
    if (f.maxW > 0 && el.offsetWidth > f.maxW * IN * css) el.style.fontSize = (f.size * css * f.maxW * IN * css / el.offsetWidth) + 'px';
    if (f.center && st.layout === 'mail') {   // centred on the label: show it in the middle, and keep X / Y in step with it
      const w = el.offsetWidth, h = el.offsetHeight, lx = (g.TW * css - w) / 2, ty = (g.TH * css - h) / 2;
      el.style.transform = 'none'; el.style.left = (B * css + lx) + 'px'; el.style.top = (B * css + ty) + 'px';
      f.x = Math.round((f.align === 'c' ? g.TW / 2 / IN : f.align === 'r' ? (lx + w) / css / IN : lx / css / IN) * 1000) / 1000; f.y = Math.round(ty / css / IN * 1000) / 1000; } });
  MG.css = css; MG.B = B;
  $('mbarLab').textContent = !MG.fields.some(f => f.side === side) ? 'Click a column below to place it on the artwork' : row ? `Record ${MG.rec + 1} of ${ids.length} · drag to place, arrows to nudge` : 'Drag to place, arrows to nudge';
  $('zhint').classList.add('hide');
}
{ // drag boxes
  let d = null;
  $('mlayer').addEventListener('pointerdown', e => { const el = e.target.closest('.mbox'); if (!el) return; e.stopPropagation(); e.preventDefault();
    const i = +el.dataset.i; MG.sel = i; document.querySelectorAll('.mbox').forEach(x => x.classList.toggle('sel', x === el));
    document.querySelectorAll('.mblk').forEach(x => x.classList.toggle('sel', +x.dataset.i === i));
    d = { el, i, x: e.clientX, y: e.clientY, fx: MG.fields[i].x, fy: MG.fields[i].y }; el.setPointerCapture(e.pointerId); el.focus(); });
  $('mlayer').addEventListener('pointermove', e => { if (!d) return; const f = MG.fields[d.i], k = MG.css * IN;
    f.x = Math.round((d.fx + (e.clientX - d.x) / k) * 1000) / 1000; f.y = Math.round((d.fy + (e.clientY - d.y) / k) * 1000) / 1000; f.center = false;
    d.el.style.left = (MG.B + f.x * IN) * MG.css + 'px'; d.el.style.top = (MG.B + f.y * IN) * MG.css + 'px'; });
  const up = () => { if (!d) return; d = null; saveFields(); paintMerge(); schedule(); };
  $('mlayer').addEventListener('pointerup', up); $('mlayer').addEventListener('pointercancel', up);
  $('mlayer').addEventListener('keydown', e => { const el = e.target.closest('.mbox'); if (!el) return; const f = MG.fields[+el.dataset.i], s = e.shiftKey ? 0.1 : 0.01;
    const mv = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key]; if (!mv) return;
    e.preventDefault(); e.stopPropagation(); f.center = false; f.x = Math.round((f.x + mv[0]) * 1000) / 1000; f.y = Math.round((f.y + mv[1]) * 1000) / 1000; saveFields(); paintMerge(); schedule();
    setTimeout(() => { const n = document.querySelector(`.mbox[data-i="${el.dataset.i}"]`); if (n) n.focus(); }, 60); });
}

/* ---------- spine, cover and sharing the booklet ---------- */
function paintSpine() {
  const el = $('spineOut'), sp = st.spine;
  $('saveCover').classList.toggle('hide', !st.cover); $('saveCover').disabled = !st.cover;
  if (!sp) { el.textContent = ''; return; }
  const thin = sp.S < 0.125 * IN;
  el.classList.toggle('warn', thin || !!st.coverErr);
  el.innerHTML = `Spine width: ${E.uq(sp.S / IN)} (${(sp.S / IN * 25.4).toFixed(1)} mm)<small>${sp.n} inside pages = ${sp.n / 2} sheets × ${E.uq(sp.cal)} paper${thin ? ' · under 1/8": too thin to glue well; consider saddle stitch or coil' : ''}${st.coverErr ? ' · Cover: ' + esc(st.coverErr) : ''}</small>`;
  if (typeof paintViewSeg === 'function') paintViewSeg();
}
$('spineCol').addEventListener('input', () => { st.spineColUser = true; schedule(); });
$('spineFileB').addEventListener('click', () => $('spineFile').click());
$('spineFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const bytes = new Uint8Array(await f.arrayBuffer());
  try {
    if (/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)) st.spineFile = { name: f.name, kind: 'pdf', bytes, doc: await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true }) };
    else st.spineFile = { name: f.name, kind: 'img', bytes, png: /png/i.test(f.type) || /\.png$/i.test(f.name), bmp: await createImageBitmap(new Blob([bytes])) };
    $('spineFileName').textContent = f.name; schedule();
  } catch (err) { toast(`Could not read ${f.name}`); }
});
$('saveCover').addEventListener('click', async () => { if (!st.cover) return; const bytes = st.lite ? (await fullOutput()).cover : st.cover.bytes; if (bytes) saveFile(st.cover.name, bytes); });
// cover view
let covDoc = null, covKey = null;
async function drawCover() {
  ['book', 'slist', 'empty', 'medit', 'fold3d', 'fbar', 'mbar'].forEach(id => $(id).classList.add('hide'));
  if (!st.cover) return;
  if (covKey !== st.cover.bytes) { try { if (covDoc) covDoc.destroy(); } catch (e) {} covDoc = await pdfjsLib.getDocument({ data: st.cover.bytes.slice(0), isEvalSupported: false }).promise; covKey = st.cover.bytes; }
  const p = await covDoc.getPage(1), v1 = p.getViewport({ scale: 1 }), css = cssScaleFor(zoom, v1.width, v1.height); lastCss = css;
  const dpr = window.devicePixelRatio || 1, vp = p.getViewport({ scale: Math.min(css * dpr, 12000 / Math.max(v1.width, v1.height)) });
  const cv = $('cv'), off = document.createElement('canvas'); off.width = Math.ceil(vp.width); off.height = Math.ceil(vp.height);
  await p.render({ canvasContext: off.getContext('2d'), viewport: vp }).promise;
  cv.width = off.width; cv.height = off.height; cv.getContext('2d').drawImage(off, 0, 0);
  cv.style.width = v1.width * css + 'px'; cv.style.height = v1.height * css + 'px'; cv.classList.remove('hide');
  const S = st.spine ? st.spine.S : 0;
  $('pgBadge').innerHTML = `<b>Cover</b> · back | spine ${E.uq(S / IN)} | front · ${esc(st.cover.name)}`; $('pgBadge').classList.remove('hide');
  $('pgLab').textContent = 'Cover'; paintZoom();
}
// share the booklet with a client
function paintShare() { $('shareW').classList.toggle('hide', !(viewMode === 'book' && rd.r && rd.pages.length)); }
$('shareB').addEventListener('click', e => { e.stopPropagation(); $('shareM').classList.toggle('hide'); });
document.addEventListener('click', e => { if (!e.target.closest('#shareW')) $('shareM').classList.add('hide'); });
async function readerImages() {
  const out = [];
  for (const p of rd.pages) {
    if (!p || p.blank) { out.push(null); continue; }
    const buf = new Uint8Array(await (await fetch(p.url)).arrayBuffer()); out.push(buf);
  }
  return out;
}
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
function spreadLabel(i, n) { const sp = rd.spreads[i]; return i === 0 ? 'Front cover' : i === rd.spreads.length - 1 ? 'Back cover' : `Pages ${sp[0] + 1}–${sp[1] + 1}`; }
$('sharePdf').addEventListener('click', async () => {
  $('shareM').classList.add('hide'); toast('Making the spreads PDF…');
  const imgs = await readerImages(), r = rd.r, d = await PDFLib.PDFDocument.create();
  const font = await d.embedFont(PDFLib.StandardFonts.Helvetica), bold = await d.embedFont(PDFLib.StandardFonts.HelveticaBold);
  const name = (st.files[0] ? st.files[0].name.replace(/\.[^.]+$/, '') : 'booklet');
  d.setTitle(`${name} – booklet proof`); d.setCreator('Imposition Tool');
  const emb = {}; for (let i = 0; i < imgs.length; i++) if (imgs[i]) emb[i] = await d.embedJpg(imgs[i]);
  const cap = 30, gap = 0;
  rd.spreads.forEach((sp, i) => {
    const two = sp[0] !== null && sp[1] !== null, W = (two ? 2 : 1) * r.PW, H = r.PH + cap;
    const pg = d.addPage([W, H]);
    sp.filter(v => v !== null).forEach((idx, k) => {
      const x = k * r.PW;
      if (emb[idx]) pg.drawImage(emb[idx], { x, y: cap, width: r.PW, height: r.PH });
      else { pg.drawRectangle({ x, y: cap, width: r.PW, height: r.PH, color: PDFLib.rgb(1, 1, 1), borderColor: PDFLib.rgb(0.85, 0.85, 0.85), borderWidth: 0.5 });
        pg.drawText('blank', { x: x + r.PW / 2 - 12, y: cap + r.PH / 2, size: 10, font, color: PDFLib.rgb(0.7, 0.7, 0.7) }); }
    });
    if (two) pg.drawLine({ start: { x: r.PW, y: cap }, end: { x: r.PW, y: cap + r.PH }, thickness: 0.4, color: PDFLib.rgb(0.6, 0.6, 0.6) });
    pg.drawText(spreadLabel(i), { x: 12, y: 11, size: 10, font: bold, color: PDFLib.rgb(0.1, 0.1, 0.1) });
    const t = `${name} · booklet proof · ${i + 1} of ${rd.spreads.length}`; pg.drawText(t, { x: W - font.widthOfTextAtSize(t, 8) - 12, y: 12, size: 8, font, color: PDFLib.rgb(0.45, 0.45, 0.45) });
  });
  saveFile(`${name}_booklet-proof.pdf`, await d.save());
});
$('shareHtml').addEventListener('click', async () => {
  $('shareM').classList.add('hide'); toast('Making the flipbook…');
  const imgs = await readerImages(), r = rd.r, name = (st.files[0] ? st.files[0].name.replace(/\.[^.]+$/, '') : 'booklet');
  const pages = imgs.map(u => u ? 'data:image/jpeg;base64,' + b64(u) : null);
  const data = JSON.stringify({ name, ratio: r.PW / r.PH, pages, spreads: rd.spreads }).replace(/</g, '\\u003c');
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(name)} – booklet proof</title>
<style>*{box-sizing:border-box}html,body{height:100%;margin:0}body{background:#2b2d31;color:#eee;font:15px/1.4 system-ui,-apple-system,"Segoe UI",Arial,sans-serif;display:flex;flex-direction:column}
header{display:flex;align-items:center;gap:14px;padding:12px 18px;background:#1b1a1a;border-bottom:3px solid #ec008c}header b{font-size:17px}header span{color:#bbb;font-size:13px}.sp{flex:1}
main{flex:1;display:grid;place-items:center;padding:20px;min-height:0}.book{position:relative;perspective:3000px;transition:transform .45s}.book.cover{transform:translateX(-25%)}.book.backc{transform:translateX(25%)}
.half,.face{position:absolute;top:0;width:50%;height:100%;background:#fff center/100% 100% no-repeat;cursor:pointer}.half.l{left:0;box-shadow:-6px 10px 30px rgba(0,0,0,.4)}.half.r{left:50%;box-shadow:6px 10px 30px rgba(0,0,0,.4)}.none{visibility:hidden}
.leaf{position:absolute;top:0;left:50%;width:50%;height:100%;transform-style:preserve-3d;transform-origin:left center;z-index:3}.leaf.back{left:0;transform-origin:right center}.leaf .face{left:0;width:100%;backface-visibility:hidden}.leaf .bk{transform:rotateY(180deg)}
.blank::after{content:"blank";position:absolute;inset:0;display:grid;place-items:center;color:#bbb;font-weight:700}
nav{display:flex;align-items:center;justify-content:center;gap:12px;padding:12px}nav button{min-width:46px;min-height:42px;border-radius:10px;border:0;background:#ec008c;color:#fff;font-size:20px;cursor:pointer}nav button:disabled{opacity:.35}
#lab{min-width:150px;text-align:center;font-weight:700}footer{text-align:center;font-size:12px;color:#999;padding:0 0 10px}</style></head><body>
<header><b>${esc(name)}</b><span>Booklet proof</span><div class="sp"></div><span>Click a page or use ← → to turn</span></header>
<main><div class="book" id="bk"><div class="half l" id="L"></div><div class="half r" id="R"></div><div class="leaf" id="lf" hidden><div class="face" id="F"></div><div class="face bk" id="K"></div></div></div></main>
<nav><button id="p" aria-label="Previous">‹</button><span id="lab"></span><button id="n" aria-label="Next">›</button></nav>
<script>const D=${data};let i=0,busy=false;const $=x=>document.getElementById(x),bk=$('bk');
function size(){const m=document.querySelector('main').getBoundingClientRect(),h=Math.min(m.height-10,(m.width-20)/2/D.ratio);bk.style.height=h+'px';bk.style.width=2*h*D.ratio+'px'}
function set(el,k){const u=k==null?null:D.pages[k];el.classList.toggle('none',k==null);el.classList.toggle('blank',k!=null&&!u);el.style.backgroundImage=u?'url("'+u+'")':'none'}
function lab(j){const s=D.spreads[j];return j===0?'Front cover':j===D.spreads.length-1?'Back cover':'Pages '+(s[0]+1)+'–'+(s[1]+1)}
function place(){const s=D.spreads[i];set($('L'),s[0]);set($('R'),s[1]);bk.classList.toggle('cover',i===0);bk.classList.toggle('backc',i===D.spreads.length-1);$('lab').textContent=lab(i)+' · '+(i+1)+' of '+D.spreads.length;$('p').disabled=i===0;$('n').disabled=i===D.spreads.length-1}
function turn(d){if(busy)return;const j=i+d;if(j<0||j>=D.spreads.length)return;const c=D.spreads[i],x=D.spreads[j],lf=$('lf');busy=true;lf.classList.toggle('back',d<0);
if(d>0){set($('F'),c[1]);set($('K'),x[0]);set($('R'),x[1])}else{set($('F'),c[0]);set($('K'),x[1]);set($('L'),x[0])}
lf.style.transition='none';lf.style.transform='rotateY(0)';lf.hidden=false;bk.classList.toggle('cover',j===0);bk.classList.toggle('backc',j===D.spreads.length-1);void lf.offsetWidth;
lf.style.transition='transform .7s cubic-bezier(.45,.05,.35,1)';lf.style.transform=d>0?'rotateY(-180deg)':'rotateY(180deg)';setTimeout(()=>{i=j;lf.hidden=true;place();busy=false},720)}
$('p').onclick=()=>turn(-1);$('n').onclick=()=>turn(1);$('L').onclick=()=>turn(-1);$('R').onclick=()=>turn(1);addEventListener('keydown',e=>{if(e.key==='ArrowRight')turn(1);if(e.key==='ArrowLeft')turn(-1)});addEventListener('resize',size);size();place();<\/script></body></html>`;
  saveFile(`${name}_booklet-flipbook.html`, new TextEncoder().encode(html), 'text/html');
});

/* ---------- Edit document: edits the original PDF itself ---------- */
// a working page is { s: source key, i: page index, r: added rotation } or { blank: [w, h], r }
const ORG = { f: null, work: null, hist: [], src: new Map(), thumbs: {}, dragFrom: -1, n: 0, sel: new Set(), anchor: -1 };
function paintEditDoc() { const has = st.files.length > 0, ed = st.files.some(f => f.orig);
  $('editDoc').classList.toggle('hide', !has); $('prepDoc').classList.toggle('hide', !has); $('editDoc').classList.toggle('on', ed); $('editDoc').title = ed ? 'Edit document (changes not yet applied)' : 'Edit document'; }
function orgSrc(key, rec) { if (rec) ORG.src.set(key, rec); return ORG.src.get(key); }   // rec: { doc (pdf-lib), bytes, name, img? }
async function pjs(rec) { if (!rec.pj) rec.pj = await pdfjsLib.getDocument({ data: rec.bytes.slice(0), isEvalSupported: false }).promise; return rec.pj; }
async function thumb(p, size = 260) {
  const key = (p.blank ? `b${p.blank.join('x')}:${p.r}` : `${p.s}:${p.i}:${p.r}:${p.half ?? ''}${p.ax || ''}:${p.crop ? p.crop.map(v => v.toFixed(4)).join(',') + '@' + p.cr : ''}`) + (size === 260 ? '' : '@' + size);
  if (ORG.thumbs[key]) return ORG.thumbs[key];
  const c = document.createElement('canvas'), x = c.getContext('2d');
  if (p.blank) { let [w, h] = p.blank; if (p.r % 180) [w, h] = [h, w]; const s = size / Math.max(w, h); c.width = Math.ceil(w * s); c.height = Math.ceil(h * s); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
  else if (p.crop) { const pg = await (await pjs(orgSrc(p.s))).getPage(p.i + 1), full = halfOf(await renderRot(pg, (pg.rotate + p.cr) % 360, 900), p);
    const [a0, b0, a1, b1] = p.crop, cc = document.createElement('canvas'), sw = (a1 - a0) * full.width, sh = (b1 - b0) * full.height, k = size / Math.max(sw, sh);
    cc.width = Math.max(1, Math.round(sw * k)); cc.height = Math.max(1, Math.round(sh * k));
    cc.getContext('2d').drawImage(full, a0 * full.width, b0 * full.height, sw, sh, 0, 0, cc.width, cc.height);
    return (ORG.thumbs[key] = turn(cc, ((p.r - p.cr) % 360 + 360) % 360).toDataURL('image/jpeg', 0.85)); }
  else { const rec = orgSrc(p.s), pg = await (await pjs(rec)).getPage(p.i + 1), rot = (pg.rotate + p.r) % 360;
    const v1 = pg.getViewport({ scale: 1, rotation: rot }), vp = pg.getViewport({ scale: size / Math.max(v1.width, v1.height), rotation: rot });
    c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height); await pg.render({ canvasContext: x, viewport: vp }).promise;
    if (p.half != null) { const h = document.createElement('canvas'), hz = p.ax === 'h';   // just the left/right (or top/bottom) half
      h.width = hz ? Math.ceil(c.width / 2) : c.width; h.height = hz ? c.height : Math.ceil(c.height / 2);
      h.getContext('2d').drawImage(c, hz && p.half ? -c.width / 2 : 0, !hz && p.half ? -c.height / 2 : 0); return (ORG.thumbs[key] = h.toDataURL('image/jpeg', 0.85)); } }
  return (ORG.thumbs[key] = c.toDataURL('image/jpeg', 0.85));
}
function halfOf(c, p) {   // the half of a rendered page that a split page keeps (same halves as the grid)
  if (p.half == null) return c;
  const hz = p.ax === 'h', h = document.createElement('canvas');
  h.width = hz ? Math.ceil(c.width / 2) : c.width; h.height = hz ? c.height : Math.ceil(c.height / 2);
  h.getContext('2d').drawImage(c, hz && p.half ? -c.width / 2 : 0, !hz && p.half ? -c.height / 2 : 0); return h;
}
async function renderRot(pg, rot, long) {   // a pdf.js page drawn with the given rotation, longest side about `long` px
  const v1 = pg.getViewport({ scale: 1, rotation: rot }), vp = pg.getViewport({ scale: long / Math.max(v1.width, v1.height), rotation: rot });
  const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); await pg.render({ canvasContext: x, viewport: vp }).promise; return c;
}
function turn(c, deg) { if (!deg) return c; const o = document.createElement('canvas'), q = deg % 180; o.width = q ? c.height : c.width; o.height = q ? c.width : c.height;
  const x = o.getContext('2d'); x.translate(o.width / 2, o.height / 2); x.rotate(deg * Math.PI / 180); x.drawImage(c, -c.width / 2, -c.height / 2); return o; }
function pdfFiles() { return st.files.slice(); }   // PDFs and pictures (a picture opens as a one-page PDF)
function visDims(p) {   // width and height as seen in the editor (rotation and halves included)
  if (p.blank) return p.r % 180 ? [p.blank[1], p.blank[0]] : p.blank.slice();
  const pg = orgSrc(p.s).doc.getPage(p.i), mb = pg.getMediaBox(), rot = ((pg.getRotation().angle || 0) + p.r) % 360;
  let [w, h] = rot % 180 ? [mb.height, mb.width] : [mb.width, mb.height];
  if (p.half != null) { if (p.ax === 'h') w /= 2; else h /= 2; }
  if (p.crop) { const pr = (pg.getRotation().angle || 0) % 360; let [cw, ch] = (pr + p.cr) % 180 ? [mb.height, mb.width] : [mb.width, mb.height];
    if (p.half != null) { if (p.ax === 'h') cw /= 2; else ch /= 2; }   // the crop is measured on the half
    w = (p.crop[2] - p.crop[0]) * cw; h = (p.crop[3] - p.crop[1]) * ch; if ((p.r - p.cr) % 180) [w, h] = [h, w]; }
  return [w, h];
}
const canSplit = p => !p.blank && p.half == null && !p.crop;
// a spread split in two: left/right when it is wider than tall, otherwise top/bottom
// ax 'h': left and right halves; 'v': top and bottom halves. The user chooses; without a choice a wide page splits left and right
function splitOne(p, ax) { if (!ax) { const [w, h] = visDims(p); ax = w >= h ? 'h' : 'v'; } return [{ ...p, half: 0, ax }, { ...p, half: 1, ax }]; }
function splitSpreads(mode, idx, ax) {   // the chosen pages (or every page); the direction comes from the card or the Page menu
  const w = ORG.work; ax = ax || ($('splitDir').value === 'v' ? 'v' : 'h');
  const set = idx && idx.length ? idx : w.map((_, k) => k);
  const picked = set.filter(k => canSplit(w[k]));
  if (!picked.length) { toast('None of those pages can be split. Blank pages and pages already split are left as they are.'); return; }
  snap();
  const pick = new Set(picked);
  if (mode === 'printer' && picked.length !== w.length) { toast('Printer spreads are re-ordered across the whole job. Select every page, or use Split reader spreads.'); return; }
  if (mode === 'printer') {   // printer spreads (saddle stitch): each chosen page is a spread; its two pages go back into reading order
    const N = picked.length * 2, out = new Array(N);
    picked.forEach((pi, j) => { const [L, R] = splitOne(w[pi], ax); const l = j % 2 ? j + 1 : N - j, r = j % 2 ? N - j : j + 1; out[l - 1] = L; out[r - 1] = R; });
    ORG.work = w.flatMap((p, k) => k === picked[0] ? out : pick.has(k) ? [] : [p]);
    toast(`${picked.length} printer spread${picked.length > 1 ? 's' : ''} split into ${N} pages, in reading order`);
  } else {   // reader spreads: each chosen page becomes two pages, left then right (or top then bottom)
    ORG.work = w.flatMap((p, k) => pick.has(k) ? splitOne(p, ax) : [p]);
    toast(`${picked.length} page${picked.length > 1 ? 's' : ''} split into ${picked.length * 2}`);
  }
  ORG.sel = new Set(); paintOrg();
}
function cropBoxes(pg, p) {   // the extracted piece: TrimBox = the chosen box, MediaBox = that plus any bleed taken from around it
  const m = pg.getMediaBox(), W = m.width, H = m.height, x0 = m.x, y0 = m.y, rot = ((pg.getRotation().angle || 0) + p.cr) % 360;
  const [Vw, Vh] = rot % 180 ? [H, W] : [W, H];
  const f = (u, v) => rot === 90 ? [x0 + v, y0 + u] : rot === 180 ? [x0 + W - u, y0 + v] : rot === 270 ? [x0 + W - v, y0 + H - u] : [x0 + u, y0 + H - v];
  const A = f(p.crop[0] * Vw, p.crop[1] * Vh), B = f(p.crop[2] * Vw, p.crop[3] * Vh);
  const tt = [Math.min(A[0], B[0]), Math.min(A[1], B[1]), Math.max(A[0], B[0]), Math.max(A[1], B[1])], e = p.bleed || 0;
  const mm = [Math.max(x0, tt[0] - e), Math.max(y0, tt[1] - e), Math.min(x0 + W, tt[2] + e), Math.min(y0 + H, tt[3] + e)];
  return { mm, tt };
}
function halfBoxes(pg, p) {   // MediaBox/TrimBox of one half, in the page's own coordinates; the spine side keeps bleed from the facing page
  const m = pg.getMediaBox(), t = pg.getTrimBox(), rot = ((pg.getRotation().angle || 0) + p.r) % 360;
  // which user-space axis and side is the first half (left, or top) once displayed with this rotation
  const T = { 0: { h: ['x', 0], v: ['y', 1] }, 90: { h: ['y', 0], v: ['x', 0] }, 180: { h: ['x', 1], v: ['y', 0] }, 270: { h: ['y', 1], v: ['x', 1] } }[rot][p.ax];
  const ax = T[0], hiSide = (T[1] ^ p.half) === 1;
  const M = [m.x, m.y, m.x + m.width, m.y + m.height], R = [t.x, t.y, t.x + t.width, t.y + t.height];
  const a0 = ax === 'x' ? 0 : 1, a1 = a0 + 2, c = (R[a0] + R[a1]) / 2, e = Math.max(0, Math.min(R[a0] - M[a0], M[a1] - R[a1]));
  const mm = M.slice(), tt = R.slice();
  if (hiSide) { mm[a0] = Math.max(M[a0], c - e); tt[a0] = c; } else { mm[a1] = Math.min(M[a1], c + e); tt[a1] = c; }
  return { mm, tt };
}
function sizeOf(p) { if (p.blank) return p.blank; const pg = orgSrc(p.s).doc.getPage(p.i), mb = pg.getMediaBox(), r = (pg.getRotation().angle || 0) % 180; return r ? [mb.height, mb.width] : [mb.width, mb.height]; }
function snap() { ORG.hist.push(JSON.stringify(ORG.work)); if (ORG.hist.length > 60) ORG.hist.shift(); }
function orgSubTxt() {
  const f = ORG.f, w = ORG.work, n = ORG.sel.size > 1 ? ` · ${ORG.sel.size} selected` : '';
  return `${f.name} · ${w.length} page${w.length === 1 ? '' : 's'}${n} · changes are made to the original PDF${f.orig ? ' (already edited)' : ''}${ORG.marks ? ' · marks on' : ''}`;
}
function paintOrg() {
  const w = ORG.work, f = ORG.f;
  ORG.sel = new Set([...ORG.sel].filter(k => k < w.length));
  $('orgSub').textContent = orgSubTxt();
  $('orgUndo').disabled = !ORG.hist.length; $('orgOrig').disabled = !f.orig;
  const sp = w.filter(p => canSplit(p) && visDims(p)[0] > visDims(p)[1] * 1.05).length;
  $('orgHint').classList.toggle('hide', !sp); $('orgHintT').textContent = sp === w.length ? `All ${sp} pages look like booklet spreads (two pages side by side).` : `${sp} page${sp > 1 ? 's look' : ' looks'} like a booklet spread (two pages side by side).`;
  const tr = f.trimFound || 0;   // 7.20.9: trim marks found in the original file (not split automatically)
  if (!sp && tr) { $('orgHint').classList.remove('hide'); $('orgHintT').textContent = `Trim marks found on ${tr} page${tr > 1 ? 's' : ''}. Use ☰ Page menu › Split artwork by trim marks to make each marked box a page.`; }
  $('orgTrim').disabled = !tr; $('orgTrim').title = tr ? 'Each trim-marked box becomes its own page' : 'No trim marks in this file';
  $('orgGrid').innerHTML = w.map((p, i) => {
    const hn = p.half == null ? '' : p.ax === 'h' ? (p.half ? ' right' : ' left') : (p.half ? ' bottom' : ' top');
    const cn = p.crop ? ` · ${E.un(visDims(p)[0] / IN)} × ${E.uq(visDims(p)[1] / IN)}` : '';
    const from = (p.blank ? 'Blank page' : p.s === 'cur' ? `Page ${p.i + 1}` : `${orgSrc(p.s).name} p${p.i + 1}`) + hn + (p.crop ? ' artwork' : '') + cn;
    return `<div class="pgc${ORG.sel.has(i) ? ' sel' : ''}" draggable="true" data-i="${i}"><span class="num">${i + 1}</span>${p.r ? `<span class="tag">${p.r}°</span>` : ''}<img alt="Page ${i + 1}">
    <div class="src" title="${esc(from)}">${esc(from)}</div>
    <div class="acts"><button class="more" data-a="menu" title="Page actions" aria-label="Page actions">⋯</button></div></div>`; }).join('');
  $('orgGrid').querySelectorAll('.pgc').forEach(async c => { c.querySelector('img').src = await thumb(w[+c.dataset.i]); });
}
async function loadOrg(f) {
  ORG.f = f; ORG.src.clear(); ORG.thumbs = {}; ORG.hist = []; ORG.n = 0; ORG.sel = new Set(); ORG.anchor = -1;
  if (f.kind === 'pdf') orgSrc('cur', { doc: f.doc, bytes: f.bytes, name: f.name });
  else { const bytes = await imgPdf({ name: f.name, type: '' }, f.bytes); orgSrc('cur', { doc: await PDFLib.PDFDocument.load(bytes), bytes, name: f.name }); }
  ORG.work = orgSrc('cur').doc.getPages().map((_, i) => ({ s: 'cur', i, r: 0 })); paintOrg();
}
function openOrg() {
  const pf = pdfFiles(); if (!pf.length) return;
  $('orgFile').classList.toggle('hide', pf.length < 2);
  $('orgFile').innerHTML = pf.map((f, i) => `<option value="${i}">${esc(f.name)}</option>`).join('');
  ORG.marks = null; $('org').classList.remove('hide'); loadOrg(pf[0]);
}
function closeOrg() { $('org').classList.add('hide'); if ($('orgFull')) closeFull(); }
async function buildEdited() {   // the working pages as a new PDF (pages copied as they are, so nothing is re-rendered)
  const d = await PDFLib.PDFDocument.create(), w = ORG.work, out = new Array(w.length);
  const bySrc = new Map(); w.forEach((p, k) => { if (!p.blank) { if (!bySrc.has(p.s)) bySrc.set(p.s, []); bySrc.get(p.s).push(k); } });
  for (const [s, ks] of bySrc) { const pages = await d.copyPages(orgSrc(s).doc, ks.map(k => w[k].i)); ks.forEach((k, j) => out[k] = pages[j]); }
  w.forEach((p, k) => {
    if (p.blank) { const pg = d.addPage(p.blank); if (p.r) pg.setRotation(PDFLib.degrees(p.r)); }
    else { const pg = d.addPage(out[k]);
      if (p.half != null) { const { mm, tt } = halfBoxes(pg, p), bx = b => [b[0], b[1], b[2] - b[0], b[3] - b[1]];
        pg.setMediaBox(...bx(mm)); pg.setCropBox(...bx(mm)); pg.setBleedBox(...bx(mm)); pg.setTrimBox(...bx(tt)); }
      if (p.crop) { const { mm, tt } = cropBoxes(pg, p), bx = b => [b[0], b[1], b[2] - b[0], b[3] - b[1]];
        pg.setMediaBox(...bx(mm)); pg.setCropBox(...bx(mm)); pg.setBleedBox(...bx(mm)); pg.setTrimBox(...bx(tt)); }
      if (p.r) pg.setRotation(PDFLib.degrees(((pg.getRotation().angle || 0) + p.r) % 360)); }
  });
  if (ORG.marks) return applyMarks(d, ORG.marks);
  return d.save();
}
async function imgPdf(file, bytes) {   // a picture as a one-page PDF at 300 dpi
  const d = await PDFLib.PDFDocument.create(), png = /png$/i.test(file.type) || /\.png$/i.test(file.name);
  const im = png ? await d.embedPng(bytes) : await d.embedJpg(bytes), pg = d.addPage([im.width * 72 / 300, im.height * 72 / 300]);
  pg.drawImage(im, { x: 0, y: 0, width: pg.getWidth(), height: pg.getHeight() }); return d.save();
}
$('editDoc').addEventListener('click', openOrg);
$('orgFile').addEventListener('change', () => loadOrg(pdfFiles()[+$('orgFile').value]));
$('orgCancel').addEventListener('click', closeOrg);
$('org').addEventListener('click', e => { if (e.target.id === 'org') closeOrg(); });
$('orgUndo').addEventListener('click', () => { if (!ORG.hist.length) return; ORG.work = JSON.parse(ORG.hist.pop()); paintOrg(); });
$('orgRev').addEventListener('click', () => { snap(); ORG.work.reverse(); paintOrg(); });
/* ---------- Page menu (PdfCraft's Page and Clipboard items on the working pages) ---------- */
ORG.clip = null;
// "2-5, 9" -> sorted 0-based indexes; empty means every page; null when the text is not a valid list
function orgRange(text, n) {
  const s = (text || '').trim(); if (!s || /^all$/i.test(s)) return [...Array(n).keys()];
  const out = new Set();
  for (const part of s.split(',')) {
    const m = part.trim().match(/^(\d+)\s*(?:-\s*(\d+))?$/); if (!m) return null;
    const a = +m[1], b = m[2] ? +m[2] : a; if (a < 1 || b < a || b > n) return null;
    for (let k = a; k <= b; k++) out.add(k - 1);
  }
  return [...out].sort((x, y) => x - y);
}
function orgMenuDo(m) {
  const close = () => { $('orgMenu').open = false; };
  const w = ORG.work, text = $('orgRange').value;
  const idx = text.trim() ? orgRange(text, w.length) : ORG.sel.size ? [...ORG.sel].sort((a, b) => a - b) : orgRange('', w.length), last = idx && idx.length ? idx[idx.length - 1] : w.length - 1;
  if (m === 'splitR' || m === 'splitP') { close(); splitSpreads(m === 'splitR' ? 'reader' : 'printer', idx); return; }
  if (m === 'clearmarks') { ORG.marks = null; close(); paintOrg(); toast('Marks removed'); return; }
  if (['bates', 'hf', 'wm', 'printer'].includes(m)) { close(); openMarks(m); return; }
  if (text.trim() && !idx) { toast(`Type pages from 1 to ${w.length}, for example 2-5, 9`); return; }
  if (m === 'props') { const [a, b] = visDims(w[idx && idx.length ? idx[0] : 0]); toast(`Page ${idx && idx.length ? idx[0] + 1 : 1}: ${E.un(Math.round(a / IN * 100) / 100)} × ${E.un(Math.round(b / IN * 100) / 100)} in`); close(); return; }
  if (m === 'copy') { ORG.clip = idx.map(k => ({ ...w[k] })); toast(`${idx.length} page${idx.length > 1 ? 's' : ''} copied`); close(); return; }
  if (m === 'paste') { if (!ORG.clip || !ORG.clip.length) { toast('Nothing copied yet'); return; } snap(); const at = text.trim() ? last : w.length - 1; w.splice(at + 1, 0, ...ORG.clip.map(p => ({ ...p }))); toast(`${ORG.clip.length} page${ORG.clip.length > 1 ? 's' : ''} pasted`); }
  else if (m === 'cut') { if (w.length === idx.length) { toast('Keep at least one page.'); return; } snap(); ORG.clip = idx.map(k => ({ ...w[k] })); ORG.work = w.filter((_, k) => !idx.includes(k)); toast(`${idx.length} page${idx.length > 1 ? 's' : ''} cut`); }
  else if (m === 'del') { if (w.length === idx.length) { toast('Keep at least one page.'); return; } snap(); ORG.work = w.filter((_, k) => !idx.includes(k)); }
  else if (m === 'keep') { snap(); ORG.work = idx.map(k => w[k]); toast(`Kept ${idx.length} page${idx.length > 1 ? 's' : ''}`); }
  else if (m === 'dupe') { snap(); const copies = idx.map(k => ({ ...w[k] })); w.splice(last + 1, 0, ...copies); toast(`${copies.length} page${copies.length > 1 ? 's' : ''} duplicated`); }
  else if (m === 'rotccw') { snap(); w.forEach(p => p.r = (p.r + 270) % 360); }
  else if (m === 'rotrange') { snap(); idx.forEach(k => w[k].r = (w[k].r + 90) % 360); }
  else if (m === 'insstart') { snap(); w.unshift({ blank: visDims(w[0]), r: 0 }); }
  else if (m === 'insafter') { snap(); const at = text.trim() ? last : w.length - 1; w.splice(at + 1, 0, { blank: visDims(w[at]), r: 0 }); }
  close(); paintOrg();
}
$('orgMenuList').addEventListener('click', e => { const b = e.target.closest('button[data-m]'); if (b) orgMenuDo(b.dataset.m); });
$('orgMenuList').addEventListener('click', e => { if (e.target.closest('button')) setTimeout(() => { $('orgMenu').open = false; }, 0); });
/* ---------- Marks and stamps: Bates numbers, header, footer, watermark, printer (crop) marks ---------- */
const MK_SEC = { bates: ['mkBatesS', 'mkBatesOn'], hf: ['mkHfS', 'mkHdOn'], wm: ['mkWmS', 'mkWmOn'], printer: ['mkPmS', 'mkPmOn'] };
function openMarks(sec) {
  const M = ORG.marks || {};
  $('mkBatesOn').checked = !!M.bates; $('mkBatesPre').value = M.bates ? M.bates.prefix : ''; $('mkBatesStart').value = M.bates ? M.bates.start : 1;
  $('mkBatesDig').value = M.bates ? M.bates.digits : 6; $('mkBatesPos').value = M.bates ? M.bates.pos : 'br';
  $('mkHdOn').checked = !!M.hd; $('mkHd').value = M.hd || ''; $('mkFtOn').checked = !!M.ft; $('mkFt').value = M.ft || '';
  $('mkWmOn').checked = !!M.wm; $('mkWm').value = M.wm ? M.wm.text : 'PROOF'; $('mkWmOp').value = M.wm ? Math.round(M.wm.op * 100) : 15; $('mkWmAng').value = M.wm ? M.wm.ang : 45;
  $('mkPmOn').checked = !!M.pm;
  if (sec && MK_SEC[sec]) { const [fs, on] = MK_SEC[sec]; $(on).checked = true; }
  $('marksM').classList.remove('hide');
  if (sec && MK_SEC[sec]) setTimeout(() => $(MK_SEC[sec][0]).scrollIntoView({ block: 'center' }), 0);
}
function readMarks() {
  const M = {};
  if ($('mkBatesOn').checked) M.bates = { prefix: $('mkBatesPre').value, start: Math.max(0, parseInt($('mkBatesStart').value, 10) || 0), digits: Math.min(12, Math.max(1, parseInt($('mkBatesDig').value, 10) || 6)), pos: $('mkBatesPos').value };
  if ($('mkHdOn').checked && $('mkHd').value.trim()) M.hd = $('mkHd').value;
  if ($('mkFtOn').checked && $('mkFt').value.trim()) M.ft = $('mkFt').value;
  if ($('mkWmOn').checked && $('mkWm').value.trim()) M.wm = { text: $('mkWm').value, op: Math.min(1, Math.max(0.05, (parseFloat($('mkWmOp').value) || 15) / 100)), ang: parseFloat($('mkWmAng').value) || 0 };
  if ($('mkPmOn').checked) M.pm = true;
  return Object.keys(M).length ? M : null;
}
$('mkApply').addEventListener('click', () => { ORG.marks = readMarks(); $('marksM').classList.add('hide'); paintOrg(); toast(ORG.marks ? 'Marks set. They are added when you save or apply the edited PDF.' : 'No marks ticked'); });
$('mkCancel').addEventListener('click', () => $('marksM').classList.add('hide'));
$('mkClear').addEventListener('click', () => { ORG.marks = null; ['mkBatesOn', 'mkHdOn', 'mkFtOn', 'mkWmOn', 'mkPmOn'].forEach(id => { $(id).checked = false; }); $('marksM').classList.add('hide'); paintOrg(); toast('Marks removed'); });
async function applyMarks(d, M) {   // stamps every page of the built PDF, then adds crop marks if asked
  const font = await d.embedFont(PDFLib.StandardFonts.Helvetica), pages = d.getPages(), total = pages.length;
  const safe = s => String(s).replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '?');   // Helvetica covers WinAnsi only
  const tok = (s, n) => safe(s).replace(/\{n\}/g, n).replace(/\{total\}/g, total);
  const wid = (s, z) => font.widthOfTextAtSize(s, z);
  const ink = PDFLib.rgb(0, 0, 0), grey = PDFLib.rgb(0.45, 0.45, 0.45), m = 18;
  pages.forEach((pg, i) => {
    const mb = pg.getMediaBox(), L = mb.x, B = mb.y, W = mb.width, H = mb.height, n = i + 1;
    if (M.bates) { const b = M.bates, s = safe(b.prefix) + String(b.start + i).padStart(b.digits, '0'), z = 8, tw = wid(s, z);
      pg.drawText(s, { x: b.pos.endsWith('r') ? L + W - m - tw : L + m, y: b.pos.startsWith('b') ? B + m : B + H - m - z, size: z, font, color: ink }); }
    if (M.hd) { const s = tok(M.hd, n), z = 9; pg.drawText(s, { x: L + (W - wid(s, z)) / 2, y: B + H - m, size: z, font, color: ink }); }
    if (M.ft) { const s = tok(M.ft, n), z = 9; pg.drawText(s, { x: L + (W - wid(s, z)) / 2, y: B + m - 2, size: z, font, color: ink }); }
    if (M.wm) { const s = tok(M.wm.text, n), a = M.wm.ang * Math.PI / 180, z = Math.min(200, Math.hypot(W, H) * 0.6 / (wid(s, 1) || 1)), tw = wid(s, z), cx = L + W / 2, cy = B + H / 2;
      pg.drawText(s, { x: cx - tw / 2 * Math.cos(a) + z * 0.35 * Math.sin(a), y: cy - tw / 2 * Math.sin(a) - z * 0.35 * Math.cos(a), size: z, font, color: grey, opacity: M.wm.op, rotate: PDFLib.degrees(M.wm.ang) }); }
  });
  if (!M.pm) return d.save();
  const out = await PDFLib.PDFDocument.create(), pad = 28, len = 18, off = 6;   // points: marks start 6 pt outside the trim and run 18 pt
  for (const pg of pages) {
    const t = pg.getTrimBox(), emb = await out.embedPage(pg, { left: t.x, bottom: t.y, right: t.x + t.width, top: t.y + t.height });
    const np = out.addPage([t.width + 2 * pad, t.height + 2 * pad]);
    np.drawPage(emb, { x: pad, y: pad, width: t.width, height: t.height });
    for (const cx of [pad, pad + t.width]) for (const cy of [pad, pad + t.height]) {
      const dx = cx === pad ? -1 : 1, dy = cy === pad ? -1 : 1;
      np.drawLine({ start: { x: cx + dx * off, y: cy }, end: { x: cx + dx * (off + len), y: cy }, thickness: 0.5, color: ink });
      np.drawLine({ start: { x: cx, y: cy + dy * off }, end: { x: cx, y: cy + dy * (off + len) }, thickness: 0.5, color: ink });
    }
  }
  return out.save();
}
/* ---------- Crop pages: a box entered in inches, applied to one page or all ---------- */
const CR = { Vw: 0, Vh: 0 };   // the full visible size (points) of the page being shown
function crFull(p) { return visDims({ ...p, crop: null }); }   // points, before any crop
function crIdx() { const v = $('crPage').value; return v === 'all' ? 0 : +v; }
function crBoxOf(p) {   // the page's current crop in inches, or the whole page
  const [Vw, Vh] = crFull(p);
  if (!p.crop) return [0, 0, Vw / IN, Vh / IN];
  return [p.crop[0] * Vw / IN, p.crop[1] * Vh / IN, (p.crop[2] - p.crop[0]) * Vw / IN, (p.crop[3] - p.crop[1]) * Vh / IN];
}
function crFrac(p, b) {   // inches box -> the fractions stored on the page
  const [Vw, Vh] = crFull(p), [x, y, w, h] = b.map(v => v * IN);
  return [x / Vw, y / Vh, (x + w) / Vw, (y + h) / Vh];
}
function crDraw() {
  const x = +$('crX').value, y = +$('crY').value, w = +$('crW').value, h = +$('crH').value;
  const W = CR.Vw / IN, H = CR.Vh / IN, ok = [x, y, w, h].every(Number.isFinite) && w > 0 && h > 0 && x >= 0 && y >= 0 && x + w <= W + 1e-3 && y + h <= H + 1e-3;
  const bx = $('crBox');
  bx.style.left = (x / W * 100) + '%'; bx.style.top = (y / H * 100) + '%';
  bx.style.width = (w / W * 100) + '%'; bx.style.height = (h / H * 100) + '%';
  bx.style.display = Number.isFinite(x + y + w + h) ? '' : 'none';
  $('crInfo').textContent = `Page ${E.un(Math.round(W * 100) / 100)} × ${E.un(Math.round(H * 100) / 100)} in. Crop ${E.un(Math.round(w * 100) / 100)} × ${E.un(Math.round(h * 100) / 100)} in.`;
  $('crMsg').textContent = ok ? '' : 'The box must sit inside the page, with a width and height above zero.';
  $('crApply').disabled = !ok;
  return ok;
}
async function crLoad() {
  const all = $('crPage').value === 'all', i = crIdx(), p = ORG.work[i];
  $('crScope').value = all ? 'all' : 'one';
  const full = crFull(p); CR.Vw = full[0]; CR.Vh = full[1];
  const [x, y, w, h] = crBoxOf(p);
  $('crX').value = +x.toFixed(3); $('crY').value = +y.toFixed(3); $('crW').value = +w.toFixed(3); $('crH').value = +h.toFixed(3);
  const cv = $('crCanvas'), g = cv.getContext('2d');
  if (p.blank) { cv.width = 425; cv.height = Math.round(425 * CR.Vh / CR.Vw); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); }
  else {
    const pdfPg = await (await pjs(orgSrc(p.s))).getPage(p.i + 1);
    const rot = ((pdfPg.rotate || 0) + p.r) % 360, v1 = pdfPg.getViewport({ scale: 1, rotation: rot });
    const vp = pdfPg.getViewport({ scale: Math.min(720 / v1.width, 560 / v1.height), rotation: rot });
    const full = document.createElement('canvas'); full.width = Math.round(vp.width); full.height = Math.round(vp.height);
    await pdfPg.render({ canvasContext: full.getContext('2d'), viewport: vp }).promise;
    // a split page shows only its own half, the same half the Edit document card shows
    if (p.half != null) { const hz = p.ax === 'h', sw = hz ? full.width / 2 : full.width, sh = hz ? full.height : full.height / 2;
      cv.width = Math.round(sw); cv.height = Math.round(sh);
      g.drawImage(full, hz && p.half ? full.width / 2 : 0, !hz && p.half ? full.height / 2 : 0, sw, sh, 0, 0, cv.width, cv.height); }
    else { cv.width = full.width; cv.height = full.height; g.drawImage(full, 0, 0); }
  }
  crDraw();
}
function openCrop(at) {   // at: the page to show (from the full view), else the first page
  if (!ORG.work.length) return;
  const w = ORG.work;
  $('crPage').innerHTML = w.map((_, i) => `<option value="${i}">Page ${i + 1}</option>`).join('') + (w.length > 1 ? '<option value="all">All pages</option>' : '');
  $('crPage').value = String(typeof at === 'number' ? at : 0);
  $('cropM').classList.remove('hide'); crLoad();
}
function closeCrop() { $('cropM').classList.add('hide'); if ($('orgFull') && !$('orgFull').classList.contains('hide')) renderFull(); }
function crTargets() {   // the pages a crop change touches: one page, or every page
  const all = $('crScope').value === 'all' || $('crPage').value === 'all';
  return ORG.work.map((p, i) => i).filter(i => (all || i === crIdx()) && !ORG.work[i].blank);   // split halves can be cropped too
}
$('orgCrop').addEventListener('click', openCrop);
$('orgTrim').addEventListener('click', () => openTrimSplit());
async function openTrimSplit() {   // Page menu: the trim-marked boxes of the chosen page, shown as pieces in the extract window
  const i = ORG.sel.size ? Math.min(...ORG.sel) : 0, p = ORG.work[i];
  if (!p || p.blank) { toast('Choose a page with artwork first.'); return; }
  const rec = orgSrc(p.s), boxes = E.trimBoxesOf(rec.doc.getPage(p.i));
  if (!boxes.length) { toast('No trim marks found on this page.'); return; }
  await openExt(i);
  const vp = (await (await pjs(rec)).getPage(p.i + 1)).getViewport({ scale: 1, rotation: EX.rot });
  EX.boxes = boxes.map(r => {   // PDF points to fractions of the page as drawn (top-left origin), the same as the extract window uses
    const a = vp.convertToViewportPoint(r[0], r[1]), b = vp.convertToViewportPoint(r[2], r[3]);
    return [Math.min(a[0], b[0]) / vp.width, Math.min(a[1], b[1]) / vp.height, Math.max(a[0], b[0]) / vp.width, Math.max(a[1], b[1]) / vp.height]; });
  EX.sel = 0; paintExt();
  $('extFound').textContent = `Trim marks: ${EX.boxes.length} piece${EX.boxes.length > 1 ? 's' : ''} found on this page. Choose one, or every piece as its own page.`;
}
$('crPage').addEventListener('change', crLoad);
['crX', 'crY', 'crW', 'crH'].forEach(id => $(id).addEventListener('input', crDraw));
/* ---------- Crop by drawing: drag on the page to draw the box, drag inside to move it, drag a corner to resize ---------- */
(function cropByDrawing() {
  const st = $('crStage'), cv = $('crCanvas'), bx = $('crBox');
  bx.innerHTML = ['nw', 'ne', 'sw', 'se'].map(h => `<i class="crh" data-h="${h}" title="Drag to resize"></i>`).join('');
  let drag = null;
  const W = () => CR.Vw / IN, H = () => CR.Vh / IN, r3 = v => Math.round(v * 1000) / 1000;
  const pt = e => { const r = cv.getBoundingClientRect();   // a point on the page, in inches from its top-left corner
    return { x: Math.min(W(), Math.max(0, (e.clientX - r.left) / r.width * W())), y: Math.min(H(), Math.max(0, (e.clientY - r.top) / r.height * H())) }; };
  const cur = () => ({ x: +$('crX').value, y: +$('crY').value, w: +$('crW').value, h: +$('crH').value });
  const put = b => { $('crX').value = r3(b.x); $('crY').value = r3(b.y); $('crW').value = r3(b.w); $('crH').value = r3(b.h); crDraw(); };
  const norm = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) });
  st.addEventListener('pointerdown', e => {
    if (!CR.Vw || e.button !== 0) return;
    const p = pt(e), b = cur(), hd = e.target.closest('.crh');
    const full = b.x <= 0.001 && b.y <= 0.001 && b.w >= W() - 0.001 && b.h >= H() - 0.001;
    const inside = !full && [b.x, b.y, b.w, b.h].every(Number.isFinite) && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
    if (hd) drag = { mode: 'resize', h: hd.dataset.h, b };
    else if (inside) drag = { mode: 'move', off: { x: p.x - b.x, y: p.y - b.y }, b };
    else drag = { mode: 'new', a: p };
    st.setPointerCapture(e.pointerId); e.preventDefault();
  });
  st.addEventListener('pointermove', e => {
    if (!drag) return;
    const p = pt(e);
    if (drag.mode === 'new') put(norm(drag.a, p));
    else if (drag.mode === 'move') { const b = drag.b; put({ x: Math.min(Math.max(0, p.x - drag.off.x), W() - b.w), y: Math.min(Math.max(0, p.y - drag.off.y), H() - b.h), w: b.w, h: b.h }); }
    else { const b = drag.b, a = { x: b.x, y: b.y }, c = { x: b.x + b.w, y: b.y + b.h };
      if (drag.h.includes('w')) a.x = p.x; if (drag.h.includes('e')) c.x = p.x; if (drag.h.includes('n')) a.y = p.y; if (drag.h.includes('s')) c.y = p.y;
      put(norm(a, c)); }
  });
  const end = () => { drag = null; };
  st.addEventListener('pointerup', end); st.addEventListener('pointercancel', end);
})();
$('crFull').addEventListener('click', () => { $('crX').value = 0; $('crY').value = 0; $('crW').value = +(CR.Vw / IN).toFixed(3); $('crH').value = +(CR.Vh / IN).toFixed(3); crDraw(); });
$('crCentre').addEventListener('click', () => {
  const W = CR.Vw / IN, H = CR.Vh / IN, w = +$('crW').value, h = +$('crH').value;
  if (!(w > 0 && h > 0)) return;
  $('crX').value = +((W - w) / 2).toFixed(3); $('crY').value = +((H - h) / 2).toFixed(3); crDraw();
});
$('crCancel').addEventListener('click', closeCrop);
$('cropM').addEventListener('click', e => { if (e.target.id === 'cropM') closeCrop(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('cropM').classList.contains('hide')) { e.stopImmediatePropagation(); closeCrop(); } }, true);
$('crApply').addEventListener('click', () => {
  if (!crDraw()) return;
  const b = [+$('crX').value, +$('crY').value, +$('crW').value, +$('crH').value], tg = crTargets();
  if (!tg.length) { toast('Nothing to crop: blank pages are left as they are.'); return; }
  snap();
  tg.forEach(i => {
    const p = ORG.work[i], [W, H] = crFull(p).map(v => v / IN);
    const w = Math.min(b[2], W), h = Math.min(b[3], H), x = Math.min(Math.max(0, b[0]), W - w), y = Math.min(Math.max(0, b[1]), H - h);
    p.crop = crFrac(p, [x, y, w, h]); p.cr = p.r;
  });
  closeCrop(); paintOrg();
  toast(`Cropped ${tg.length} page${tg.length === 1 ? '' : 's'} to ${E.un(Math.round(b[2] * 100) / 100)} × ${E.un(Math.round(b[3] * 100) / 100)} in`);
});
$('crClear').addEventListener('click', () => {
  const tg = crTargets(); if (!tg.length) return;
  snap(); tg.forEach(i => { delete ORG.work[i].crop; delete ORG.work[i].cr; });
  closeCrop(); paintOrg(); toast(`Crop removed from ${tg.length} page${tg.length === 1 ? '' : 's'}`);
});
$('orgRotAll').addEventListener('click', () => { snap(); ORG.work.forEach(p => p.r = (p.r + 90) % 360); paintOrg(); });
$('orgBlank').addEventListener('click', () => { snap(); const w = ORG.work; w.push({ blank: w.length ? visDims(w[w.length - 1]) : [612, 792], r: 0 }); paintOrg(); });
$('orgReset').addEventListener('click', () => loadOrg(ORG.f));
$('orgAdd').addEventListener('click', () => $('orgIn').click());
$('orgIn').addEventListener('change', async e => {
  const list = [...e.target.files]; e.target.value = ''; if (!list.length) return; snap();
  for (const file of list) {
    try {
      let bytes = new Uint8Array(await file.arrayBuffer());
      if (!(/pdf$/i.test(file.type) || /\.pdf$/i.test(file.name))) bytes = await imgPdf(file, bytes);
      const doc = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false }), key = `x${++ORG.n}`;
      orgSrc(key, { doc, bytes, name: file.name });
      doc.getPages().forEach((_, i) => ORG.work.push({ s: key, i, r: 0 }));
    } catch (x) { toast(`Could not read ${file.name}`); }
  }
  paintOrg(); $('orgGrid').scrollTop = $('orgGrid').scrollHeight;
});
$('orgOrig').addEventListener('click', async () => {
  const f = ORG.f; if (!f.orig) return;
  if (f.origFile && f.origFile.kind !== 'pdf') { st.files[st.files.indexOf(f)] = f.origFile; paintFiles(); paintEditDoc(); schedule(); loadOrg(f.origFile); toast(`${f.origFile.name} restored to the original`); return; }
  await replaceFile(f, f.orig, true); toast(`${f.name} restored to the original`);
});
async function replaceFile(f, bytes, restore) {   // put the edited (or original) PDF in place of the loaded file
  const doc = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const nf = { name: f.kind === 'pdf' ? f.name : f.name.replace(/\.[^.]+$/, '') + '.pdf', kind: 'pdf', bytes, doc, info: doc.getPages().map(p => { const gm = E.geom(p); return { TW: gm.TW, TH: gm.TH, e: gm.e }; }), colour: pdfColour(doc) };
  if (!restore) { nf.orig = f.orig || f.bytes; nf.origFile = f.origFile || f; }
  st.files[st.files.indexOf(f)] = nf;
  paintFiles(); paintEditDoc(); if (val('sizeMode') === 'custom') prefillWH(); paintSizeHint(); schedule();
  if (!$('org').classList.contains('hide')) { if (restore) loadOrg(nf); else closeOrg(); }
}
$('orgApply').addEventListener('click', async () => {
  const w = ORG.work; if (!w.length) { toast('Keep at least one page.'); return; }
  const same = ORG.f.kind === 'pdf' && w.length === ORG.f.info.length && w.every((p, i) => p.s === 'cur' && p.i === i && !p.r && p.half == null && !p.crop && !p.blank);
  if (same && !ORG.marks) { closeOrg(); return; }
  const f = ORG.f; await replaceFile(f, await buildEdited());
  toast(`${f.name} edited · ${w.length} page${w.length === 1 ? '' : 's'}`);
});
$('orgSave').addEventListener('click', async () => {
  saveFile(`${ORG.f.name.replace(/\.[^.]+$/, '')}-edited.pdf`, await buildEdited());
});
function orgAct(i, a) {
  const w = ORG.work, multi = ORG.sel.size > 1 && ORG.sel.has(i), picks = () => [...ORG.sel].sort((x, y) => x - y);
  if (a === 'splitH' || a === 'splitV') return splitSpreads('reader', multi ? picks() : [i], a === 'splitH' ? 'h' : 'v');
  if (multi && ['rotl', 'rotr', 'del'].includes(a)) return orgBulk(picks(), a);
  if (a === 'left' && i === 0 || a === 'right' && i === w.length - 1) return;
  if (a === 'del' && w.length === 1) { toast('Keep at least one page.'); return; }
  if (a === 'ext') { openExt(i); return; }
  snap();
  if (a === 'left') [w[i - 1], w[i]] = [w[i], w[i - 1]];
  else if (a === 'right') [w[i + 1], w[i]] = [w[i], w[i + 1]];
  else if (a === 'rotl') w[i].r = (w[i].r + 270) % 360;
  else if (a === 'rotr') w[i].r = (w[i].r + 90) % 360;
  else if (a === 'dup') w.splice(i + 1, 0, { ...w[i] });
  else if (a === 'blank') w.splice(i + 1, 0, { blank: visDims(w[i]), r: 0 });
  else if (a === 'del') w.splice(i, 1);
  ORG.sel = new Set();
  paintOrg();
}
// the same action on every selected page at once
function orgBulk(idx, a) {
  const w = ORG.work;
  if (a === 'del') { if (idx.length >= w.length) { toast('Keep at least one page.'); return; } snap(); ORG.work = w.filter((_, k) => !idx.includes(k)); }
  else { snap(); for (const k of idx) w[k].r = (w[k].r + (a === 'rotl' ? 270 : 90)) % 360; }
  ORG.sel = new Set(); paintOrg();
}
let CARD = -1;   // the page whose ⋯ menu is open
function pageItems(p) {
  const it = [['left', '← Move earlier'], ['right', '→ Move later'], ['rotl', '⟲ Rotate left'], ['rotr', '⟳ Rotate right'], ['dup', '⧉ Duplicate page'], ['blank', '＋ Insert blank page after']];
  if (canSplit(p)) it.push(['splitH', '✂ Split left and right'], ['splitV', '✂ Split top and bottom'], ['ext', '⌗ Extract one artwork']);
  it.push(['del', '✕ Remove page']); return it;
}
function cardMenu(btn, i) {
  let pop = $('cardPop');
  if (!pop) {
    pop = document.createElement('div'); pop.id = 'cardPop'; pop.className = 'orgmenu-list cardpop hide'; document.body.appendChild(pop);
    pop.addEventListener('click', e => { const b = e.target.closest('button[data-a]'); if (!b) return; pop.classList.add('hide'); orgAct(CARD, b.dataset.a); });
    document.addEventListener('click', e => { if (!e.target.closest('#cardPop') && !e.target.closest('button.more')) pop.classList.add('hide'); });
  }
  if (!pop.classList.contains('hide') && CARD === i) { pop.classList.add('hide'); return; }
  CARD = i; const p = ORG.work[i];
  pop.innerHTML = pageItems(p).map(([a, t]) => `<button type="button" data-a="${a}">${t}</button>`).join('');
  pop.classList.remove('hide');
  const r = btn.getBoundingClientRect();
  pop.style.left = Math.max(8, Math.min(r.right - 250, innerWidth - 262)) + 'px';
  pop.style.top = Math.min(r.bottom + 4, innerHeight - pop.offsetHeight - 8) + 'px';
}
$('orgGrid').addEventListener('click', e => { const b = e.target.closest('button[data-a="menu"]'); if (b) cardMenu(b, +b.closest('.pgc').dataset.i); });
$('orgGrid').addEventListener('click', e => {
  const c = e.target.closest('.pgc'); if (!c || e.target.closest('button')) return;
  const i = +c.dataset.i;
  if (e.shiftKey && ORG.anchor >= 0) { const a = Math.min(ORG.anchor, i), b = Math.max(ORG.anchor, i); ORG.sel = new Set(Array.from({ length: b - a + 1 }, (_, k) => a + k)); }
  else if (e.ctrlKey || e.metaKey) { ORG.sel.has(i) ? ORG.sel.delete(i) : ORG.sel.add(i); ORG.anchor = i; }
  else { ORG.sel = new Set([i]); ORG.anchor = i; }
  $('orgGrid').querySelectorAll('.pgc').forEach(x => x.classList.toggle('sel', ORG.sel.has(+x.dataset.i)));
  $('orgSub').textContent = orgSubTxt();
});
$('orgGrid').addEventListener('dblclick', e => { const c = e.target.closest('.pgc'); if (c && !e.target.closest('button')) openFull(+c.dataset.i); });
$('orgGrid').addEventListener('dragstart', e => { const c = e.target.closest('.pgc'); if (!c) return; ORG.dragFrom = +c.dataset.i; c.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', c.dataset.i); } catch (x) {} });
$('orgGrid').addEventListener('dragend', () => { document.querySelectorAll('.pgc').forEach(c => c.classList.remove('drag', 'over')); });
$('orgGrid').addEventListener('dragover', e => { const c = e.target.closest('.pgc'); if (!c) return; e.preventDefault(); e.stopPropagation(); document.querySelectorAll('.pgc.over').forEach(x => x !== c && x.classList.remove('over')); c.classList.add('over'); });
$('orgGrid').addEventListener('drop', e => { const c = e.target.closest('.pgc'); if (!c) return; e.preventDefault(); e.stopPropagation();
  const from = ORG.dragFrom, to = +c.dataset.i; if (from < 0 || from === to) return; snap();
  const [k] = ORG.work.splice(from, 1); ORG.work.splice(to, 0, k); ORG.dragFrom = -1; paintOrg(); });
document.addEventListener('keydown', e => { if ($('org').classList.contains('hide')) return; if (e.key === 'Escape') { if (!$('ext').classList.contains('hide')) closeExt(); else closeOrg(); return; } if (!$('ext').classList.contains('hide')) return; if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); $('orgUndo').click(); } });


/* ---------- Extract artwork: pick one piece out of a sheet of repeated artwork ---------- */
const EX = { i: -1, rot: 0, Vw: 0, Vh: 0, boxes: [], sel: -1, c: null, drag: null };
const inch = (fr, d) => E.uq(fr * d / IN);
async function openExt(i) {
  const p = ORG.work[i], pg = await (await pjs(orgSrc(p.s))).getPage(p.i + 1);
  EX.i = i; EX.rot = (pg.rotate + p.r) % 360;
  const v = pg.getViewport({ scale: 1, rotation: EX.rot }); EX.Vw = v.width; EX.Vh = v.height;
  $('ext').classList.remove('hide');
  const wrap = $('extWrap'), maxW = (wrap.clientWidth || 800) - 32, maxH = (wrap.clientHeight || 640) - 32, ar = EX.Vw / EX.Vh;
  const dw = Math.min(maxW, maxH * ar), dh = dw / ar;
  EX.c = await renderRot(pg, EX.rot, Math.max(dw, dh));
  const cv = $('extCanvas'); cv.width = EX.c.width; cv.height = EX.c.height; cv.getContext('2d').drawImage(EX.c, 0, 0);
  $('extStage').style.width = cv.width + 'px'; $('extStage').style.height = cv.height + 'px';
  $('extSub').textContent = `${p.s === 'cur' ? 'Page ' + (p.i + 1) : orgSrc(p.s).name + ' p' + (p.i + 1)} · ${E.un(EX.Vw / IN)} × ${E.uq(EX.Vh / IN)} · click a piece, or drag a box around the artwork you want`;
  await autoDetect(pg);
}
async function autoDetect(pg) {   // pieces separated by white gutters
  pg = pg || await (await pjs(orgSrc(ORG.work[EX.i].s))).getPage(ORG.work[EX.i].i + 1);
  const c = await renderRot(pg, EX.rot, 1400), w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data;
  const ink = new Uint8Array(w * h); for (let k = 0, j = 0; k < d.length; k += 4, j++) ink[j] = (d[k] < 245 || d[k + 1] < 245 || d[k + 2] < 245) ? 1 : 0;
  const colN = new Float64Array(w), rowN = new Float64Array(h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (ink[y * w + x]) { colN[x]++; rowN[y]++; }
  for (let x = 0; x < w; x++) colN[x] /= h; for (let y = 0; y < h; y++) rowN[y] /= w;
  const ext = pr => { const len = pr.length; let a = 0, b = len - 1; while (a < len && pr[a] < 0.08) a++; while (b > a && pr[b] < 0.08) b--; return b - a < len * 0.03 ? null : [a, b + 1]; };
  const ex = ext(colN), ey = ext(rowN), boxes = [];
  let X = null, Y = null, how = '';
  if (ex && ey) {
    // 1) trim marks in the margins: thin lines that point at the cut lines
    const marks = (vert) => {   // vert: vertical marks above/below the artwork give the x cuts
      const out = [], L = vert ? w : h, strips = vert ? [[0, ey[0]], [ey[1], h]] : [[0, ex[0]], [ex[1], w]];
      for (const [s0, s1] of strips) { const sh = s1 - s0; if (sh < 6) continue; const cnt = new Uint16Array(L);
        for (let t = s0; t < s1; t++) for (let q = 0; q < L; q++) if (vert ? ink[t * w + q] : ink[q * w + t]) cnt[q]++;
        const runs = []; let st = -1; for (let q = 0; q <= L; q++) { const on = q < L && cnt[q] >= sh * 0.35; if (on && st < 0) st = q; if (!on && st >= 0) { if (q - st <= 4) runs.push((st + q - 1) / 2); st = -1; } }
        if (runs.length > out.length) out.splice(0, out.length, ...runs); }
      return out;
    };
    const cutsToSpans = c => { if (c.length < 2) return null; const d = c.slice(1).map((v, k) => v - c[k]);
      const alt = d.length >= 3 && d.every((v, k) => Math.abs(v - d[k % 2]) < 3) && Math.abs(d[0] - d[1]) > 3;
      if (alt) { const sp = []; const o = d[0] > d[1] ? 0 : 1; for (let k = o; k + 1 < c.length; k += 2) sp.push([c[k], c[k + 1]]); return sp; }
      if (d.every(v => Math.abs(v - d[0]) < 3)) return d.map((v, k) => [c[k], c[k + 1]]);
      if (c.length === 2) return [[c[0], c[1]]]; return null; };
    const sx = cutsToSpans(marks(true)), sy = cutsToSpans(marks(false));
    if (sx && sy && sx.length * sy.length > 1) { how = 'from the trim marks'; for (const [y0, y1] of sy) for (const [x0, x1] of sx) boxes.push([x0 / w, y0 / h, x1 / w, y1 / h]); X = { n: sx.length }; Y = { n: sy.length }; }
    else {
      // 2) the shift at which the artwork matches itself
      const k = 420 / Math.max(ex[1] - ex[0], ey[1] - ey[0]), gw = Math.max(8, Math.round((ex[1] - ex[0]) * k)), gh = Math.max(8, Math.round((ey[1] - ey[0]) * k));
      const sm = document.createElement('canvas'); sm.width = gw; sm.height = gh; sm.getContext('2d').drawImage(c, ex[0], ey[0], ex[1] - ex[0], ey[1] - ey[0], 0, 0, gw, gh);
      const px = sm.getContext('2d').getImageData(0, 0, gw, gh).data, g = new Float32Array(gw * gh); for (let q = 0; q < g.length; q++) g[q] = (px[q * 4] + px[q * 4 + 1] + px[q * 4 + 2]) / 3;
      const period = (vert) => { const N = vert ? gw : gh, M = vert ? gh : gw, m = new Float64Array(N);
        for (let Ls = 1; Ls <= N * 0.7; Ls++) { let d = 0; for (let a = 0; a < M; a++) for (let b = 0; b + Ls < N; b++) d += vert ? Math.abs(g[a * gw + b] - g[a * gw + b + Ls]) : Math.abs(g[b * gw + a] - g[(b + Ls) * gw + a]); m[Ls] = d / (M * (N - Ls)); }
        const vals = Array.from(m.slice(1, Math.floor(N * 0.7))).sort((p, q) => p - q), med = vals[vals.length >> 1] || 0; if (med < 0.5) return 0;
        let L0 = 1; while (L0 < N * 0.7 && m[L0] < med * 0.6) L0++;
        for (let Ls = L0 + 1; Ls < N * 0.7 - 1; Ls++) if (m[Ls] < med * 0.4) { let bi = Ls; while (Ls < N * 0.7 && m[Ls] < med * 0.4) { if (m[Ls] < m[bi]) bi = Ls; Ls++; } return bi / k; }   // the deepest point of the first dip, in full-size pixels
        return 0; };
      const mk = (pr, e, P) => { const n0 = e[1] - e[0], n = P ? Math.round(n0 / P) : 1; if (n < 2) return { a: e[0], n: 1, P: n0, pw: n0 };
        // refine the repeat on the full-size profile, then gap = n × repeat − extent (the extent starts and ends on artwork)
        let bestL = P, bestD = Infinity; for (let L = P - 2 / k; L <= P + 2 / k; L += 0.25) { let d = 0, t = 0; for (let q = e[0]; q + L < e[1]; q++) { d += Math.abs(pr[q] - pr[Math.round(q + L)]); t++; } d /= t; if (d < bestD) { bestD = d; bestL = L; } }
        let gap = n * bestL - n0; if (gap < 0 || gap > bestL * 0.45) gap = 0;
        let R = (n0 + gap) / n;
        // where there are real white gaps, measure them at every boundary and use the average
        const gs = []; for (let r = 1; r < n; r++) { const c0 = e[0] + r * R - gap / 2, win = R * 0.15; let bestRun = null;
          for (let q = Math.round(c0 - win), st = -1; q <= c0 + win + 1; q++) { const blank = q < e[1] && pr[q] < 0.002; if (blank && st < 0) st = q; if (!blank && st >= 0) { const mid = (st + q) / 2; if (!bestRun || Math.abs(mid - c0) < Math.abs(bestRun.mid - c0)) bestRun = { len: q - st, mid }; st = -1; } }
          if (!bestRun) break; gs.push(bestRun.len); }
        if (gs.length === n - 1 && Math.max(...gs) - Math.min(...gs) <= 3) { gap = gs.reduce((x, y) => x + y, 0) / gs.length; R = (n0 + gap) / n; }
        return { a: e[0], n, P: R, pw: R - gap }; };
      X = mk(colN, ex, period(true)); Y = mk(rowN, ey, period(false)); how = 'from the repeated artwork';
      for (let r = 0; r < Y.n; r++) for (let cc = 0; cc < X.n; cc++) {
        const x0 = Math.round(X.a + cc * X.P), y0 = Math.round(Y.a + r * Y.P), x1 = Math.min(w, Math.round(x0 + X.pw)), y1 = Math.min(h, Math.round(y0 + Y.pw));
        let n = 0; for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) n += ink[y * w + x];
        if (n * 4 > (x1 - x0) * (y1 - y0) * 0.01) boxes.push([x0 / w, y0 / h, x1 / w, y1 / h]); }
    }
  }
  const snapF = (v, D) => { const i = v * D / IN, s16 = Math.round(i * 16) / 16; return Math.abs(i - s16) < 0.03 ? s16 * IN / D : v; };
  for (const q of boxes) { const cw = snapF(q[2] - q[0], EX.Vw), ch = snapF(q[3] - q[1], EX.Vh), cx = (q[0] + q[2]) / 2, cy = (q[1] + q[3]) / 2; q[0] = cx - cw / 2; q[2] = cx + cw / 2; q[1] = cy - ch / 2; q[3] = cy + ch / 2; }
  const cols = X ? Array(X.n) : [], rows = Y ? Array(Y.n) : [];
  EX.boxes = boxes; EX.sel = boxes.length ? 0 : -1;
  if (boxes.length) { $('gCols').value = cols.length; $('gRows').value = rows.length;
    const gap = (q, i, D) => { if (q.length < 2) return 0; const v = (q[1][i] - q[0][i + 2]) * D / IN, s16 = Math.round(v * 16) / 16; return E.un(Math.abs(v - s16) < 0.02 ? s16 : Math.round(v * 100) / 100); };
    $('gGx').value = Math.max(0, gap(boxes.filter(q => q[1] === boxes[0][1]), 0, EX.Vw)); $('gGy').value = Math.max(0, gap(boxes.filter(q => q[0] === boxes[0][0]), 1, EX.Vh)); }
  const sz = boxes.length ? `${inch(boxes[0][2] - boxes[0][0], EX.Vw)} × ${inch(boxes[0][3] - boxes[0][1], EX.Vh)}` : '';
  $('extFound').textContent = boxes.length > 1 ? `Found ${boxes.length} pieces (${cols.length} across × ${rows.length} down) ${how}, about ${sz} each.`
    : boxes.length === 1 ? `Found 1 piece, about ${sz}. If the pieces touch each other, use the grid or draw a box.` : 'No separate pieces found. Use the grid, or drag a box around the artwork.';
  paintExt();
}
function applyGrid() {   // divide the inked area (or the page) evenly into columns × rows with the gaps given
  const C = Math.max(1, +$('gCols').value || 1), R = Math.max(1, +$('gRows').value || 1), gx = (+$('gGx').value || 0) * IN / EX.Vw, gy = (+$('gGy').value || 0) * IN / EX.Vh;
  const b = EX.boxes.length ? EX.boxes.reduce((m, q) => [Math.min(m[0], q[0]), Math.min(m[1], q[1]), Math.max(m[2], q[2]), Math.max(m[3], q[3])], [1, 1, 0, 0]) : [0, 0, 1, 1];
  const cw = (b[2] - b[0] - gx * (C - 1)) / C, ch = (b[3] - b[1] - gy * (R - 1)) / R; if (cw <= 0 || ch <= 0) { toast('The gaps are too big for that grid.'); return; }
  EX.boxes = []; for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { const x = b[0] + c * (cw + gx), y = b[1] + r * (ch + gy); EX.boxes.push([x, y, x + cw, y + ch]); }
  EX.sel = 0; $('extFound').textContent = `Grid: ${C} × ${R} = ${C * R} pieces, ${inch(cw, EX.Vw)} × ${inch(ch, EX.Vh)} each.`; paintExt();
}
function paintExt() {
  $('extBoxes').innerHTML = EX.boxes.map((b, k) => `<div class="exb${k === EX.sel ? ' on' : ''}" data-k="${k}" style="left:${b[0] * 100}%;top:${b[1] * 100}%;width:${(b[2] - b[0]) * 100}%;height:${(b[3] - b[1]) * 100}%"><span>${k + 1}</span></div>`).join('');
  const b = EX.boxes[EX.sel], on = !!b;
  ['exX', 'exY', 'exW', 'exH'].forEach(id => $(id).disabled = !on);
  if (on) { $('exX').value = inch(b[0], EX.Vw); $('exY').value = inch(b[1], EX.Vh); $('exW').value = inch(b[2] - b[0], EX.Vw); $('exH').value = inch(b[3] - b[1], EX.Vh); }
  $('exReplace').disabled = $('exAdd').disabled = !on; $('exAll').disabled = EX.boxes.length < 2;
  $('exAll').textContent = EX.boxes.length > 1 ? `Every piece as its own page (${EX.boxes.length})` : 'Every piece as its own page';
}
function boxFromFields() { const b = EX.boxes[EX.sel]; if (!b) return;
  const x = +$('exX').value * IN / EX.Vw, y = +$('exY').value * IN / EX.Vh, w = +$('exW').value * IN / EX.Vw, h = +$('exH').value * IN / EX.Vh;
  if (!(w > 0 && h > 0)) return; EX.boxes[EX.sel] = [Math.max(0, x), Math.max(0, y), Math.min(1, x + w), Math.min(1, y + h)]; paintExt(); }
['exX', 'exY', 'exW', 'exH'].forEach(id => $(id).addEventListener('change', boxFromFields));
function piece(b) { const p = ORG.work[EX.i]; return { s: p.s, i: p.i, r: p.r, crop: b.slice(), cr: p.r, bleed: $('exBleed').checked ? 9 : 0 }; }
function closeExt() { $('ext').classList.add('hide'); }
$('exCancel').addEventListener('click', closeExt);
$('exDetect').addEventListener('click', () => autoDetect());
$('exGrid').addEventListener('click', applyGrid);
$('exReplace').addEventListener('click', () => { snap(); ORG.work[EX.i] = piece(EX.boxes[EX.sel]); closeExt(); paintOrg(); toast('Page replaced by the extracted artwork'); });
$('exAdd').addEventListener('click', () => { snap(); ORG.work.splice(EX.i + 1, 0, piece(EX.boxes[EX.sel])); closeExt(); paintOrg(); toast('Extracted artwork added after the page'); });
$('exAll').addEventListener('click', () => { snap(); const n = EX.boxes.length; ORG.work.splice(EX.i, 1, ...EX.boxes.map(piece)); closeExt(); paintOrg(); toast(`${n} pieces extracted, one per page`); });
const stagePt = e => { const r = $('extStage').getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; };
$('extStage').addEventListener('pointerdown', e => {
  const hit = e.target.closest('.exb'); if (hit) { EX.sel = +hit.dataset.k; paintExt(); return; }
  EX.drag = stagePt(e); $('extStage').setPointerCapture(e.pointerId);
  $('extDraw').classList.remove('hide'); Object.assign($('extDraw').style, { left: EX.drag[0] * 100 + '%', top: EX.drag[1] * 100 + '%', width: 0, height: 0 });
});
$('extStage').addEventListener('pointermove', e => { if (!EX.drag) return; const [x, y] = stagePt(e), a = EX.drag;
  Object.assign($('extDraw').style, { left: Math.min(a[0], x) * 100 + '%', top: Math.min(a[1], y) * 100 + '%', width: Math.abs(x - a[0]) * 100 + '%', height: Math.abs(y - a[1]) * 100 + '%' }); });
$('extStage').addEventListener('pointerup', e => { if (!EX.drag) return; const [x, y] = stagePt(e), a = EX.drag; EX.drag = null; $('extDraw').classList.add('hide');
  if (Math.abs(x - a[0]) < 0.01 || Math.abs(y - a[1]) < 0.01) return;
  EX.boxes.push([Math.min(a[0], x), Math.min(a[1], y), Math.max(a[0], x), Math.max(a[1], y)]); EX.sel = EX.boxes.length - 1;
  $('extFound').textContent = 'Your box is selected. Fine-tune it with the inch fields.'; paintExt(); });

/* ---------- details panel ---------- */
function toggleDetails(force) {
  const d = $('details'), open = force !== undefined ? force : d.classList.contains('closed');
  d.classList.toggle('closed', !open); $('infoT').setAttribute('aria-pressed', open);
  store.set('p3i.details2', open);
}
$('dClose').addEventListener('click', () => toggleDetails(false));
$('infoT').addEventListener('click', () => toggleDetails());
toggleDetails(store.get('p3i.details2') === true);

/* collapsible option sections (remembered) */
{
  const closed = store.get('p3i.closed') || [];
  document.querySelectorAll('.ticket .sec').forEach((sec, i) => {
    const h = sec.querySelector('h2'); h.tabIndex = 0; h.setAttribute('role', 'button');
    if (closed.includes(i) && sec.id !== 'secPaper') sec.classList.add('closed');
    h.setAttribute('aria-expanded', !sec.classList.contains('closed'));
    const t = () => { sec.classList.toggle('closed'); h.setAttribute('aria-expanded', !sec.classList.contains('closed'));
      store.set('p3i.closed', [...document.querySelectorAll('.ticket .sec')].map((x, k) => x.classList.contains('closed') ? k : -1).filter(k => k >= 0)); };
    h.addEventListener('click', t); h.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); t(); } });
  });
}


/* ---------- numbering (NCR + tickets): drag the number anywhere on the form or ticket in the preview ---------- */
function numOpts() {
  return val('numOn') ? { on: true, start: Math.round(val('numStart')), prefix: $('numPrefix').value, digits: Math.round(val('numDigits')), font: val('numFont') || 'helvB',
    size: val('numSize') || 14, x: val('numX') * IN, y: val('numY') * IN, color: unhex(val('numColor')).map(v => v / 255) } : { on: false };
}
function perfLines(TW, TH) {   // perforation positions typed in inches, kept inside the ticket
  const parse = (s, L) => String(s || '').split(/[,;\s]+/).map(Number).filter(v => v > 0).map(v => v * IN).filter(v => v < L - 1);
  const out = [], v = parse(val('perfV'), TW), h = parse(val('perfH'), TH);
  if (v.length) out.push({ axis: 'w', pos: v, kind: 'perf' }); if (h.length) out.push({ axis: 'h', pos: h, kind: 'perf' });
  return out.length ? out : null;
}
// Label borders on the preview, and dragging the artwork or free text inside a label
function circleClip(cx, cy, r) {   // a clipping path shaped as a circle (round labels)
  const k = 0.5523 * r;
  return [PDFLib.moveTo(cx + r, cy),
    PDFLib.appendBezierCurve(cx + r, cy + k, cx + k, cy + r, cx, cy + r), PDFLib.appendBezierCurve(cx - k, cy + r, cx - r, cy + k, cx - r, cy),
    PDFLib.appendBezierCurve(cx - r, cy - k, cx - k, cy - r, cx, cy - r), PDFLib.appendBezierCurve(cx + k, cy - r, cx + r, cy - k, cx + r, cy),
    PDFLib.closePath(), PDFLib.clip(), PDFLib.endPath()];
}
function labelGeo() {
  const r = st.res; if (!r || !r.mail || r.mail.type !== 'labels' || !r.mail.T) return null;
  const T = r.mail.T, cells = [];
  for (let rr = 0; rr < T.rows; rr++) for (let c = 0; c < T.cols; c++) cells.push({ x: T.side + c * T.hp, y: T.top + rr * T.vp, w: T.w, h: T.h, round: T.round, c, rr, i: rr * T.cols + c });
  return { T, cells };
}
function paintGuides() {
  if (le) paintLabelEd();
  document.querySelectorAll('.lguide').forEach(g => g.remove());
  const geo = labelGeo(); if (!geo || !ART.guide) return;
  const cvs = scrollMode ? [...document.querySelectorAll('#slist .sitem canvas')] : [$('cv')];
  for (const cv of cvs) { if (!cv || cv.classList.contains('hide') || !cv.width) continue;
    let wrap = cv.parentElement; if (!wrap.classList.contains('cwrap')) { wrap = document.createElement('div'); wrap.className = 'cwrap'; cv.before(wrap); wrap.appendChild(cv); }
    const { T, cells } = geo, NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'lguide'); svg.setAttribute('viewBox', `0 0 ${T.pw} ${T.ph}`); svg.setAttribute('preserveAspectRatio', 'none');
    svg.innerHTML = cells.map(k => { const on = k.i === ART.sel, col = on ? '#D85A30' : '#378ADD', sw = on ? 2.2 : 1.2, dash = on ? '' : ' stroke-dasharray="4 3"';
      return k.round
        ? `<circle cx="${k.x + k.w / 2}" cy="${k.y + k.h / 2}" r="${k.w / 2}" fill="none" stroke="${col}" stroke-width="${sw}"${dash}/>`
        : `<rect x="${k.x}" y="${k.y}" width="${k.w}" height="${k.h}" fill="none" stroke="${col}" stroke-width="${sw}"${dash}/>`; }).join('');
    wrap.appendChild(svg);
  }
}
let guideRaf = 0;
const queueGuides = () => { cancelAnimationFrame(guideRaf); guideRaf = requestAnimationFrame(paintGuides); };
new MutationObserver(muts => { if (muts.some(m => [...m.addedNodes].some(n => n.nodeType === 1 && (n.matches('canvas, .sitem') || n.querySelector && n.querySelector('canvas'))))) queueGuides(); })
  .observe($('view'), { childList: true, subtree: true });
let artDrag = null;
function labelDragStart(e) {   // press inside a label on the preview: drag its artwork or free text
  const geo = labelGeo(); if (!geo) return false;
  const at = sheetAt(e); if (!at || !at.cv) return false;
  const R = at.cv.getBoundingClientRect(), sc = R.width / geo.T.pw;
  const px = (e.clientX - R.left) / sc, py = (e.clientY - R.top) / sc;
  const k = geo.cells.find(k => px >= k.x && px <= k.x + k.w && py >= k.y && py <= k.y + k.h); if (!k) return false;
  e.preventDefault();
  const what = $('dragWhat').value, A = cellArt(k.i), F = freeAt(k.i);
  ART.sel = k.i; saveArt(); paintArt(); paintFree(); queueGuides();
  artDrag = { what, sc, x0: e.clientX, y0: e.clientY, k: k.i, ax: A.ax, ay: A.ay, fx: F.x == null ? geo.T.w / IN / 2 : F.x, fy: F.y == null ? geo.T.h / IN / 2 : F.y };
  $('view').setPointerCapture(e.pointerId); return true;
}
function labelDragMove(e) {
  const d = artDrag, dx = (e.clientX - d.x0) / d.sc / IN, dy = (e.clientY - d.y0) / d.sc / IN;
  if (d.what === 'art') { const ax = Math.round((d.ax + dx) * 100) / 100, ay = Math.round((d.ay + dy) * 100) / 100; setCellArt(d.k, { ax, ay }); setVal('artX', ax); setVal('artY', ay); }
  else { const x = Math.max(0, Math.round((d.fx + dx) * 100) / 100), y = Math.max(0, Math.round((d.fy + dy) * 100) / 100); setCellFree(d.k, { x, y }); setVal('freeX', x); setVal('freeY', y); }
}
function labelDragEnd() {
  if (!artDrag) return false;
  artDrag = null; saveArt(); saveFree(); paintArt(); paintFree(); schedule(); return true;
}
function saveArt() { store.set('p3i.mart', ART); }
function freeAt(k) { return cellFree(k) || { x: MG.free.x ?? null, y: MG.free.y ?? null }; }   // a label's own text position (blank = centred)
function paintArt() {
  const A = cellArt(ART.sel), sel = ART.sel + 1;
  $('artX').value = A.ax; $('artY').value = A.ay; $('dragWhat').value = ART.drag; $('guideOn').checked = !!ART.guide;
  $('artSum').textContent = `Label ${sel}: ${(A.sw ?? 1) !== 1 || (A.sh ?? 1) !== 1 ? 'Resized' : ''}${!A.ax && !A.ay ? '' : ' Moved'}`.trim() || 'Label ' + sel + ': Default';
  const sel2 = $('labelSel'); if (sel2) sel2.textContent = `Selected: label ${sel}. Click a label on the preview to choose another.`;
}
for (const k of ['artX', 'artY']) $(k).addEventListener('input', () => {
  const v = +$(k).value || 0;
  if (k === 'artX') setCellArt(ART.sel, { ax: v }); else setCellArt(ART.sel, { ay: v });
  saveArt(); paintArt(); schedule(); });
$('dragWhat').addEventListener('change', () => { ART.drag = $('dragWhat').value; saveArt(); });
$('artReset').addEventListener('click', () => { setCellArt(ART.sel, { ax: 0, ay: 0, sw: 1, sh: 1 }); saveArt(); paintArt(); queueGuides(); schedule(); });
$('artAll').addEventListener('click', () => { const A = cellArt(ART.sel), F = freeAt(ART.sel);
  const n = labelCount(); for (let i = 0; i < n; i++) { ART.cells[i] = { ...A }; setCellFree(i, { x: F.x, y: F.y }); }
  saveArt(); saveFree(); paintArt(); paintFree(); if (!le) schedule(); });
function labelCount() { const sp = mailSpec(); return sp && sp.T ? sp.T.cols * sp.T.rows : 1; }
// Single-label editor: double-click a label on the preview to move and resize its artwork and text on their own.
// The editor draws the artwork itself, so it does not rebuild the sheet while you work; the sheet is rebuilt once, on Done.
let le = null;   // { k: label index, page, together, dirty, keep }
let leSrc = null, leImg = null, leImgFor = null;   // the artwork of the current build, and its picture for the editor
const leTargets = () => le.together ? Array.from({ length: labelCount() }, (_, i) => i) : [le.k];
async function leLoad() {
  const s0 = leSrc; if (!s0 || leImgFor === s0) return; leImgFor = s0; leImg = null;
  try {
    let c;
    if (s0.f.kind === 'pdf') {
      const d = await pdfjsLib.getDocument({ data: s0.f.bytes.slice(0), isEvalSupported: false }).promise;
      const p = await d.getPage(s0.i + 1), v0 = p.getViewport({ scale: 1 }), vp = p.getViewport({ scale: 700 / Math.max(v0.width, v0.height) });
      c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
      const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height);
      await p.render({ canvasContext: cx, viewport: vp }).promise; d.destroy();
    } else { const bm = s0.f.bmp, k = Math.min(1, 800 / Math.max(bm.width, bm.height)); c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bm.width * k)); c.height = Math.max(1, Math.round(bm.height * k)); c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height); }
    leImg = { c, w: c.width, h: c.height };
  } catch (err) { leImg = null; }
  paintLabelEd();
}
function openLabelEd(k, page) { le = { k, page, together: false, dirty: false, keep: false }; $('leAll').checked = false; $('leKeep').checked = false; $('leWhat').value = $('dragWhat').value; $('labelEd').classList.remove('hide'); paintLabelEd(); leLoad(); }
function closeLabelEd() {
  const dirty = le && le.dirty; le = null; $('labelEd').classList.add('hide');
  if (dirty) { setZoom('fit'); schedule(); }   // the sheet is rebuilt once, then shown whole (zoomed to fit)
}
// the artwork box of one label, in label inches: its centre, and its width and height
function leBox(T, A) {
  const W = T.w / IN, a = leImg ? leImg.w / leImg.h : 1, dw0 = a >= 1 ? W : W * a, dh0 = a >= 1 ? W / a : W;
  return { cx: W / 2 + A.ax, cy: W / 2 + A.ay, w: dw0 * (A.sw ?? 1), h: dh0 * (A.sh ?? 1) };
}
// Fill the circle: the artwork is scaled (same proportions) until it covers the whole label, and centred
function leFill() {
  const geo = labelGeo(); if (!geo || !leImg) return; const W = geo.T.w / IN, a = leImg.w / leImg.h;
  const dw0 = a >= 1 ? W : W * a, dh0 = a >= 1 ? W / a : W, k = Math.min(5, Math.max(W / dw0, W / dh0));
  const sw = Math.round(k * 1000) / 1000;
  leTargets().forEach(i => setCellArt(i, { sw, sh: sw, ax: 0, ay: 0 }));
  le.dirty = true; saveArt(); paintArt(); paintLabelEd();
}
function paintLabelEd() {
  if (!le) return; const geo = labelGeo(); const cell = geo && geo.cells.find(x => x.i === le.k);
  if (!cell) { closeLabelEd(); return; }
  const T = geo.T, c = $('leCv'), g = c.getContext('2d'), N = c.width, A = cellArt(le.k), pxIn = N / (T.w / IN), W = T.w / IN;
  $('leTitle').textContent = `Label ${le.k + 1}`; $('leWhat').value = $('dragWhat').value === 'free' ? 'free' : 'art';
  g.clearRect(0, 0, N, N); g.fillStyle = '#fff'; g.fillRect(0, 0, N, N);
  const shape = () => { g.beginPath(); if (T.round) g.arc(N / 2, N / 2, N / 2, 0, Math.PI * 2); else g.rect(0, 0, N, N); };
  const B = leBox(T, A), bx = (B.cx - B.w / 2) * pxIn, by = (B.cy - B.h / 2) * pxIn, bw = B.w * pxIn, bh = B.h * pxIn;
  // the artwork, cut at the label edge (the circle on round labels)
  if (leImg) { g.save(); shape(); g.clip(); g.drawImage(leImg.c, bx, by, bw, bh); g.restore(); }
  // the free text, where it will print
  if (MG.free.on && MG.free.text.trim()) { const F = freeAt(le.k), fs = (+MG.free.size || 11) / 72 * pxIn, lines = MG.free.text.trim().split('\n');
    g.font = `${fs}px Arial, Helvetica, sans-serif`; g.fillStyle = '#000'; g.textBaseline = 'top';
    const lh = fs * 1.15, auto = F.x == null || F.x === '' || F.y == null || F.y === '';
    const widest = Math.max(...lines.map(t => g.measureText(t).width));
    const x0 = auto ? N / 2 - widest / 2 : F.x * pxIn, y0 = auto ? N / 2 - lines.length * lh / 2 : F.y * pxIn;
    lines.forEach((t, i) => g.fillText(t, x0, y0 + i * lh)); }
  g.save(); g.setLineDash([6, 4]); g.strokeStyle = '#D85A30'; g.lineWidth = 2; shape(); g.stroke(); g.restore();
  if (leImg && $('leWhat').value === 'art') {   // the artwork frame with its four corner handles
    g.save(); g.setLineDash([4, 3]); g.strokeStyle = '#1b6fd6'; g.lineWidth = 1.5; g.strokeRect(bx, by, bw, bh); g.restore();
    g.fillStyle = '#1b6fd6'; for (const [x, y] of [[bx, by], [bx + bw, by], [bx, by + bh], [bx + bw, by + bh]]) g.fillRect(x - 6, y - 6, 12, 12);
  }
}
const lePt = e => { const r = $('leCv').getBoundingClientRect(), N = $('leCv').width; return [(e.clientX - r.left) / r.width * N, (e.clientY - r.top) / r.height * N]; };
let leDrag = null;
$('leCv').addEventListener('pointerdown', e => {
  if (!le) return; const geo = labelGeo(); if (!geo) return; const N = $('leCv').width, [px, py] = lePt(e), pxIn = N / (geo.T.w / IN);
  e.preventDefault(); $('leCv').setPointerCapture(e.pointerId);
  const what = $('leWhat').value, A = cellArt(le.k), F = freeAt(le.k);
  if (what === 'art' && leImg) {
    const B = leBox(geo.T, A), bx = (B.cx - B.w / 2) * pxIn, by = (B.cy - B.h / 2) * pxIn, bw = B.w * pxIn, bh = B.h * pxIn;
    const corner = [[bx, by], [bx + bw, by], [bx, by + bh], [bx + bw, by + bh]].some(([x, y]) => Math.abs(px - x) <= 12 && Math.abs(py - y) <= 12);
    if (corner) { leDrag = { mode: 'size', cx: N / 2 + A.ax * pxIn, cy: N / 2 + A.ay * pxIn, pxIn, w0: B.w, h0: B.h, sw0: A.sw ?? 1, sh0: A.sh ?? 1, N }; return; }
  }
  leDrag = { mode: what, x0: px, y0: py, pxIn, ax: A.ax, ay: A.ay, fx: F.x == null ? geo.T.w / IN / 2 : F.x, fy: F.y == null ? geo.T.h / IN / 2 : F.y };
});
$('leCv').addEventListener('pointermove', e => {
  if (!leDrag || !le) return; const [px, py] = lePt(e), d = leDrag;
  if (d.mode === 'size') {   // the frame keeps its centre; its corners follow the pointer
    const hw = Math.max(1, Math.abs(px - d.cx)) / d.pxIn * 2, hh = Math.max(1, Math.abs(py - d.cy)) / d.pxIn * 2;
    let sw = hw / d.w0 * d.sw0, sh = hh / d.h0 * d.sh0;
    if (le.keep) { const k = sw / d.sw0; sw = d.sw0 * k; sh = d.sh0 * k; }
    sw = Math.round(Math.min(5, Math.max(0.1, sw)) * 100) / 100; sh = Math.round(Math.min(5, Math.max(0.1, sh)) * 100) / 100;
    leTargets().forEach(i => setCellArt(i, { sw, sh }));
  }
  else if (d.mode === 'art') { const ax = Math.round((d.ax + (px - d.x0) / d.pxIn) * 100) / 100, ay = Math.round((d.ay + (py - d.y0) / d.pxIn) * 100) / 100; leTargets().forEach(i => setCellArt(i, { ax, ay })); }
  else { const x = Math.max(0, Math.round((d.fx + (px - d.x0) / d.pxIn) * 100) / 100), y = Math.max(0, Math.round((d.fy + (py - d.y0) / d.pxIn) * 100) / 100); leTargets().forEach(i => setCellFree(i, { x, y })); }
  le.dirty = true; saveArt(); saveFree(); paintArt(); paintFree(); paintLabelEd();
});
const leUp = () => { if (!leDrag) return; leDrag = null; saveArt(); saveFree(); };
$('leCv').addEventListener('pointerup', leUp); $('leCv').addEventListener('pointercancel', leUp);
$('leWhat').addEventListener('change', () => { $('dragWhat').value = $('leWhat').value; ART.drag = $('leWhat').value; saveArt(); });
$('leKeep').addEventListener('change', () => { if (le) le.keep = $('leKeep').checked; });
$('leAll').addEventListener('change', () => { if (le) le.together = $('leAll').checked; });
$('leApply').addEventListener('click', () => {
  ART.sel = le.k; $('artAll').click(); le.dirty = true; paintLabelEd();
  const b = $('leApply'), n = labelCount(); b.textContent = `Copied to all ${n} labels`; clearTimeout(b._t); b._t = setTimeout(() => { b.textContent = 'Copy to all labels'; }, 1800);
});
$('leFill').addEventListener('click', leFill);
$('leDone').addEventListener('click', closeLabelEd);
$('labelEd').addEventListener('click', e => { if (e.target === $('labelEd')) closeLabelEd(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && le) closeLabelEd(); });
$('view').addEventListener('dblclick', e => {
  const geo = labelGeo(); if (!geo) return; const at = sheetAt(e); if (!at || !at.cv) return;
  const R = at.cv.getBoundingClientRect(), sc = R.width / geo.T.pw, px = (e.clientX - R.left) / sc, py = (e.clientY - R.top) / sc;
  const k = geo.cells.find(k => px >= k.x && px <= k.x + k.w && py >= k.y && py <= k.y + k.h); if (!k) return;
  ART.sel = k.i; saveArt(); paintArt(); paintFree(); openLabelEd(k.i, at.page);
});
$('guideOn').addEventListener('change', () => { ART.guide = $('guideOn').checked; saveArt(); queueGuides(); });

function sheetAt(e) {   // the sheet canvas under the pointer (Single view: the one sheet; Scroll view: the sheet being pointed at)
  if (viewMode === 'book') return null;
  if (scrollMode) { const it = e && e.target && e.target.closest ? e.target.closest('.sitem') : null; return it ? { cv: it.querySelector('canvas'), page: +it.dataset.p } : null; }
  return $('cv').classList.contains('hide') ? null : { cv: $('cv'), page: st.page };
}
function numBoxes(e) {   // every numbered form/ticket on the sheet under the pointer: its top-left corner and axes on screen
  const r = st.res; if (!r || !r.numInfo || !r.numInfo.on || !['ncr', 'tickets'].includes(st.layout)) return null;
  const at = sheetAt(e); if (!at) return null;
  const info = r.pages[at.page - 1], cv = at.cv; if (!info || info.side === 'BACK') return null;
  const R = cv.getBoundingClientRect(), s = R.width / r.SW, N = r.numInfo, txt = (N.prefix || '') + String(N.start).padStart(N.digits || 0, '0');
  const c2 = document.createElement('canvas').getContext('2d'); c2.font = (CSSFONT[N.font] || CSSFONT.helvB).replace('X', '100px');
  const wpt = c2.measureText(txt).width / 100 * N.size;
  const list = info.slots.filter(sl => sl.idx !== undefined && sl.idx !== null).map(sl => {
    const th = ((sl.rot || 0) % 360) * Math.PI / 180, c = Math.round(Math.cos(th)), sn = Math.round(Math.sin(th)), q = sl.r;
    const deg = ((sl.rot || 0) % 360 + 360) % 360, corner = deg === 90 ? [q[0], q[1]] : deg === 180 ? [q[2], q[1]] : deg === 270 ? [q[2], q[3]] : [q[0], q[3]];
    const TW = deg % 180 ? q[3] - q[1] : q[2] - q[0], TH = deg % 180 ? q[2] - q[0] : q[3] - q[1];
    // local u (right) and v (down) in sheet points, then on screen (screen y runs down)
    const toScreen = (u, v) => { const px = corner[0] + u * c + v * sn, py = corner[1] + u * sn - v * c; return [R.left + px * s, R.top + (r.SH - py) * s]; };
    const toLocal = (X, Y) => { const px = (X - R.left) / s - corner[0], py = (r.SH - (Y - R.top) / s) - corner[1]; return [px * c + py * sn, px * sn - py * c]; };
    return { deg, TW, TH, toScreen, toLocal };
  });
  return { s, w: wpt, h: N.size, N, txt, list };
}
function hitNum(e) { const B = numBoxes(e); if (!B) return null; const pad = 6 / B.s, N = B.N;
  const spots = [[N.x, N.y, 1]]; if (N.second) spots.push([N.second.x, N.second.y, 2]);
  for (const f of B.list) { const [u, v] = f.toLocal(e.clientX, e.clientY);
    for (const [x, y, which] of spots) if (u >= x - pad && u <= x + B.w + pad && v >= y - pad && v <= y + B.h + pad) return { B, f, which, x0: x, y0: y, du: u - x, dv: v - y }; }
  return null; }
let numDrag = null;
function ghostAt(B, f, u, v) { const g = $('numGhost'), [X, Y] = f.toScreen(u, v);
  Object.assign(g.style, { left: X + 'px', top: Y + 'px', width: B.w * B.s + 'px', height: B.h * B.s + 'px', transform: `rotate(${-f.deg}deg)`, transformOrigin: '0 0' }); }
function logoHit(e) {   // the return-address logo on the envelope preview, in screen pixels
  const r = st.res, b = st.logoBox; if (!b || !r || !r.mail || r.mail.type !== 'env') return null;
  const at = sheetAt(e); if (!at) return null; const cv = at.cv;
  const R = cv.getBoundingClientRect(), s = R.width / r.SW, L = { left: R.left + b.x * s, top: R.top + b.y * s, w: b.w * s, h: b.h * s, s, R };
  return e.clientX >= L.left && e.clientX <= L.left + L.w && e.clientY >= L.top && e.clientY <= L.top + L.h ? L : null;
}
let logoDrag = null;
function logoDragStart(e) {
  const L = logoHit(e); if (!L) return false; e.preventDefault();
  const g = $('numGhost'); g.textContent = ''; if (!st.logoURL) st.logoURL = URL.createObjectURL(new Blob([st.retLogo.bytes], { type: st.retLogo.kind === 'png' ? 'image/png' : st.retLogo.kind === 'pdf' ? 'application/pdf' : 'image/jpeg' }));
  Object.assign(g.style, { left: L.left + 'px', top: L.top + 'px', width: L.w + 'px', height: L.h + 'px', transform: 'none', font: '', background: st.retLogo.kind === 'pdf' ? 'rgba(255,255,255,.6)' : `rgba(255,255,255,.4) url(${st.logoURL}) center/contain no-repeat` });
  logoDrag = { L, dx: e.clientX - L.left, dy: e.clientY - L.top }; g.dataset.pos = `${val('retLogoX')}" , ${val('retLogoY')}"`; g.classList.remove('hide');
  $('view').setPointerCapture(e.pointerId); return true;
}
function numDragStart(e) {
  if (logoDragStart(e)) return true;
  if (labelDragStart(e)) return true;
  const h = hitNum(e); if (!h) return false;
  e.preventDefault(); const g = $('numGhost'), B = h.B;
  g.textContent = B.txt; Object.assign(g.style, { color: val('numColor'), font: (CSSFONT[B.N.font] || CSSFONT.helvB).replace('X', (B.N.size * B.s) + 'px'), lineHeight: (B.N.size * B.s) + 'px' });
  numDrag = { ...h, x: h.x0 / IN, y: h.y0 / IN }; ghostAt(B, h.f, h.x0, h.y0); g.dataset.pos = `${numDrag.x}" , ${numDrag.y}"`; g.classList.remove('hide');
  $('view').setPointerCapture(e.pointerId); return true;
}
$('view').addEventListener('pointermove', e => {
  if (artDrag) { labelDragMove(e); return; }
  if (logoDrag) { const { L } = logoDrag, r = st.res, b = st.logoBox;
    const left = Math.min(Math.max(L.R.left, e.clientX - logoDrag.dx), L.R.left + (r.SW - b.w) * L.s), top = Math.min(Math.max(L.R.top, e.clientY - logoDrag.dy), L.R.top + (r.SH - b.h) * L.s);
    const x = Math.round((left - L.R.left) / L.s / IN * 100) / 100, y = Math.round((top - L.R.top) / L.s / IN * 100) / 100;
    const g = $('numGhost'); g.style.left = left + 'px'; g.style.top = top + 'px'; g.dataset.pos = `${x}" , ${y}"`; setVal('retLogoX', x); setVal('retLogoY', y); return; }
  if (numDrag) { const { B, f } = numDrag; let [u, v] = f.toLocal(e.clientX, e.clientY); u -= numDrag.du; v -= numDrag.dv;
    u = Math.min(Math.max(0, u), f.TW - B.w); v = Math.min(Math.max(0, v), f.TH - B.h);
    numDrag.x = Math.round(u / IN * 100) / 100; numDrag.y = Math.round(v / IN * 100) / 100;
    ghostAt(B, f, u, v); $('numGhost').dataset.pos = `${numDrag.x}" , ${numDrag.y}"`;
    if (numDrag.which === 2) { setVal('numX2', numDrag.x); setVal('numY2', numDrag.y); } else { setVal('numX', numDrag.x); setVal('numY', numDrag.y); } return; }
  $('view').classList.toggle('overnum', !!(logoHit(e) || hitNum(e)));
});
const numDragEnd = () => { if (labelDragEnd()) return; if (logoDrag) { logoDrag = null; const g = $('numGhost'); g.classList.add('hide'); g.style.background = ''; remember(); schedule(); return; } if (!numDrag) return; numDrag = null; $('numGhost').classList.add('hide'); remember(); schedule(); };
$('view').addEventListener('pointerup', numDragEnd); $('view').addEventListener('pointercancel', numDragEnd);

$('tentPaper').addEventListener('change', () => { if (st.layout === 'tent') { st.paper = val('tentPaper').split('x').map(Number); paintPaper(); schedule(); } });


/* ---------- mailings: label presets (Avery, as listed in Microsoft Word) and North American envelopes ---------- */
// [id, name, sheet w, sheet h, label w, label h, across, down, top margin, side margin, horizontal pitch, vertical pitch] in inches
const A4 = [8.2677, 11.6929];
const LABELS = [
  ['Letter', [
    ['5160', 'Avery 5160 / 8160 / 5260 / 5960 / 18160 · Address 1 × 2⅝", 30', 8.5, 11, 2.625, 1, 3, 10, 0.5, 0.1875, 2.75, 1],
    ['5161', 'Avery 5161 / 8161 / 5261 · Address 1 × 4", 20', 8.5, 11, 4, 1, 2, 10, 0.5, 0.15625, 4.1875, 1],
    ['5162', 'Avery 5162 / 8162 / 5262 · Address 1⅓ × 4", 14', 8.5, 11, 4, 4 / 3, 2, 7, 5 / 6, 0.15625, 4.1875, 4 / 3],
    ['5163', 'Avery 5163 / 8163 / 5263 / 18163 · Shipping 2 × 4", 10', 8.5, 11, 4, 2, 2, 5, 0.5, 0.15625, 4.1875, 2],
    ['5164', 'Avery 5164 / 8164 / 5264 · Shipping 3⅓ × 4", 6', 8.5, 11, 4, 10 / 3, 2, 3, 0.5, 0.15625, 4.1875, 10 / 3],
    ['5168', 'Avery 5168 · Shipping 3½ × 5", 4', 8.5, 11, 3.5, 5, 2, 2, 0.5, 0.5, 4, 5],
    ['5126', 'Avery 5126 / 8126 · Shipping half sheet 5½ × 8½", 2', 8.5, 11, 8.5, 5.5, 1, 2, 0, 0, 8.5, 5.5],
    ['5165', 'Avery 5165 / 8165 · Full sheet 8½ × 11", 1', 8.5, 11, 8.5, 11, 1, 1, 0, 0, 8.5, 11],
    ['5167', 'Avery 5167 / 8167 · Return address ½ × 1¾", 80', 8.5, 11, 1.75, 0.5, 4, 20, 0.5, 0.28125, 2.0625, 0.5],
    ['5195', 'Avery 5195 / 6240 · Return address ⅔ × 1¾", 60', 8.5, 11, 1.75, 2 / 3, 4, 15, 0.5, 0.28125, 2.0625, 2 / 3],
    ['5366', 'Avery 5366 / 8366 / 5266 · File folder ⅔ × 3 7/16", 30', 8.5, 11, 3.4375, 2 / 3, 2, 15, 0.5, 0.53125, 4, 2 / 3],
    ['5371', 'Avery 5371 / 8371 / 8871 · Business cards 2 × 3½", 10', 8.5, 11, 3.5, 2, 2, 5, 0.5, 0.75, 3.5, 2],
    ['5395', 'Avery 5395 / 8395 · Name badges 2⅓ × 3⅜", 8', 8.5, 11, 3.375, 7 / 3, 2, 4, 0.59375, 0.6875, 3.75, 2.5],
    // circular labels: the label is its bounding square; the 13th value marks the round shape for the outline guide
    ['5293', 'Avery 5293 · Circles 1⅝" diameter, 24', 8.5, 11, 1.625, 1.625, 4, 6, 0.549, 0.416, 1.625 + 0.389, 1.625 + 0.03, true],
    ['22807', 'Avery 22807 · Circles 2" diameter, 12', 8.5, 11, 2, 2, 3, 4, 0.6, 0.625, 2 + 0.625, 2 + 0.6, true],
  ]],
  ['A4', [
    ['L7160', 'Avery L7160 / J8160 · 63.5 × 38.1 mm, 21', ...A4, 2.5, 1.5, 3, 7, 0.5965, 0.2854, 2.6, 1.5],
    ['L7159', 'Avery L7159 / J8159 · 63.5 × 33.9 mm, 24', ...A4, 2.5, 1.3346, 3, 8, 0.5079, 0.2854, 2.6, 1.3346],
    ['L7161', 'Avery L7161 / J8161 · 63.5 × 46.6 mm, 18', ...A4, 2.5, 1.8346, 3, 6, 0.3465, 0.2854, 2.6, 1.8346],
    ['L7162', 'Avery L7162 / J8162 · 99.1 × 33.9 mm, 16', ...A4, 3.9016, 1.3346, 2, 8, 0.5079, 0.1831, 4, 1.3346],
    ['L7163', 'Avery L7163 / J8163 · 99.1 × 38.1 mm, 14', ...A4, 3.9016, 1.5, 2, 7, 0.5965, 0.1831, 4, 1.5],
    ['L7173', 'Avery L7173 / J8173 · 99.1 × 57 mm, 10', ...A4, 3.9016, 2.2441, 2, 5, 0.2362, 0.1831, 4, 2.2441],
    ['L7165', 'Avery L7165 / J8165 · 99.1 × 67.7 mm, 8', ...A4, 3.9016, 2.6654, 2, 4, 0.5157, 0.1831, 4, 2.6654],
    ['L7651', 'Avery L7651 / J8651 · 38.1 × 21.2 mm, 65', ...A4, 1.5, 0.8346, 5, 13, 0.4252, 0.185, 1.6, 0.8346],
  ]],
];
// [id, name, width, height] in inches (address side, landscape)
const ENVS = [
  ['Commercial', [['#6-1-4', '#6¼ · 3½ × 6"', 6, 3.5], ['#6-3-4', '#6¾ · 3⅝ × 6½"', 6.5, 3.625], ['#7', '#7 · 3¾ × 6¾"', 6.75, 3.75], ['Monarch', '#7¾ Monarch · 3⅞ × 7½"', 7.5, 3.875],
    ['#8-5-8', '#8⅝ · 3⅝ × 8⅝"', 8.625, 3.625], ['#9', '#9 · 3⅞ × 8⅞"', 8.875, 3.875], ['#10', '#10 · 4⅛ × 9½"', 9.5, 4.125], ['#11', '#11 · 4½ × 10⅜"', 10.375, 4.5], ['#12', '#12 · 4¾ × 11"', 11, 4.75], ['#14', '#14 · 5 × 11½"', 11.5, 5]]],
  ['Announcement and invitation', [['A1', 'A1 / 4 Bar · 3⅝ × 5⅛"', 5.125, 3.625], ['A2', 'A2 / 5½ Bar · 4⅜ × 5¾"', 5.75, 4.375], ['A6', 'A6 · 4¾ × 6½"', 6.5, 4.75], ['A7', 'A7 / Lee · 5¼ × 7¼"', 7.25, 5.25],
    ['A8', 'A8 · 5½ × 8⅛"', 8.125, 5.5], ['A9', 'A9 · 5¾ × 8¾"', 8.75, 5.75], ['A10', 'A10 · 6 × 9½"', 9.5, 6], ['Slim', 'Slim · 3⅞ × 8⅞"', 8.875, 3.875]]],
  ['Catalog (open end)', [['Cat-6x9', '#1 Catalog · 6 × 9"', 9, 6], ['Cat-6.5x9.5', '#1¾ Catalog · 6½ × 9½"', 9.5, 6.5], ['Cat-7x10', '#3 Catalog · 7 × 10"', 10, 7], ['Cat-7.5x10.5', '#6 Catalog · 7½ × 10½"', 10.5, 7.5],
    ['Cat-9x12', '#10½ Catalog · 9 × 12"', 12, 9], ['Cat-9.5x12.5', '#12½ Catalog · 9½ × 12½"', 12.5, 9.5], ['Cat-10x13', '#13½ Catalog · 10 × 13"', 13, 10], ['Cat-10x15', '#15 Catalog · 10 × 15"', 15, 10]]],
  ['Booklet (open side)', [['Bk-5.5x7.5', 'Booklet · 5½ × 7½"', 7.5, 5.5], ['Bk-6x9', 'Booklet · 6 × 9"', 9, 6], ['Bk-6.5x9.5', 'Booklet · 6½ × 9½"', 9.5, 6.5], ['Bk-9x12', 'Booklet · 9 × 12"', 12, 9], ['Bk-10x13', 'Booklet · 10 × 13"', 13, 10]]],
  ['Square', [['Sq-5', 'Square · 5 × 5"', 5, 5], ['Sq-5.5', 'Square · 5½ × 5½"', 5.5, 5.5], ['Sq-6', 'Square · 6 × 6"', 6, 6], ['Sq-6.5', 'Square · 6½ × 6½"', 6.5, 6.5], ['Sq-7', 'Square · 7 × 7"', 7, 7], ['Sq-8', 'Square · 8 × 8"', 8, 8]]],
];
const MAIL = Object.assign({ type: 'labels', labels: '5160', env: '#10', chosen: false }, store.get('p3i.mail') || {}, { chosen: false });   // every job asks: nothing is selected until the user chooses
let MAIL_ASKED = false;   // the labels / envelopes pop-up was dismissed for this session
function mailSpec() {
  if (MAIL.type === 'labels') {
    let L = null; for (const [, list] of LABELS) for (const l of list) if (l[0] === MAIL.labels) L = l;
    if (!L) L = ['Custom', 'Custom label', val('lcPW'), val('lcPH'), val('lcW'), val('lcH'), Math.max(1, Math.round(val('lcC'))), Math.max(1, Math.round(val('lcR'))), val('lcT'), val('lcS'), val('lcHP'), val('lcVP')];
    const [id, name, pw, ph, w, h, cols, rows, top, side, hp, vp, round] = L;
    return { type: 'labels', id: id === 'Custom' ? 'custom' : 'avery-' + id, name, W: w * IN, H: h * IN, sheet: [pw, ph],
      T: { pw: pw * IN, ph: ph * IN, w: w * IN, h: h * IN, cols, rows, top: top * IN, side: side * IN, hp: hp * IN, vp: vp * IN, round: !!round } };
  }
  let E2 = null; for (const [, list] of ENVS) for (const e of list) if (e[0] === MAIL.env) E2 = e;
  if (!E2) E2 = ['custom', 'Custom envelope', Math.max(val('ecW'), val('ecH')), Math.min(val('ecW'), val('ecH'))];
  const [id, name, w, h] = E2;
  return { type: 'env', id: id.replace(/^#/, 'no'), name: 'Envelope ' + name, W: w * IN, H: h * IN, sheet: [w, h] };
}
function syncMailPaper() { const sp = mailSpec(); st.paper = sp.sheet.map(v => Math.round(v * 10000) / 10000); paintPaper();
  $('mailPaperInfo').textContent = sp.type === 'labels' ? `Sheet ${E.un(Math.round(sp.sheet[0] * 100) / 100)} × ${E.uq(Math.round(sp.sheet[1] * 100) / 100)} · ${sp.T.cols * sp.T.rows} labels per sheet` : `Page size = the envelope, ${E.un(sp.sheet[0])} × ${E.uq(sp.sheet[1])}`; }
function paintMailUI() {
  const lab = MAIL.type === 'labels';
  const none = !MAIL.chosen;   // nothing selected until the user picks labels or envelopes
  $('mailCopiesLab').textContent = lab ? 'Copies (without data)' : 'Envelopes (without data)'; $('mailCopies').placeholder = lab ? 'Fill the sheet' : '1';
  $('retLogoName').textContent = st.retLogo ? st.retLogo.name : ''; $('retLogoName').title = st.retLogo ? st.retLogo.name + ' · drag it in the preview to place it' : ''; $('retLogoDel').classList.toggle('hide', !st.retLogo);
  for (const b of $('mailType').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.v === MAIL.type && MAIL.chosen);
  $('mailType').classList.toggle('req-empty', !MAIL.chosen);
  document.querySelectorAll('.labOnly').forEach(el => el.classList.toggle('hide', !lab)); document.querySelectorAll('.envOnly').forEach(el => el.classList.toggle('hide', lab));
  $('mailTplLab').textContent = lab ? 'Label template (as in Microsoft Word)' : 'Envelope size';
  if (none) { document.querySelectorAll('.labOnly,.envOnly').forEach(el => el.classList.add('hide')); if ($('mailTpl').dataset.kind !== 'none') { $('mailTpl').innerHTML = '<option value="">Choose labels or envelopes first</option>'; $('mailTpl').value = ''; $('mailTpl').dataset.kind = 'none'; } $('labCustom').classList.add('hide'); $('envCustom').classList.add('hide'); return; }
  const groups = lab ? LABELS : ENVS, cur = lab ? MAIL.labels : MAIL.env;
  const html = groups.map(([g, list]) => `<optgroup label="${esc(g)}">${list.map(x => `<option value="${esc(x[0])}">${esc(x[1])}</option>`).join('')}</optgroup>`).join('') + `<option value="${lab ? 'Custom' : 'custom'}">Custom…</option>`;
  if ($('mailTpl').dataset.kind !== MAIL.type) { $('mailTpl').innerHTML = html; $('mailTpl').dataset.kind = MAIL.type;
    $('mailTpl').value = cur; if ($('mailTpl').value !== cur) $('mailTpl').value = lab ? 'Custom' : 'custom'; }
  $('labCustom').classList.toggle('hide', !(lab && $('mailTpl').value === 'Custom')); $('envCustom').classList.toggle('hide', !(!lab && $('mailTpl').value === 'custom'));
}
$('retLogoB').addEventListener('click', () => $('retLogoIn').click());
$('retLogoIn').addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { const bytes = new Uint8Array(await f.arrayBuffer()), pdf = /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name), png = /png$/i.test(f.type) || /\.png$/i.test(f.name);
    let w, h; if (pdf) { const d = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true }); const gm = E.geom(d.getPage(0)); w = gm.TW; h = gm.TH; }
    else { const bmp = await createImageBitmap(new Blob([bytes], { type: png ? 'image/png' : 'image/jpeg' })); w = bmp.width; h = bmp.height; }
    if (st.logoURL) { URL.revokeObjectURL(st.logoURL); st.logoURL = null; }
    st.retLogo = { bytes, kind: pdf ? 'pdf' : png ? 'png' : 'jpg', name: f.name, w, h }; paintMailUI(); schedule();
  } catch (x) { toast(`Could not read ${f.name}`); } });
$('retLogoDel').addEventListener('click', () => { if (st.logoURL) { URL.revokeObjectURL(st.logoURL); st.logoURL = null; } st.retLogo = null; paintMailUI(); schedule(); });
['retLogoW', 'retLogoPos', 'retLogoX', 'retLogoY', 'retSize', 'delAddr'].forEach(id => $(id).addEventListener('input', () => { if (st.layout === 'mail') schedule(); }));
$('mailType').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (MAIL.type !== b.dataset.v) MG.relayout = true; MAIL.type = b.dataset.v; MAIL.chosen = true; store.set('p3i.mail', MAIL); paintMailUI(); syncMailPaper(); MG.fields.forEach(f => f.side = 0); schedule(); });
$('mailTpl').addEventListener('input', e => e.stopPropagation());
$('mailTpl').addEventListener('change', () => { MG.relayout = true; if (MAIL.type === 'labels') MAIL.labels = $('mailTpl').value; else MAIL.env = $('mailTpl').value; store.set('p3i.mail', MAIL); paintMailUI(); syncMailPaper(); schedule(); });
['lcW', 'lcH', 'lcC', 'lcR', 'lcT', 'lcS', 'lcHP', 'lcVP', 'lcPW', 'lcPH', 'ecW', 'ecH'].forEach(id => $(id).addEventListener('input', () => { if (st.layout === 'mail') { syncMailPaper(); schedule(); } }));

/* ---------- NCR forms panel ---------- */
$('numFont').innerHTML = FONTS.map(([v, t]) => `<option value="${v}">${t}</option>`).join(''); $('numFont').value = 'helvB';
const qtyId = () => st.layout === 'tickets' ? 'tixQty' : 'ncrQty';
function syncEnd() { setVal('numEnd', Math.round(val('numStart')) + Math.max(1, Math.round(val(qtyId()))) - 1); }
$('ncrQty').addEventListener('input', syncEnd); $('tixQty').addEventListener('input', syncEnd); $('numStart').addEventListener('input', syncEnd);
$('numEnd').addEventListener('input', () => { const q = Math.round(val('numEnd')) - Math.round(val('numStart')) + 1; if (q >= 1) setVal(qtyId(), q); });
function ncrHint() { const P = +val('ncrParts'), half = val('ncrSize') === 'half';
  $('ncrHint').textContent = `Form: 8.5 × 11" NCR${val('ncrPaper') === 'fit' ? ' (fills the sheet, no room for marks or numbers)' : ' on ' + val('ncrPaper').replace('x', ' × ') + '" paper, centred'}. Drag the number in the preview to move it. ${half ? 'Two 5.5 × 8.5" forms per sheet. ' : ''}Artwork: page 1 = part 1 (white), page 2 = part 2 (yellow)${P === 3 ? ', page 3 = part 3 (pink)' : ''}; one page = the same artwork on every part.`; }
$('layoutSeg').addEventListener('change', e => { const b = { dataset: { v: e.target.value } };
  if (b.dataset.v !== 'ncr') syncEnd();
  if (b.dataset.v === 'mail') { if (!st.ncrPaperSaved) st.ncrPaperSaved = { p: st.paper, c: st.customOn }; st.customOn = false; syncMailPaper(); segs(); schedule(); return; }
  if (b.dataset.v === 'tent') { if (!st.ncrPaperSaved) st.ncrPaperSaved = { p: st.paper, c: st.customOn }; st.paper = val('tentPaper').split('x').map(Number); st.customOn = false; paintPaper(); segs(); schedule(); return; }
  if (b.dataset.v === 'ncr') { syncEnd(); if (!st.ncrPaperSaved) { st.ncrPaperSaved = { p: st.paper, c: st.customOn }; } st.paper = [8.5, 11]; st.customOn = false; paintPaper(); ncrHint(); segs(); }
  else if (st.ncrPaperSaved && b.dataset.v !== 'ncr') { st.paper = st.ncrPaperSaved.p; st.customOn = st.ncrPaperSaved.c; st.ncrPaperSaved = null; paintPaper(); segs(); schedule(); } });
['ncrParts', 'ncrSize'].forEach(id => $(id).addEventListener('change', () => {
  if (id === 'ncrSize') { const fw = val('ncrSize') === 'half' ? 5.5 : 8.5; if (val('numX') > fw - 0.5) setVal('numX', fw - 2); }
  ncrHint(); }));
$('ncrPaper').addEventListener('change', () => { ncrHint(); schedule(); });
ncrHint();

/* ---------- result cards ---------- */
function mmodeTxt() { const m = $('mergeMode').value; return m === 'layoutMerge' ? ' Laid out first, then each slot filled with the next record.' : m === 'mergeLayout' ? ' Merged first, then laid out.' : ''; }
function padDesc(o) { return !o.padColor ? 'blank white' : val('padFill') === 'match' ? `colour of page ${Math.round(val('padPage')) || 1}, ${val('padColor')}` : `colour ${val('padColor')}`; }
function renderCards(r, pieces, o) {
  const cards = [];
  const sn = `${E.un(r.SW / IN)} x ${E.un(r.SH / IN)} in ${r.SW > r.SH ? '(landscape)' : r.SW < r.SH ? '(portrait)' : ''}`;
  const warn = [];
  if (r.G && val('edgeFit') && ['step', 'nup', 'cutstack', 'tickets', 'place'].includes(st.layout))
    warn.push(`Fit edge to edge: ${r.G.count} per sheet, touching each other and the sheet edges. No trim marks, info bar or cutter numbers print (there is no room); the cuts are in the Cut program card. Most printers cannot print right to the paper edge, so keep important artwork about 0.2" in from the outside edges.`);
  else if (r.G && ['step', 'nup', 'cutstack', 'tickets', 'place'].includes(st.layout) && pieces[0]) {
    const p = pieces[0], eo = { minMargin: 0, gaps: [0, 0], allowRotate: val('allowRotate') && !+val('artRot') }, P = st.paper.map(v => v * IN);
    const best = Math.max(...[[P[0], P[1]], [P[1], P[0]]].map(([w, h]) => { const G = E.fitGrid(w, h, p.TW, p.TH, p.B, eo); return G ? G.cols * G.rows : 0; }));
    if (best > r.G.count) warn.push(`Tip: turn on “Fit edge to edge” under Spacing to fit ${best} per sheet instead of ${r.G.count} (no margins, gaps or printed marks).`);
  }
  if (r.leafBook && r.leafBook.pad) warn.push(`1 extra page was added ${({ beforeBack: 'before the back cover', afterFront: 'after the front cover', end: 'at the very end' })[val('padWhere')]} (${padDesc(o)}) so every leaf has a front and a back.`);
  if (r.mergeNote) warn.push(r.mergeNote + (mmodeTxt()));
  if (r.mergeNote && st.layout === 'step' && $('mergeMode').value === 'mergeLayout') warn.push('Step & repeat gives every record a sheet of its own. To put different records on the same sheet, use Cut & stack or N-up, or set Process to "Lay out first, then data merge".');
  if (r.badChars) warn.push(`${r.badChars} character${r.badChars > 1 ? 's' : ''} in the data are not in the chosen font and became "?". The standard fonts only cover Latin letters and accents; pick a computer font that has them.`);
  if (r.fontMissing && r.fontMissing.length) warn.push(`Font not available: ${r.fontMissing.join(', ')}. Helvetica was used instead. Click "Use fonts from this computer" in Data merge.`);
  if (r.mail) {
    const m = r.mail, lab = m.type === 'labels';
    cards.push(`<div class="card"><h3>${lab ? 'Labels' : 'Envelopes'}</h3><div class="big">${m.count} ${lab ? 'label' : 'envelope'}${m.count > 1 ? 's' : ''}</div><p class="mm" style="margin:2px 0 10px">${esc(m.name)}</p><dl>
      ${lab ? `<dt>Preset</dt><dd>${E.un(m.T.w / IN)} × ${E.uq(Math.round(m.T.h / IN * 1000) / 1000)} labels, ${m.T.cols} across × ${m.T.rows} down (${m.T.cols * m.T.rows} per sheet) on ${E.un(m.T.pw / IN)} × ${E.uq(Math.round(m.T.ph / IN * 100) / 100)}</dd>
      <dt>Sheets</dt><dd>${r.sheets}${r.start > 0 ? ` (starting at label ${r.start + 1} on the first sheet)` : ''}</dd>` : `<dt>Envelope</dt><dd>${E.un(m.W / IN)} × ${E.uq(m.H / IN)}, one per page (${r.sheets} pages)</dd>`}
      <dt>Data</dt><dd>${m.data ? `${m.recs} record${m.recs > 1 ? 's' : ''} from ${esc(MG.csv.name)}` : 'no data merge: copies of the artwork'}</dd>
      <dt>Print</dt><dd>100% / Actual size${lab ? ', on the label sheets, single-sided' : `; set the printer paper size to ${E.un(m.W / IN)} × ${E.uq(m.H / IN)} (or the envelope size) and feed as the printer shows for envelopes`}</dd>
      <dt>File</dt><dd style="overflow-wrap:anywhere">${esc(st.outName)}</dd></dl></div>`);
    if (!m.data) warn.push(MG.csv ? 'Data is loaded but no address block is placed yet: click the columns under Data merge to build it.' : 'Load the address list (CSV) under Data merge to print a different address on each ' + (lab ? 'label.' : 'envelope.'));
    if (lab) warn.push('Print one sheet on plain paper first (tick “Print label outlines”) and hold it against a label sheet to check the alignment.');
    else warn.push('Most printers cannot print right to the edge of an envelope: keep text at least 0.25" in.');
  } else if (r.tent && r.tent.sheetMode) {
    const t = r.tent, facesTxt = { diff: 'different artwork on each face', same: 'the same artwork on both faces', one: 'one face printed, the other blank' }[t.faces];
    const cuts = r.cutsX.map(x => E.uq(Math.round(x / IN * 1000) / 1000));
    cards.push(`<div class="card"><h3>Table tent</h3><div class="big">${E.un(t.PW / IN)} × ${E.uq(t.PH / IN)}</div><p class="mm" style="margin:2px 0 10px">each face · ${t.n} per sheet · ${r.sheets} sheet${r.sheets > 1 ? 's' : ''} · ${E.inch(r.SW)} x ${E.inch(r.SH)}</p><dl>
      <dt>Flat size</dt><dd>${E.un(t.PW / IN)} × ${E.uq(r.SH / IN)} (the full length of the sheet)</dd>
      <dt>Bases</dt><dd>${E.uq(Math.round(t.base / IN * 1000) / 1000)} at each end; tuck or glue them together under the tent</dd>
      <dt>Folds</dt><dd>${[r.SH / 2 - t.PH, r.SH / 2, r.SH / 2 + t.PH].map(v => E.uq(Math.round(v / IN * 1000) / 1000)).join(', ')} from the top edge of the sheet (the middle fold is the centre line)</dd>
      <dt>Cutting</dt><dd>Lengthwise only, no head or foot trim: ${cuts.length} cut${cuts.length > 1 ? 's' : ''} at ${cuts.join(', ')} from the left edge · back gauge ${r.gaugeTxt}</dd>
      <dt>Artwork</dt><dd>${facesTxt}; the upper face is printed upside down so both read upright once folded</dd>
      <dt>File</dt><dd style="overflow-wrap:anywhere">${esc(st.outName)}</dd></dl></div>`);
    if (t.scales.some(s => Math.abs(s - 100) > 0.5)) warn.push(`The artwork was scaled to ${[...new Set(t.scales)].join('%, ')}% to fit the ${E.un(t.PW / IN)} × ${E.uq(t.PH / IN)} face${t.half ? ' (half the sheet wide)' : ''}.`);
    if (t.half) { const aw = Math.min(...pieces.map(p => p.TW > p.TH + 1 === t.PW > t.PH + 1 ? p.TW / p.TH : p.TH / p.TW)) * t.PH;
      if (aw < t.PW - 0.05 * IN) warn.push(`Half-sheet width makes each face ${E.un(t.PW / IN)} × ${E.uq(t.PH / IN)}, but the artwork is narrower, so it is centred with white at the sides. Design the artwork ${E.un(t.PW / IN)} × ${E.uq(t.PH / IN)} to fill the face, or use “Face width”.`);
      warn.push('Half-sheet width: the tents run edge to edge across the sheet. Most printers leave a small unprinted strip at the paper edge, so keep artwork off the outer edges.'); }
    if (t.faces === 'diff' && pieces.length % 2) warn.push('Odd page count: the last tent has a blank back face.');
    warn.push('Score the three folds before folding. The bases are blank and print nothing under the tent.');
  } else if (r.ncr) {
    const n = r.ncr, P = n.parts, COL = ['White', 'Yellow (canary)', 'Pink'], nm = n.num;
    const fmt = i => (nm.prefix || '') + String(nm.start + i).padStart(nm.digits || 0, '0');
    const order = n.order === 'byPart' ? Array.from({ length: P }, (_, k) => `pages ${k * n.sheets + 1}–${(k + 1) * n.sheets} on ${COL[k].toLowerCase()}`).join(', ')
      : `load pre-collated NCR paper (${COL.slice(0, P).map(c => c.split(' ')[0].toLowerCase()).join(', ')}); the PDF prints part 1${P === 3 ? ', 2, 3' : ', 2'} for every set`;
    let cut = '';
    if (n.half) { const off = val('cutterOffset'), at = (n.side ? n.PW : n.PH) / IN, edge = n.side ? 'left' : 'top';
      cut = `<dt>Cutting</dt><dd>Cut each stack once at ${E.uq(at)} (${E.uq(Math.round((at + off) * 1000) / 1000)} with the ${(off >= 0 ? '+' : '') + E.uq(off)} cutter offset), ${edge} edge to the back gauge.</dd>
        <dt>Stacking</dt><dd>${n.numOrder === 'stack' ? `Put the ${n.side ? 'right' : 'bottom'} pile under the ${n.side ? 'left' : 'top'} pile: the sets run 1 to ${n.qty} in order.` : `Sets run side by side (1-2, 3-4…). Keep the two piles separate, or interleave them.`}</dd>`; }
    cards.push(`<div class="card"><h3>NCR forms</h3><div class="big">${n.qty} set${n.qty > 1 ? 's' : ''}</div><p class="mm" style="margin:2px 0 10px">${P}-part · ${E.un(n.PW / IN)} × ${E.uq(n.PH / IN)}${n.half ? ', 2 per 8.5 × 11" sheet' : ''}</p><dl>
      <dt>Parts</dt><dd>${COL.slice(0, P).map((c, k) => `Part ${k + 1}: ${c}`).join(' · ')}</dd>
      <dt>Sheets</dt><dd>${n.sheets} per part · ${n.total} pages in the PDF (${n.sheets * P} NCR sheets)</dd>
      <dt>Print order</dt><dd>${order}</dd>
      <dt>Numbering</dt><dd>${nm.on ? `${esc(fmt(0))} to ${esc(fmt(n.qty - 1))}, the same number on every part of a set` : 'none'}</dd>${cut}
      <dt>Print</dt><dd>100% / Actual size, single-sided, 8.5 × 11"</dd>
      <dt>File</dt><dd style="overflow-wrap:anywhere">${esc(st.outName)}</dd></dl></div>`);
    if (n.scales.some(s => Math.abs(s - 100) > 0.5)) warn.push(`The artwork was scaled to ${[...new Set(n.scales)].join('%, ')}% to fit the ${E.un(n.PW / IN)} × ${E.uq(n.PH / IN)} form.`);
    if (n.used > P) warn.push(`The artwork has ${n.used} pages; only the first ${P} are used (one per part).`);
    else if (n.used > 1 && n.used < P) warn.push(`The artwork has ${n.used} pages for ${P} parts: page ${n.used} is used again for part${P - n.used > 1 ? 's' : ''} ${Array.from({ length: P - n.used }, (_, k) => n.used + k + 1).join(', ')}.`);
    else if (n.used === 1) warn.push(`One page of artwork: the same artwork prints on every part. Give the file ${P} pages to have a different page per part (page 1 = part 1…).`);
    if (n.half && n.qty % 2) warn.push(`Odd quantity: one half of the last sheet of each part is left blank.`);
    if (nm.on && (nm.x > n.PW - 0.3 * IN || nm.y > n.PH - 0.2 * IN)) warn.push('The number sits outside or at the edge of the form. Check “From left” and “From top”.');
    warn.push('Most printers cannot print right to the paper edge: keep text and the number at least 0.2" from every edge.');
  } else if (r.mergeOnly) {
    cards.push(`<div class="card"><h3>Merged pages</h3><div class="big">${r.sheets} record${r.sheets > 1 ? 's' : ''}</div><p class="mm" style="margin:2px 0 10px">One print-ready page per record${r.sides === 2 ? ', front and back' : ''}, no layout</p><dl>
      <dt>Page</dt><dd>${E.inch(r.SW)} x ${E.inch(r.SH)} incl. bleed</dd><dt>File</dt><dd style="overflow-wrap:anywhere">${esc(st.outName)}</dd></dl></div>`);
  } else if (r.leaves) {
    cards.push(`<div class="card"><h3>Leaves</h3><div class="big">${r.sheets} sheet${r.sheets > 1 ? 's' : ''}</div><p class="mm" style="margin:2px 0 10px">One leaf per sheet, fitted, no cutting</p><dl>
      <dt>Paper</dt><dd>${sn}</dd><dt>Pages</dt><dd>${r.leafBook.n}</dd>
      <dt>Binding</dt><dd>${esc(o.bindText)}</dd>
      <dt>Print</dt><dd>100% / Actual size, double-sided, flip on ${o.rotateBack ? 'SHORT' : 'LONG'} edge</dd>
      <dt>File</dt><dd style="overflow-wrap:anywhere">${esc(st.outName)}</dd></dl></div>`);
  } else if (r.G) {
    const G = r.G;
    if (r.tent) { const t = r.tent, fin = `${E.un(t.PW / IN)} × ${E.uq(t.PH / IN)}`, facesTxt = { diff: 'different artwork on each face', same: 'the same artwork on both faces', one: 'one face printed, the other blank' }[t.faces];
      cards.push(`<div class="card"><h3>${t.tent ? 'Table tent' : 'Place card'}</h3><div class="big">${fin}</div><p class="mm" style="margin:2px 0 10px">finished ${t.tent ? 'face' : 'folded card'} · ${G.count} per sheet · ${r.sheets} sheet${r.sheets > 1 ? 's' : ''}</p><dl>
        <dt>Flat size</dt><dd>${E.un(t.PW / IN)} × ${E.uq((2 * t.PH + t.base) / IN)}</dd>
        <dt>Folds</dt><dd>${t.tent ? `${E.uq(t.PH / IN)} and ${E.uq(2 * t.PH / IN)} from the top of the tent; the top fold is on the centre line of the sheet (FOLD marks on the sheet)` : `${E.uq(t.PH / IN)} from the top, folded in half`}</dd>
        ${t.tent ? `<dt>Base</dt><dd>${E.uq(t.base / IN)} (glue or tape it under the front face)</dd>` : ''}
        <dt>Artwork</dt><dd>${facesTxt}${t.faces === 'one' ? '; the printed face is the lower half of the strip' : '; the top face is printed upside down so both read upright once folded'}</dd>
        <dt>Pieces</dt><dd>${t.designs} design${t.designs > 1 ? 's' : ''}${t.copies > 0 ? ` × ${t.copies} = ${t.designs * t.copies}` : t.designs > 1 ? `, equal copies of each (${Math.floor(G.count / t.designs)} per sheet)` : ', filling the sheet'}</dd></dl></div>`);
      if (t.faces === 'diff' && pieces.length % 2) warn.push(`Odd page count: the last ${t.tent ? 'tent' : 'card'} has a blank back face.`);
      warn.push(`Score the fold line${t.tent ? 's' : ''} before folding, especially on cover stock.`);
    }
    if (r.tix) { const t = r.tix, nm = t.num, per = G.count, stacks = Math.min(per, t.qty);
      cards.push(`<div class="card"><h3>Event tickets</h3><div class="big">${t.qty} ticket${t.qty > 1 ? 's' : ''}</div><p class="mm" style="margin:2px 0 10px">${E.inch(pieces[0].TW)} x ${E.inch(pieces[0].TH)}, ${per} per sheet, ${r.sheets} sheet${r.sheets > 1 ? 's' : ''}${r.sides === 2 ? ' (front + back)' : ''}</p><dl>
        <dt>Numbering</dt><dd>${nm.on ? `${esc(t.fmt(0))} to ${esc(t.fmt(t.qty - 1))}, every ticket a different number${nm.second ? '; printed on both sides of the perforation (ticket and stub)' : ''}` : 'none'}</dd>
        <dt>Order</dt><dd>${t.order === 'cutstack' ? `Cut &amp; stack: after cutting, each of the ${stacks} stacks runs in number order; put stack 1 on stack 2 and so on (stack 1 = top-left ticket).` : 'In order across each sheet, left to right, top to bottom.'}</dd>
        <dt>Perforation</dt><dd>${t.perfs ? t.perfs.map(p => (p.axis === 'w' ? 'up and down, ' : 'across, ') + p.pos.map(v => E.uq(Math.round(v / IN * 1000) / 1000)).join(' and ') + (p.axis === 'w' ? ' from the ticket\'s left edge' : ' from the ticket\'s top edge')).join('; ') : 'none'}</dd></dl></div>`);
      if (t.qty < per) warn.push(`${t.qty} tickets fill only part of one ${per}-up sheet.`);
      else if (t.qty % per) warn.push(`The last sheet${t.order === 'cutstack' ? 's have' : ' has'} ${per * r.sheets - t.qty} empty ticket position${per * r.sheets - t.qty > 1 ? 's' : ''} (${t.qty} is not a multiple of ${per}). A quantity of ${Math.ceil(t.qty / per) * per} fills every sheet.`);
      if (t.perfs) warn.push('Perforation lines: orange dotted lines in the preview, with PERF marks and numbers outside the trim on the sheet. Choose Perf above the preview to show or hide them.');
    }
    const flip = r.sides === 2 ? (o.rotateBack ? 'double-sided, flip on SHORT edge' : 'double-sided, flip on LONG edge') : 'single-sided';
    cards.push(`<div class="card"><h3>Layout</h3><div class="big">${G.count} up</div><p class="mm" style="margin:2px 0 10px">${G.cols} columns x ${G.rows} rows${G.rot ? ', pieces turned sideways' : ''}</p><dl>
      <dt>Paper</dt><dd>${sn}</dd><dt>Piece</dt><dd>${r.tent ? `${E.uq(r.tent.PW / IN)} x ${E.uq((2 * r.tent.PH + r.tent.base) / IN)} flat` : `${E.inch(pieces[0].TW)} x ${E.inch(pieces[0].TH)}`}</dd>
      <dt>Gaps</dt><dd>${E.inch(G.gx)} between columns, ${E.inch(G.gy)} between rows</dd>
      <dt>Margins</dt><dd>${E.uq(r.x0 / IN)} sides, ${E.uq(r.y0 / IN)} top/bottom</dd>
      <dt>Sheets</dt><dd>${r.sheets} ${r.sides === 2 ? '(front + back each)' : ''}</dd>
      <dt>Print</dt><dd>100% / Actual size, ${flip}</dd>
      <dt>File</dt><dd style="overflow-wrap:anywhere">${esc(st.outName)}</dd></dl></div>`);
    if (G.trimmedFrom) warn.push(`Grid trimmed from ${G.trimmedFrom} to ${G.count} so every design gets equal copies.`);
    if (!o.edgeFit && Math.min(r.x0, r.y0) < 0.4 * IN) warn.push(`A margin is under 0.4": the outer trim marks sit close to the paper edge. Run one test sheet.`);
    [...new Set(r.notes)].forEach(n => warn.push('Cutter numbers: ' + n));
    if (o.cutter || o.edgeFit) {
      let C = r.cut;
      if (o.edgeFit) {   // pieces meet the sheet edges: no edge trims, and the last cut already leaves the finished size
        const real = (arr, full) => arr.slice(0, -1).filter(v => Math.abs(parseFloat(v) - o.cutterOffset - full) > 0.01);
        C = { ...C, top: real(C.top, r.SH / IN), left: real(C.left, r.SW / IN) }; r.cutShown = C; }
      const seq = a => a.map(v => `<span>${E.uq(v)}</span>`).join('');
      cards.push(`<div class="card"><h3>Cut program <button class="btn" id="copyCut" style="min-height:32px;padding:4px 10px">Copy</button></h3>
        <p class="mm" style="margin:0">${E.unitName()}, printed side up, ${(o.cutterOffset >= 0 ? '+' : '') + E.uq(o.cutterOffset)} cutter offset included. Largest first; only the last cut (finished size) is made with the strip turned.</p>
        <p style="margin:10px 0 0;font-weight:700">1. Top edge to the back gauge</p><div class="seq">${C.top.length ? seq(C.top) : '<span>none needed</span>'}</div>
        <p style="margin:0;font-weight:700">2. Each strip, left edge to the back gauge</p><div class="seq">${C.left.length ? seq(C.left) : '<span>none needed</span>'}</div>
        <p class="mm" style="margin:-4px 0 8px">${o.edgeFit ? 'Edge to edge: the pieces already meet the sheet edges, so these cuts give the finished pieces.' : 'The last number of each list (*) is the finished size: turn the strip so a cut edge sits against the back gauge.'}</p>
        <p class="mm">mm: ${C.topMM.join(' ')} | ${C.leftMM.join(' ')}</p>
        <p class="mm">Check the first printed sheet: measure from the top and left edges to the first marks; if the printer shifted the image, add that difference to every number.</p></div>`);
    }
  } else {
    const fit = o.bookletMode === 'fit';
    cards.push(`<div class="card"><h3>Booklet</h3><div class="big">${r.sheets} sheet${r.sheets > 1 ? 's' : ''}</div><p class="mm" style="margin:2px 0 10px">${o.binding === 'perfect' ? 'Perfect bound, folded sheets in order' : 'Saddle stitch: fold, nest, staple'}</p><dl>
      <dt>Paper</dt><dd>${sn}</dd><dt>Page</dt><dd>${E.inch(r.PW)} x ${E.inch(r.PH)}${fit ? ', fitted to each half' : ''}</dd>
      <dt>Pages</dt><dd>${pieces.length}${r.pad ? ` + ${r.pad} extra (${padDesc(o)})` : ''}</dd>
      <dt>Scale</dt><dd>${r.scales.map(s => s + '%').join(', ')}</dd>
      <dt>Bleed</dt><dd>${fit ? 'none (no cutting)' : E.inch(r.bleed) + ' on outer edges, none at the fold'}</dd>
      <dt>Print</dt><dd>100% / Actual size, double-sided, flip on ${r.flipTxt} edge</dd>
      <dt>File</dt><dd style="overflow-wrap:anywhere">${esc(st.outName)}</dd></dl></div>`);
    if (r.pad) warn.push(`${r.pad} extra page${r.pad > 1 ? 's were' : ' was'} added ${({ beforeBack: 'before the back cover', afterFront: 'after the front cover', end: 'at the very end' })[val('padWhere')]} (${padDesc(o)}) to reach a multiple of 4.`);
    r.warn.forEach(w => warn.push(w));
    if (fit && !o.printMargin) warn.push('Pages run to the paper edge. If your printer cannot print edge to edge, set a printer margin of 0.25".');
  }
  if (+val('artRot') && r.G) warn.push(`Artwork turned ${val('artRot')}°: pieces are placed exactly that way (automatic sideways turning is off).`);
  if (st.bind) { const bi = st.bind, e = EDGE_NAME[bi.edge];
    if (bi.type === 'coil' && st.layout === 'booklet') { const len = (bi.edge === 'l' || bi.edge === 'r') ? r.PH : r.PW;
      warn.push(`Coil binding on the ${e} edge of each page: ${holeCenters(len, bi).length} holes per page, ${E.uq(bi.pitch / IN)} apart, ${E.uq(bi.dia / IN)} holes centred ${E.uq(bi.dist / IN)} from the edge. Keep text and logos at least ${E.uq((bi.dist + bi.dia / 2) / IN + 0.125)} from that edge.`); }
    else if (bi.type === 'coil') { const sl = r.pages && r.pages[0] && r.pages[0].slots.find(x => x.edge);
      const len = sl ? ((sl.edge === 'l' || sl.edge === 'r') ? sl.r[3] - sl.r[1] : sl.r[2] - sl.r[0]) : 0;
      warn.push(`Coil binding on the ${e} edge: ${len ? holeCenters(len, bi).length + ' holes per page, ' : ''}${E.uq(bi.pitch / IN)} apart, ${E.uq(bi.dia / IN)} holes centred ${E.uq(bi.dist / IN)} from the edge. Keep text and logos at least ${E.uq((bi.dist + bi.dia / 2) / IN + 0.125)} from that edge.`); }
    else warn.push(`Perfect bound on the ${e} edge: the first ${E.uq(bi.glue / IN)} is ground off and glued. Keep text at least ${E.uq(bi.glue / IN + 0.125)} from that edge.`); }
  if (foldOn() && pieces[0]) { const fl = foldLines(pieces[0].TW, pieces[0].TH), spec = FOLDS[val('fold')];
    const txt = spec.french ? `fold in half up and down at ${E.inch(pieces[0].TW / 2)}, then across at ${E.inch(pieces[0].TH / 2)}`
      : `panels ${fl[0].panels.map(v => E.inch(v)).join(' | ')}; folds at ${fl[0].pos.map(v => E.inch(v)).join(', ')} from the ${val('foldAxis') === 'w' ? 'left' : 'top'} trim`;
    warn.push(`${spec.name}: ${txt}. Green dashed lines in the preview; choose Folded above the preview to see the finished piece.`); }
  if (foldOn() && pieces[0] && !r.mergeOnly) { const fm = foldMachine(pieces[0].TW, pieces[0].TH);
    if (fm) cards.push(`<div class="card"><h3>Folding machine settings · ${esc(FOLDS[val('fold')].name)}</h3>
      <p style="margin:0 0 4px;font-size:14px">${esc(fm.feed)}</p>
      <table class="fmt"><thead><tr><th>Set</th><th>Inches</th><th>mm</th></tr></thead><tbody>${fm.steps.map(([t, v]) => `<tr><td>${esc(t)}</td><td><b>${(Math.round(v / IN * 1000) / 1000).toFixed(3)}"</b></td><td>${(v / IN * 25.4).toFixed(1)}</td></tr>`).join('')}</tbody></table>
      <p class="mm" style="margin:8px 0 0">${fm.note ? esc(fm.note) + ' ' : ''}Stops are measured from the leading edge of the trimmed piece. Run one test sheet and fine-tune; score heavy cover stock before folding.</p></div>`); }
  if (st.spine) { const sp = st.spine;
    cards.push(`<div class="card"><h3>Spine & cover</h3><div class="big">${E.uq(sp.S / IN)}</div><p class="mm" style="margin:2px 0 10px">spine width (${(sp.S / IN * 25.4).toFixed(1)} mm)</p><dl>
      <dt>Inside pages</dt><dd>${sp.n} (${sp.n / 2} sheets)</dd><dt>Paper</dt><dd>${E.uq(sp.cal)} per sheet</dd>
      <dt>Cover spread</dt><dd>${E.inch(2 * sp.PW + sp.S)} x ${E.inch(sp.PH)} + bleed</dd>
      <dt>Cover file</dt><dd style="overflow-wrap:anywhere">${st.cover ? esc(st.cover.name) : st.coverErr ? '<span class="warn">' + esc(st.coverErr) + '</span>' : 'Tick “Make the cover with spine” to create it'}</dd></dl>
      ${sp.S < 0.125 * IN ? '<p class="warn" style="margin:8px 0 0;font-size:13px">Under 1/8": too thin to glue well. Consider saddle stitch or coil.</p>' : ''}</div>`); }
  st.files.forEach(f => { if (f.orig) warn.push(`${f.name} was changed in Edit document (${f.info.length} pages now).`); });
  const counts = {}; pieces.forEach(p => counts[p.status] = (counts[p.status] || 0) + 1);
  const rep = pieces.slice(0, 12).map(p => `<li>${esc(p.report)}</li>`).join('') + (pieces.length > 12 ? `<li>…and ${pieces.length - 12} more</li>` : '');
  cards.push(`<div class="card"><h3>Bleed check</h3><ul class="rep">${rep}</ul></div>`);
  if (st.layout !== 'booklet' && st.sides === 'double' && val('sameBoth')) warn.push('Same artwork on both sides: every page prints on the front and again on the back, lined up behind itself.');
  else if (st.layout === 'step' && st.sides === 'double' && pieces.length % 2) warn.push('Odd page count: the last page is imposed single-sided.');
  if (st.layout !== 'booklet' && st.layout !== 'ncr' && st.sides === 'single' && pieces.length === 2) warn.push('This looks like a front and a back. Choose Double-sided to print them back to back.');
  if (o.finQty > 0 && r.copies) { const made = r.copies * r.perSheet, spare = made - o.finQty;
    cards.push(`<div class="card"><h3>Finished pieces</h3><div class="big">${r.copies} cop${r.copies > 1 ? 'ies' : 'y'} to print</div><p class="mm" style="margin:2px 0 10px">${o.finQty} needed, ${r.perSheet} per sheet</p><dl>
      <dt>Pieces printed</dt><dd>${made}${spare > 0 ? ` (${spare} spare)` : ''}</dd></dl></div>`); }
  cards.push(`<div class="card" id="warnCard"><h3>Notes</h3><ul class="rep" id="warnList">${warn.length ? warn.map(w => `<li class="warn">${esc(w)}</li>`).join('') : '<li class="good">Nothing to flag.</li>'}</ul></div>`);
  $('cards').innerHTML = cards.join('');
  const cb = $('copyCut');
  if (cb) cb.addEventListener('click', async () => {
    const C = r.cutShown || r.cut, t = `Cutter back gauge (in, printed side up, incl. offset; last number = finished size)\n1) TOP edge: ${C.top.join(' > ')}\n2) LEFT edge, each strip: ${C.left.join(' > ')}\nmm: ${C.topMM.join(' ')} | ${C.leftMM.join(' ')}`;
    try { await navigator.clipboard.writeText(t); toast('Cut program copied'); } catch (e) { toast('Copy was blocked here'); }
  });
}
function addSafe(w) {
  const ul = $('warnList'); if (!ul) return;
  if (ul.querySelector('.good')) ul.innerHTML = '';
  ul.insertAdjacentHTML('beforeend', w.map(t => `<li class="warn">${esc(t)}</li>`).join(''));
}

/* safe area: content within 0.1" inside the trim that differs from the surrounding background */
async function safeArea(pieces) {
  const out = [];
  try {
    const bytes = await designBytes(true);
    const doc = await pdfjsLib.getDocument({ data: bytes, isEvalSupported: false }).promise;
    const n = Math.min(doc.numPages, 16);
    for (let i = 1; i <= n; i++) {
      const p = await doc.getPage(i); const sc = 100 / 72; const vp = p.getViewport({ scale: sc });
      const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
      const ctx = c.getContext('2d', { willReadFrequently: true });
      await p.render({ canvasContext: ctx, viewport: vp }).promise;
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      const B = pieces[i - 1] ? pieces[i - 1].B * sc : 0, band = Math.max(3, Math.round(0.1 * 100));
      const lum = (x, y) => { const k = (y * c.width + x) * 4; return 0.3 * d[k] + 0.59 * d[k + 1] + 0.11 * d[k + 2]; };
      const sides = { top: [], bottom: [], left: [], right: [] };
      const x0 = Math.round(B) + 1, y0 = Math.round(B) + 1, x1 = c.width - Math.round(B) - 2, y1 = c.height - Math.round(B) - 2;
      for (let x = x0; x <= x1; x += 2) for (let t = 0; t < band; t++) { sides.top.push(lum(x, y0 + t)); sides.bottom.push(lum(x, y1 - t)); }
      for (let y = y0; y <= y1; y += 2) for (let t = 0; t < band; t++) { sides.left.push(lum(x0 + t, y)); sides.right.push(lum(x1 - t, y)); }
      const hit = [];
      for (const [k, arr] of Object.entries(sides)) {
        if (!arr.length) continue;
        const sorted = arr.slice().sort((a, b) => a - b), med = sorted[sorted.length >> 1];
        const off = arr.filter(v => Math.abs(v - med) > 45).length / arr.length;
        if (off > 0.02) hit.push(k);
      }
      if (hit.length) out.push(`Page ${i}: something sits within 0.1" of the trim (${hit.join(', ')} edge). The cut can nick it; consider shrinking the artwork slightly onto its own background.`);
    }
    doc.destroy();
  } catch (e) { console.warn('safe area', e); }
  return out;
}

/* ---------- saving ---------- */
let dl = null, desk = null;
(async () => {
  try { if (window.claude && claude.use) { dl = await claude.use('downloads'); desk = await claude.use('desktop');
    if (desk && desk.install && await desk.install.state() === 'available') { $('install').classList.remove('hide');
      $('install').onclick = async () => { try { await desk.install.request(); } catch (e) { toast('Install was not completed'); } }; } } } catch (e) {}
})();
async function saveFile(name, bytes, mime) {
  mime = mime || 'application/pdf';
  if (dl) {
    try { await dl.save({ filename: name, data: new Blob([bytes], { type: mime }) }); toast(`Saved ${name}`); return; }
    catch (e) { if (e && e.code === 'declined') { toast('Save cancelled'); return; } if (e && e.code === 'rate_limited') { toast('A save is already waiting for your answer'); return; } }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: mime })); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  toast(`Saving ${name}`);
}
$('saveOut').addEventListener('click', async () => { if (!st.out) return; const r = await confirmSave(st.outName); if (!r) return; const bytes = st.lite ? (await fullOutput()).out : st.out; if (bytes) saveFile(st.outName, bytes); });
// Printers (7.20.2): one list in Settings > Direct Print. Each printer that is shown gets a button, "Send to Printer <name>",
// that copies the finished sheet into that printer's hot folder. The buttons are built from the list.
const PR_K = 'p3i.printers';
function prMigrate() {
  let a = [];
  try {
    const fd = localStorage.getItem('p3i.fieryDir'), fo = localStorage.getItem('p3i.fieryOn') === 'true', ud = localStorage.getItem('p3i.fujiDir'), uo = localStorage.getItem('p3i.fujiOn') === 'true';
    if (fd) a.push({ id: 'm1', name: '', dir: fd, on: fo });
    if (ud) a.push({ id: 'm2', name: '', dir: ud, on: uo });
    if (a.length) { localStorage.setItem(PR_K, JSON.stringify(a)); ['p3i.fieryDir', 'p3i.fieryOn', 'p3i.fujiDir', 'p3i.fujiOn'].forEach(k => localStorage.removeItem(k)); }
  } catch (e) {}
  return a;
}
function prRead() {
  try { const v = localStorage.getItem(PR_K); if (v !== null) { const a = JSON.parse(v); if (Array.isArray(a)) return a; } } catch (e) {}
  return prMigrate();
}
function syncPrinters() {
  const host = $('prBtns'); if (!host) return;
  const list = prRead().filter(p => p.on && p.dir);
  const ready = !!($('saveOut') && !$('saveOut').disabled);
  host.innerHTML = '';
  list.forEach(p => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn'; b.dataset.pid = p.id; b.dataset.help = 'sendPrinter';
    b.disabled = !ready; b.title = `Copy the imposed PDF into ${p.dir}`;
    b.textContent = `Send to Printer ${p.name || '(unnamed)'}`;
    host.appendChild(b);
  });
  host.hidden = !list.length;
}
if ($('prBtns')) $('prBtns').addEventListener('click', async e => {
  const b = e.target.closest('button[data-pid]'); if (!b || !st.out) return;
  const p = prRead().find(x => x.id === b.dataset.pid); if (!p || !p.dir) { syncPrinters(); return; }
  const d = deskApi();
  if (!d || !d.writeToDir) { toast('Sending to a printer works in the Imposition Tool desktop app'); return; }
  const bytes = st.lite ? (await fullOutput()).out : st.out; if (!bytes) return;
  const label = p.name || 'the printer';
  const r = await d.writeToDir(p.dir, st.outName, bytes);
  if (r && r.ok) toast(`Sent ${st.outName} to ${label}`);
  else {
    toast((r && r.error) || `Could not send to ${label}`);
    if (r && r.missing) { try { localStorage.setItem(PR_K, JSON.stringify(prRead().map(x => x.id === p.id ? { ...x, dir: '', on: false } : x))); } catch (e) {} syncPrinters(); }
  }
});
if ($('saveOut') && $('prBtns')) new MutationObserver(syncPrinters).observe($('saveOut'), { attributes: true, attributeFilter: ['disabled'] });
window.addEventListener('storage', e => { if (e.key === PR_K) syncPrinters(); });
syncPrinters();
$('saveDesign').addEventListener('click', async () => { if (!st.files.length) return; const b = await designBytes(); saveFile(st.designName, b); });

let tt; function toast(t) { const el = $('toast'); el.textContent = t; el.classList.remove('hide'); clearTimeout(tt); tt = setTimeout(() => el.classList.add('hide'), 3200); }

/* ---------- help: question-mark cursor on every option, right-click for an explanation ---------- */
const HELP = {
  tplB: ['Presets', 'Opens your presets: use one, rename it, update it with the current settings, duplicate or delete it. Built-in presets can be copied into My presets to change them, or hidden. Presets are shared by every tab.'],
  savePreset: ['Save as preset', 'Saves the current settings under a name you choose. Use the name of an existing preset to update it. You can choose whether the paper size is kept.'],
  tplCur: ['Preset in use', 'The preset you last used or saved. Click to manage presets.'],
  newJob: ['New job', 'Starts completely fresh, like opening the tool again: clears the artwork, data, settings and preview. Saved presets are kept.'],
  saveDesign: ['Save print-ready design', 'Saves the artwork alone, one page per design, with the bleed added or checked — before it is laid out on a sheet.'],
  saveOut: ['Save imposed PDF', 'Saves the laid-out press sheets, with trim marks, info bar and cutter numbers. The file name ends in “-imposed”.'],
  paperSel: ['Paper', 'The sheet size you will print on. It is asked for every job. “Other size” lets you type any width and height.'],
  orient: ['Orientation', 'Auto tries the sheet both ways and keeps the one that fits the most pieces (ties go to the bigger margin). Landscape or Portrait forces one way.'],
  drop: ['Artwork', 'Drop or choose a PDF, JPG or PNG. Several files can be added; their pages are used in order. Images are placed at the closest standard size at 250 dpi or better.'],
  range: ['Pages to use', 'Leave empty to use every page, or list pages and ranges such as 1-4,7.'],
  imgSize: ['Image size', 'For JPG/PNG artwork: leave on Auto to pick the closest standard size, or type a size such as 3.5x2 (inches).'],
  rotSeg: ['Artwork orientation', 'Turns every page 0°, 90°, 180° or 270° before it is laid out. When turned, the pieces are placed exactly that way (no automatic sideways turning).'],
  sizeMode: ['Artwork size', 'Original keeps the artwork as it is. Scale by percent enlarges or reduces it. New finished size lets you type the exact width and height.'],
  scalePct: ['Scale (%)', 'Enlarges or reduces the artwork evenly. Bleed is rebuilt at the new size.'],
  sizePreset: ['Common size', 'Fills in a standard size (business card, postcard, letter, A4…). It is turned to match your artwork.'],
  sizeUnit: ['Units', 'Show the width and height in inches or millimetres. Values convert when you switch.'],
  newW: ['Width', 'The finished width you want the artwork to be. With Keep proportions on, the height follows.'],
  newH: ['Height', 'The finished height you want the artwork to be. With Keep proportions on, the width follows.'],
  lockAR: ['Keep proportions', 'On: typing one side works out the other so nothing is stretched or cropped. Off: set both sides and choose how to fit.'],
  swapWH: ['Swap', 'Swaps the width and height.'],
  fitMode: ['How to fit', 'When the new shape differs: Fill enlarges until it covers and crops the edges; Fit inside leaves white edges; Stretch distorts it to the exact size.'],
  swap: ['Swap front / back', 'Swaps each pair of pages, so page 2 becomes the front and page 1 the back.'],
  csvDrop: ['Data file', 'Choose a CSV file for data merge. The first row holds the column names; each row after it is one record (one card, ticket, letter…).'],
  mCenter: ['Centre on the label', 'Keeps the text block in the middle of every label, each address centred on its own. Moving the block (drag, arrow keys or X / Y) turns it off; tick it to centre again.'],
  mergeUse: ['Data merge', 'Turns data merge on: the Data merge section appears, where you choose a CSV or Excel file and place its columns on the artwork. Mailings always use it.'],
  sheetSel: ['Sheet', 'The workbook has several sheets: choose the one with the records.'],
  saveCsv: ['Save as CSV', 'Saves the spreadsheet you loaded as a CSV file (UTF-8), the same data the merge uses.'],
  mergeMode: ['Process', 'Merge first, then lay out: every record becomes its own design. Lay out first, then merge: the grid is set and records fill the slots in order. Merge only: one page per record, no layout. Layout only: ignore the data.'],
  recRange: ['Records to use', 'Leave empty for every record, or give a range such as 1-50.'],
  recPrev: ['Previous record', 'Shows the previous record on the artwork while you place the text.'],
  recNext: ['Next record', 'Shows the next record on the artwork, handy to check long names.'],
  csvCols: ['Columns', 'Click a column to add it to the text block, at the cursor or after what is already there. Type spaces, words or press Enter for a new line between them.'],
  fontsB: ['Fonts from this computer', 'Lists every font installed on this computer so the merged text can use it. Text in these fonts is saved as vector outlines, so it prints exactly and handles any language.'],
  addField: ['New text block', 'Adds a second, separate block of text you can place and style on its own, for example on the back.'],
  editT: ['Edit field placement', 'Opens the artwork so you can drag the text into place. Arrow keys nudge it by 0.01" (Shift: 0.1").'],
  editT2: ['Edit fields', 'Goes back to the artwork to move or change the merged text.'],
  mText: ['Text', 'Everything in this box is printed as one block in the same font, size and colour. {{Column}} is replaced by each record’s value. Press Enter for a new line.'],
  mFont: ['Font', 'The font for the whole text block. After “Use fonts from this computer”, every installed font is listed.'],
  mSize: ['Size', 'Text size in points for the whole block.'],
  mColor: ['Colour', 'Text colour for the whole block.'],
  mAlign: ['Align', 'Left, centre or right. The X position is the left edge, the centre, or the right edge of the text.'],
  mSide: ['Side', 'Print this text block on the front or on the back.'],
  mLine: ['Line spacing', 'Distance between lines, as a multiple of the text size (1.2 is normal).'],
  mX: ['X', 'Across from the left trim edge, in inches.'],
  mY: ['Y', 'Down from the top trim edge to the top of the text, in inches.'],
  mMaxW: ['Max width', 'If the longest line is wider than this (inches), the whole block shrinks to fit. 0 turns it off.'],
  mSkip: ['Empty lines', 'Skip removes lines that come out empty for a record (for example no title), so the rest moves up. Keep leaves the gap.'],
  mDel: ['Delete', 'Removes this text block.'],
  layoutSeg: ['Layout', 'Step & repeat fills the sheet with one design. N-up places different designs. Cut & stack orders them so stacks come out in order after cutting. Booklet makes folded or bound booklets. NCR forms makes 2- or 3-part carbonless sets on 8.5 × 11", with optional numbering.'],
  tixQty: ['Tickets', 'How many tickets. The tickets are laid out n-up on the paper you choose, and the number of sheets follows from the quantity.'],
  tixOrder: ['Order', 'Cut & stack numbers the tickets so that after cutting each stack runs in order (put stack 1 on stack 2…). In order numbers them left to right, top to bottom on each sheet.'],
  perfV: ['Perforations', 'Inches from the ticket\'s left edge (up-and-down lines) or top edge (across lines), e.g. 4.5 for a stub. Several positions can be separated by commas. They show as orange dotted lines in the preview and are marked outside the trim on the sheet.'],
  num2On: ['Number on both sides', 'Prints the same number on both sides of the perforation, so the ticket and the stub match. Drag either number in the preview to move it.'],
  perfGuide: ['Dotted guide', 'Also prints a light dotted line on each ticket where it will be perforated.'],
  tentSize: ['Tent size', 'The size of each face. Each tent runs the full length of the 12 × 18" or 13 × 19" sheet: the two faces meet on the centre line and the rest at each end is a base, so there is no head or foot trim.'],
  tentWidth: ['Tent width', 'Face width: the tents are the face size and touch each other, so you trim the two outer edges and cut once between them. Half the sheet: each tent is half the sheet wide and the only cut is down the middle (the artwork is scaled to the wider face).'],
  faces: ['Artwork', 'Different: page 1 is the front face, page 2 the back (more pages make more designs). Same: each page prints on both faces. One face only: the other face stays blank.'],
  tentQty: ['Copies', 'How many of each design. Leave empty to fill the sheet.'],
  pcW: ['Place card size', 'Flat size of the card; it is folded in half across the height, so 3.5 × 4" flat becomes a 3.5 × 2" card.'],
  mailType: ['Mailings', 'Labels: one record per label on an Avery-style label sheet. Envelopes: one record per envelope, each a page the size of the envelope. Build the address block under Data merge.'],
  mailTpl: ['Template', 'The label sheet or envelope size. Label templates use the same measurements as the Avery templates in Microsoft Word. Choose Custom to type your own.'],
  labStart: ['Start at label', 'Skip labels already used on a part sheet: 1 starts at the top left, then across and down.'],
  labOutline: ['Label outlines', 'Prints a dotted outline of every label, for a test print on plain paper. Turn it off for the real labels.'],
  retAddr: ['Return address', 'Printed small on every envelope, next to or below the logo, or in the top left corner. Leave empty if the envelopes are pre-printed.'],
  retLogoB: ['Return address logo', 'A PNG, JPG or PDF logo for the return address. Drag it in the preview to put it anywhere on the envelope, or type its position in inches.'],
  ncrParts: ['Parts', '2-part sets print white and yellow; 3-part sets white, yellow and pink. Page 1 of the artwork prints on part 1, page 2 on part 2, page 3 on part 3. With one page, every part gets the same artwork.'],
  ncrSize: ['Form size', 'Full page: one 8.5 × 11" form per sheet. Half page: two 5.5 × 8.5" forms per 8.5 × 11" sheet, cut in half after printing.'],
  ncrQty: ['Quantity', 'How many complete sets (one sheet of every part per set).'],
  ncrOrder: ['Print order', 'Collated: part 1, part 2 (and part 3) for each set, for pre-collated NCR paper loaded in its packed order. Grouped: all of part 1, then all of part 2…, for printing each part on its own colour.'],
  ncrNumOrder: ['Half-page order', 'Cut & stack: the left (or top) halves carry the first half of the numbers and the right halves the rest, so after one cut you put one pile on the other and the sets run in order. Side by side: 1-2, 3-4…'],
  numOn: ['Numbering', 'Prints a running number on every set, the same number on each part of that set. Set the starting number; the ending number follows from the quantity (or change the ending number and the quantity follows).'],
  numX: ['Number position', 'Drag the number in the preview to put it anywhere on the form, or type inches from the left edge and from the top edge of the form to the start of the number.'],
  ncrNamesOn: ['Copy names', 'Prints a small name at the bottom centre of each part, e.g. Customer Copy, Office Copy, File Copy.'],
  sidesSeg: ['Sides', 'Single-sided prints one side. Double-sided treats pages in pairs: front and back.'],
  sameBoth: ['Same artwork on both sides', 'Double-sided with the same artwork on the front and the back: each page is printed on both sides, the back lined up behind its front. Handy for one-design jobs such as tags or coasters.'],
  arrange: ['Arrange', 'One design per row (fronts and backs match), page order with equal copies, or simply fill in order.'],
  binding: ['Binding', 'Saddle stitch: folded and stapled. Perfect bound: glued spine (folded sheets, or single leaves with no fold). Coil: punched holes along an edge. In Step & repeat this marks the bound edge on every piece.'],
  bindEdge: ['Bound edge', 'Which edge of the artwork is bound or punched.'],
  glueW: ['Glue / grind strip', 'How much of the bound edge is ground off and glued (perfect binding). Shown as a red strip in the preview.'],
  coilPitch: ['Coil pitch', 'Hole spacing: 4:1 = 4 holes per inch (0.25"), 3:1 = 0.333", 2:1 = 0.5".'],
  coilDia: ['Hole size', 'Diameter of each punched hole, in inches.'],
  coilDist: ['Hole centre from edge', 'Distance from the bound edge to the centre of each hole, in inches.'],
  bookMode: ['Booklet style', 'Trim: pages with bleed on a bigger sheet, with trim and fold marks. Fit to sheet: pages fill each half of the sheet, nothing to cut.'],
  pageSize: ['Finished page', 'The size of each booklet page. Empty uses the size from your file.'],
  creep: ['Creep', 'Moves the pages of inner sheets toward the spine by this much per sheet, so the fore-edge lines up after trimming thick booklets.'],
  printMargin: ['Printer margin', 'Keeps this much white around each page when your printer cannot print to the edge.'],
  enlarge: ['Enlarge smaller pages', 'On: smaller pages are scaled up to fill. Off: they stay at actual size, centred.'],
  padOn: ['Add extra pages', 'Adds the pages needed to make the booklet work (a multiple of 4, or an even number for single leaves).'],
  padWhere: ['Where', 'Put the extra pages before the back cover, after the front cover, or at the very end.'],
  padFill: ['Extra pages are', 'Blank white, the main colour of a chosen page, or a colour you pick.'],
  padPage: ['Match page', 'The page whose background colour the extra pages copy.'],
  padColor: ['Colour', 'The colour of the extra pages.'],
  g1: ['Horizontal gap', 'Space between pieces side by side, left to right on the sheet (between columns).'],
  g2: ['Vertical gap', 'Space between pieces above and below each other on the sheet (between rows).'],
  edgeFit: ['Fit edge to edge', 'Places the pieces touching each other and the sheet edges, with no margins or gaps, so for example two 8.5 × 11 fit on 11 × 17 or nine 4 × 6 on 12 × 18. Trim marks, the info bar and cutter numbers cannot print (there is no room); the cut positions are listed in Job details. It starts unticked each time the tool opens.'],
  prepDoc: ['Document prep', 'Makes a new document from the pages you choose: folded cards, side-by-side spreads or single pages. Download it, or use it in the job.'],
  imgBefore: ['Before and after', 'Shows the original and the result.'],
  imgReset: ['Reset', 'Resets all settings.'],
  sendPrinter: ['Send to Printer', 'Copies the finished imposed PDF into that printer’s hot folder. Printers are set up in Settings → Direct Print: type a name, choose the hot folder and tick Show button.'],
  gapSwap: ['Swap gaps', 'Lets the tool use the vertical gap between columns and the horizontal gap between rows when that fits more pieces.'],
  trimBack: ['Trim marks on both sides', 'Prints the trim marks on the back of double-sided sheets too. Turn it off to keep the back clean (the marks still print on the front).'],
  minMargin: ['Smallest margin', 'The least space kept between the pieces and the paper edge, for the trim marks.'],
  maxCount: ['Most pieces per sheet', 'Limit the number of pieces on a sheet. 0 = as many as fit.'],
  cols: ['Columns', 'Force a number of columns. 0 = automatic.'],
  rows: ['Rows', 'Force a number of rows. 0 = automatic.'],
  allowRotate: ['Turn pieces sideways', 'Lets every piece turn 90° when that fits more. All pieces always face the same way, so cuts stay straight.'],
  bleed: ['Bleed', 'How far the artwork runs past the cut line (0.125" usual). Existing bleed is kept, short bleed is topped up, missing bleed is added by mirroring the edges.'],
  sizeName: ['Finish Size label', 'The words in front of the finished size on the info bar. Finish size unless you choose or type something else.'],
  trimMarks: ['Trim marks', 'Short lines outside the pieces at every cut.'],
  infoBar: ['Info bar', 'One line of job details in inches along the bottom of the sheet: side, size, sheet, gaps, bleed and print settings.'],
  rotateBack: ['Flip back side', 'Off (default): backs are upright, print with “flip on LONG edge”. On: backs are turned 180°, print with “flip on SHORT edge”.'],
  cutter: ['Cutter numbers', 'Prints the back-gauge settings beside the marks and the cutting order, measured from the top and left edges, largest first. The last number of each sequence (marked *) is the finished size: turn the strip so a cut edge is against the back gauge.'],
  fold: ['Folding', 'How the finished piece is folded. Fold lines show on the preview, fold marks and FOLD numbers print on the sheet, and the folding machine settings appear in Job details.'],
  foldAxis: ['Fold lines', 'Up and down: panels sit side by side (folds parallel to the height). Across: panels are stacked (folds parallel to the width).'],
  foldComp: ['Fold-in panel', 'Panels that fold inside are made this much shorter so they do not buckle in the fold (1/16" is usual).'],
  foldMarks: ['Fold marks and FOLD numbers', 'Prints dashed fold marks outside the trim, and on the front sheet the distance of each fold from the piece’s leading edge, labelled FOLD.'],
  caliper: ['Inside paper', 'The paper the inside pages print on. Its thickness per sheet sets the spine width: number of sheets × thickness.'],
  caliperC: ['Sheet thickness', 'Thickness (caliper) of one sheet in inches, from the paper maker’s spec or measured with a micrometer.'],
  coverOn: ['Cover with spine', 'Makes a separate cover PDF: back cover, spine and front cover side by side, with bleed, trim marks and dashed spine fold marks.'],
  coverOut: ['Covers from the file', 'The first page is the front cover and the last page the back cover. They are taken out of the inside pages so they are not printed twice.'],
  spineSrc: ['Spine', 'Make it from the covers: a solid spine in the cover colour, with optional text. Or use your own spine artwork, stretched to the spine size.'],
  spineCol: ['Spine colour', 'Picked from the front cover automatically; change it here if you like.'],
  spineText: ['Spine text', 'Printed along the spine, reading from top to bottom (needs a spine of about 3/16" or more).'],
  spineFileB: ['Spine artwork', 'A PDF, JPG or PNG for the spine. It is stretched to the exact spine width and height (with bleed top and bottom).'],
  saveCover: ['Save cover PDF', 'Saves the cover spread (back, spine, front) as its own PDF for printing on cover stock.'],
  shareB: ['Share booklet', 'Downloads the booklet for your client: a page-turning flipbook (one HTML file) or a PDF of the covers and spreads.'],
  exDetect: ['Find pieces', 'Looks for artwork separated by white gaps (a sheet of cards, labels or tickets) and outlines each piece. Click a piece to choose it.'],
  exGrid: ['Grid', 'When the pieces touch each other, enter how many across and down and the gap between them (inches) to divide the artwork evenly.'],
  exBleed: ['Take bleed', 'Keeps 0.125" of the artwork around the chosen piece as its bleed. Only useful when the pieces were laid out with bleed overlapping; otherwise leave it off and the tool adds bleed as usual.'],
  orgSplit: ['Split spreads', 'For artwork already laid out as a booklet. Reader spreads: each wide page (2-3, 4-5…) becomes two pages, single cover pages stay as they are. Printer spreads: pages imposed for saddle stitching (8-1, 2-7, 6-3…) are split and put back in reading order 1, 2, 3… The spine side keeps a little of the facing page as bleed. ✂ on a page splits just that one.'],
  editDoc: ['Edit document', 'Edits the original PDF (or picture) itself: extract one artwork from a sheet of repeated pieces (⌗), split booklet spreads into single pages (reader spreads, or printer spreads put back in reading order), drag pages into a new order, rotate, duplicate or remove pages, insert blank pages, add pages from other PDFs or images, reverse, undo (Ctrl+Z), or restore the original. Apply to document replaces the loaded PDF; Save edited PDF downloads it.'],
    fSave: ['Download playback', 'Saves the folding as one HTML file for the client. It plays the way you chose next to Play (fold closed, unfold, fold then unfold, or repeat) at the speed you chose, opens in any browser, and the client can turn it around.'],
  foldT: ['Fold lines', 'Shows the fold lines and their FOLD numbers on the preview (F key). Preview only.'],
  cutterOffset: ['Cutter offset', 'Added to every back-gauge number to correct your cutter (yours: +0.05").'],
  note: ['Job note', 'Optional text added to the info bar, such as a customer or job number.'],
  regMarks: ['Registration targets', 'Adds crosshair targets in the side margins.'],
  safeCheck: ['Safe area check', 'Warns when text or logos sit within 0.1" of the trim, where the cut could nick them.'],
  viewSeg: ['Preview', 'Press sheets shows the imposed sheets. Booklet shows the finished booklet page by page with page turning.'],
  prev: ['Previous', 'Previous sheet, or turn back a page in the booklet view (← key).'],
  next: ['Next', 'Next sheet, or turn the page in the booklet view (→ key).'],
  pgSel: ['Go to', 'Jump to any sheet and side, or any booklet spread.'],
  scrollSeg: ['Single or Scroll', 'Single shows one sheet at a time. Scroll puts every sheet in one column to scroll through (S key).'],
  zOut: ['Zoom out', 'Smaller (− key). Ctrl + mouse wheel also zooms.'],
  zSel: ['Zoom', 'Fit, fit width, or a set percentage of actual size.'],
  zIn: ['Zoom in', 'Bigger (+ key). Ctrl + mouse wheel zooms toward the pointer.'],
  zFit: ['Fit', 'Shows the whole sheet (0 key).'],
  z100: ['Actual size', 'Shows the sheet at 100% (1 key).'],
  pgT: ['Page numbers', 'Shows which page or record is in each slot (P key). Preview only, never printed.'],
  cutT: ['Cut lines', 'Shows the cut lines with their back-gauge numbers (C key). Preview only.'],
  spotT: ['Spot colours', 'Highlights the artwork that uses a spot colour, in yellow, on the preview. Preview only; the saved file is not changed.'],
  bindT: ['Binding marks', 'Shows coil holes or the glue strip on every piece (H key). Preview only.'],
  infoT: ['Job details', 'Opens the job details sidebar: layout, cut program, bleed check and notes (I key).'],
};
function wireHelp(root) {
  for (const id of Object.keys(HELP)) { const el = (root || document).querySelector('#' + id); if (!el) continue;
    const t = el.closest('.f, .chk') || el; t.dataset.help = id; }
}
let helpTimer;
function showHelp(key) {
  const h = HELP[key]; if (!h) return;
  $('helpT').textContent = h[0]; $('helpD').textContent = h[1]; $('helpbar').classList.remove('hide');
  clearTimeout(helpTimer); helpTimer = setTimeout(() => $('helpbar').classList.add('hide'), 12000);
}
document.addEventListener('contextmenu', e => { const h = e.target.closest('[data-help]'); if (!h || !HELP[h.dataset.help]) return; e.preventDefault(); showHelp(h.dataset.help); });
$('helpX').addEventListener('click', () => $('helpbar').classList.add('hide'));
document.addEventListener('keydown', e => { if (e.key === 'Escape') $('helpbar').classList.add('hide'); });
wireHelp();

/* ---------- start ---------- */
const last = store.get('p3i.last');
if (last && !last.v13) { last.rotateBack = false; last.artRot = '0'; }
if (last) { last.sizeMode = 'orig'; }
if (last) { for (const k of FIELDS) if (last[k] !== undefined && !['range', 'imgSize', 'edgeFit'].includes(k)) setVal(k, last[k]); st.layout = last.layout || st.layout; st.sides = last.sides || st.sides; }
// Fit on page always starts unticked for a new job (it is turned on by hand when wanted)
setVal('edgeFit', false);
printDefaults('start');
// the size label is "Finish size" unless chosen otherwise (older versions saved "Card size" as the default)
if (!store.get('p3i.fs1')) { if (!val('sizeName') || val('sizeName') === 'Card size') setVal('sizeName', 'Finish size'); store.set('p3i.fs1', 1); }
st.layout = ['all', 'layout', 'merge'].includes(MODE) ? '' : 'step'; st.sides = 'single'; setVal('binding', 'none'); if ($('layoutSeg')) $('layoutSeg').value = st.layout;
// 7.5.19: every new layout, tab or job starts from the same defaults; only the cutter offset keeps its last value
if (['layout', 'merge', 'mail', 'contour', 'all'].includes(MODE)) {
  const keepCut = last && last.cutterOffset !== undefined && last.cutterOffset !== '' ? last.cutterOffset : '0.05';
  // Data Merge and Mailings: the text blocks, loaded data and mailing choices start empty too
  MG.fields = []; MG.free = { on: false, text: '', size: 11, x: null, y: null, cells: {} }; ART.cells = {}; ART.sel = 0; MG.csv = null; MG.sel = -1; MG.rec = 0; store.set('p3i.mfields', []);
  if (MODE === 'mail' || MODE === 'all') { Object.assign(MAIL, { type: 'labels', labels: '5160', env: '#10', chosen: false }); MAIL_ASKED = false; store.set('p3i.mail', { ...MAIL }); }
  setVal('fold', 'none'); setVal('g1', 0.25); setVal('g2', 0.25); setVal('allowRotate', true);
  setVal('bleed', 0.125); setVal('trimMarks', true); setVal('edgeFit', false); setVal('infoBar', true); setVal('cutter', true); setVal('cutterOffset', keepCut);
  setVal('finQty', ''); setVal('imgSize', ''); setVal('noteOn', false); $('noteF').classList.add('hide'); setVal('regMarks', true); setVal('safeCheck', true);
  st.paper = null; st.customOn = false;
}
document.body.dataset.mode = MODE;
// 7.5.3: no browser autofill or form restore on the fields (they kept the last job's text)
document.querySelectorAll('input, textarea').forEach(el => el.setAttribute('autocomplete', 'off'));
if (MODE !== 'all') { const tn = +new URLSearchParams(location.search).get('n') || 1, t = { layout: 'Layout', merge: 'Data Merge', mail: 'Mailings / Labels', contour: 'Contour', image: 'Image Studio' }[MODE] + (tn > 1 ? ' ' + tn : ''); document.title = `${t} · Imposition Tool`; const lg = document.querySelector('header .logo'); if (lg && lg.lastChild && lg.lastChild.nodeType === 3) lg.lastChild.textContent = t; const h = $('secLayout').querySelector('h2'); if (h && MODE === 'mail') h.firstChild.textContent = 'Mailings / Labels '; }
paintPresets(); paintPaper(); segs(); paintRot(); showWH(); showEmpty(); paintMerge(); paintFree(); paintEditDoc();
if (store.get('p3i.sysfonts')) loadSysFonts(true);
if (MODE === 'mail') { $('layoutSeg').value = 'mail'; $('layoutSeg').dispatchEvent(new Event('change')); }   // the Mailings tab starts in Mailings

// ---- full view of one page (double-click in Edit document): large page, previous/next, page actions ----
let FULL = -1, FULL_TOKEN = 0;
function openFull(i) {
  FULL = i; ORG.sel = new Set([i]); ORG.anchor = i;
  let o = $('orgFull');
  if (!o) {
    o = document.createElement('div'); o.id = 'orgFull'; o.className = 'orgfull hide';
    o.innerHTML = '<div class="orgfull-bar"><button type="button" data-f="prev">‹ Previous</button><span id="orgFullT"></span><button type="button" data-f="next">Next ›</button><button type="button" data-f="menu">⋯ Page actions</button><button type="button" data-f="close" title="Close full view (Esc)">✕ Close</button></div><div class="orgfull-stage"><img id="orgFullImg" alt="Page"></div><div id="orgFullMenu" class="orgmenu-list hide"></div>';
    document.body.appendChild(o);
    o.addEventListener('click', e => { if (e.target === o || e.target.classList.contains('orgfull-stage')) closeFull(); });   // click the dark background to close
    o.addEventListener('click', e => {
      const m = e.target.closest('#orgFullMenu button[data-a]'); if (m) { $('orgFullMenu').classList.add('hide'); fullAct(m.dataset.a); return; }
      const pmb = e.target.closest('#orgFullMenu button[data-fid], #orgFullMenu button[data-fm]'); if (pmb) { $('orgFullMenu').classList.add('hide'); fullMenuDo(pmb); return; }
      const b = e.target.closest('button[data-f]'); if (!b) return; const f = b.dataset.f;
      if (f === 'close') closeFull();
      else if (f === 'prev' && FULL > 0) openFull(FULL - 1);
      else if (f === 'next' && FULL < ORG.work.length - 1) openFull(FULL + 1);
      else if (f === 'menu') fullMenu(b);
    });
    document.addEventListener('keydown', e => {
      if ($('orgFull').classList.contains('hide') || !$('cropM').classList.contains('hide')) return;   // the crop window or a dialog on top takes the key
      if (e.key === 'Escape') closeFull(); else if (e.key === 'ArrowRight') openFull(Math.min(FULL + 1, ORG.work.length - 1)); else if (e.key === 'ArrowLeft') openFull(Math.max(FULL - 1, 0));
    });
  }
  o.classList.remove('hide'); renderFull();
}
function closeFull() { $('orgFull').classList.add('hide'); $('orgFullMenu').classList.add('hide'); }
async function renderFull() {
  const w = ORG.work; if (FULL >= w.length) FULL = w.length - 1;
  const p = w[FULL], tok = ++FULL_TOKEN;
  $('orgFullT').textContent = `Page ${FULL + 1} of ${w.length}${p.blank ? ' · blank' : ''}`;
  const url = await thumb(p, 1100);
  if (tok === FULL_TOKEN) $('orgFullImg').src = url;
}
const FULL_SKIP = ['orgAdd', 'orgBlank', 'orgRev', 'orgRotAll', 'orgReset', 'orgOrig', 'orgSave'];   // job-wide: not offered for one page
const FULL_SKIP_M = ['keep', 'rotccw'];
function fullMenu(btn) {
  const m = $('orgFullMenu');
  if (!m.classList.contains('hide')) { m.classList.add('hide'); return; }
  const pm = [...$('orgMenuList').querySelectorAll('h4, button')].filter(b => b.tagName === 'H4' || (!FULL_SKIP.includes(b.id) && !FULL_SKIP_M.includes(b.dataset.m)));
  m.innerHTML = pageItems(ORG.work[FULL]).map(([a, t]) => `<button type="button" data-a="${a}">${t}</button>`).join('') + '<h4>Page menu</h4>' +
    pm.map(b => b.tagName === 'H4' ? '' : `<button type="button" data-fid="${b.id || ''}" data-fm="${b.dataset.m || ''}">${b.textContent.trim()}</button>`).join('');
  m.classList.remove('hide');
  const r = btn.getBoundingClientRect(); m.style.left = Math.max(8, r.right - 250) + 'px'; m.style.top = (r.bottom + 4) + 'px';
}
function fullMenuDo(b) {   // a Page menu command, run on this page only (the range box is set to it for the command, then restored)
  if (b.dataset.fid === 'orgCrop') { openCrop(FULL); return; }
  const r = $('orgRange'), old = r.value; r.value = String(FULL + 1); ORG.sel = new Set([FULL]);
  try { orgMenuDo(b.dataset.fm); } finally { r.value = old; }
  renderFull();
}
function fullAct(a) {
  if (a === 'ext') { closeFull(); orgAct(FULL, a); return; }
  ORG.sel = new Set([FULL]);
  orgAct(FULL, a);
  if (a === 'left' && FULL > 0) FULL--; else if (a === 'right' && FULL < ORG.work.length - 1) FULL++;
  renderFull();
}

// ---- Document prep: a new document made from the pages of a PDF (folded cards, side-by-side spreads, single pages) ----
const PREP = { items: [], out: null, src: null };
const PREP_PRESETS = {
  card: { name: 'Card', slots: ['Front cover', 'Inside left', 'Inside right', 'Back cover'], outs: [[3, 0], [1, 2]] },   // outside spread: back | front; inside spread: left | right
  spread: { name: 'Sheet', slots: ['Left page', 'Right page'], outs: [[0, 1]] },
  single: { name: 'Page', slots: ['Page'], outs: [[0]] },
};
const prepFiles = () => st.files.filter(f => f.kind === 'pdf' && f.doc);
let PREP_LIST = [];   // the PDFs Document prep can use: the job's files, with the Edit document changes not yet applied where they are open
const prepSrcFile = () => PREP_LIST[+$('prepSrc').value] || PREP_LIST[0];
const prepPre = () => PREP_PRESETS[$('prepPreset').value];
const prepN = () => prepSrcFile().doc.getPageCount();
async function prepOpen() {
  const pf = prepFiles();
  if (!pf.length) { toast('Add a PDF first: Document prep works on the pages of a PDF.'); return; }
  // changes made in Edit document but not yet applied are applied first (same as Apply to document), so prep reads the edited file
  let edited = null;   // the job file that Edit document is working on; Document prep starts on it
  if (!$('org').classList.contains('hide') && ORG.f) {
    const f = ORG.f, at = st.files.indexOf(f);
    if (ORG.hist.length) {
      try { await replaceFile(f, await buildEdited()); }
      catch (e) { toast(`Could not apply the Edit document changes: ${e.message || e}`); return; }
      toast(`${f.name} edited · changes applied before Document prep`);
    }
    if (at >= 0) edited = st.files[at];   // replaceFile put the edited file at the same place
  }
  const files = prepFiles();
  PREP_LIST = files.map(f => ({ ...f, real: f }));
  $('prepSrc').innerHTML = PREP_LIST.map((f, i) => `<option value="${i}">${esc(f.name)} · ${f.doc.getPageCount()} pages</option>`).join('');
  const pick = edited ? files.indexOf(edited) : -1;
  if (pick >= 0) $('prepSrc').value = String(pick);
  $('prepM').classList.remove('hide'); prepFillInOrder();
}
function prepClose() { $('prepM').classList.add('hide'); }
function prepFillInOrder() {   // the pages in order, one page per slot; slots past the last page stay blank
  const n = prepN(), k = prepPre().slots.length, items = Math.max(1, Math.ceil(n / k));
  PREP.items = Array.from({ length: items }, (_, i) => Array.from({ length: k }, (_, j) => (i * k + j < n ? i * k + j : null)));
  prepPaint();
}
function prepChanged() { PREP.out = null; $('prepDl').disabled = true; $('prepUse').disabled = true; prepSummary(); }
function prepSummary() {
  const n = prepN(), outs = prepOutputs(), used = new Set(PREP.items.flat().filter(v => v != null));
  const notUsed = Array.from({ length: n }, (_, p) => p).filter(p => !used.has(p)).map(p => p + 1);
  $('prepInfo').textContent = `${PREP.items.length} ${prepPre().name.toLowerCase()}${PREP.items.length === 1 ? '' : 's'} · ${outs.length} output page${outs.length === 1 ? '' : 's'}`;
  $('prepSum').textContent = `Uses ${used.size} of ${n} pages.` + (notUsed.length ? ` Not used: ${notUsed.length > 12 ? notUsed.slice(0, 12).join(', ') + '…' : notUsed.join(', ')}.` : '');
}
function prepPaint() {
  const n = prepN(), P = prepPre();
  const opts = sel => '<option value="">— blank —</option>' + Array.from({ length: n }, (_, p) => `<option value="${p}"${sel === p ? ' selected' : ''}>Page ${p + 1}</option>`).join('');
  $('prepRows').innerHTML = PREP.items.map((it, i) => `<div class="preprow"><span class="prepnum">${P.name} ${i + 1}</span>` +
    P.slots.map((s, j) => `<label class="f"><span>${s}</span><select data-i="${i}" data-j="${j}">${opts(it[j])}</select></label>`).join('') +
    `<button class="btn" type="button" data-rm="${i}">Remove</button></div>`).join('');
  prepChanged();
}
function prepOutputs() {   // each output page: the source page (or null for blank) for each of its two halves or its single slot
  const P = prepPre(), outs = [];
  for (const it of PREP.items) for (const o of P.outs) outs.push(o.map(j => it[j] ?? null));
  return outs;
}
async function prepCreate() {
  const f = prepSrcFile(), srcDoc = f.doc, outs = prepOutputs();
  if (!outs.length) return;
  const out = await PDFLib.PDFDocument.create();
  // copy only the source pages the layout uses, so a big file does not double in memory
  const need = [...new Set(outs.flat().filter(s => s != null))].sort((a, b) => a - b);
  const copiedList = await out.copyPages(srcDoc, need), copied = [];
  need.forEach((s, j) => copied[s] = copiedList[j]);
  const sizes = srcDoc.getPages().map(p => p.getSize()), emb = [];
  for (const slots of outs) {
    const used = slots.filter(s => s != null);
    const pw = Math.max(1, ...used.map(s => sizes[s].width)), ph = Math.max(1, ...used.map(s => sizes[s].height));
    const page = out.addPage([pw * slots.length, ph]);
    for (let k = 0; k < slots.length; k++) {
      const s = slots[k]; if (s == null) continue;
      if (!emb[s]) emb[s] = await out.embedPage(copied[s]);
      const e = emb[s];
      page.drawPage(e, { x: k * pw + (pw - e.width) / 2, y: (ph - e.height) / 2 });
    }
  }
  PREP.out = await out.save(); PREP.src = f.real || f;
  $('prepDl').disabled = false; $('prepUse').disabled = false;
  toast(`Created ${outs.length} page${outs.length === 1 ? '' : 's'}`);
}
$('prepDoc').addEventListener('click', prepOpen);
$('prepClose').addEventListener('click', prepClose);
$('prepM').addEventListener('click', e => { if (e.target.id === 'prepM') prepClose(); });
$('prepSrc').addEventListener('change', prepFillInOrder);
$('prepPreset').addEventListener('change', prepFillInOrder);
$('prepFill').addEventListener('click', prepFillInOrder);
$('prepAdd').addEventListener('click', () => { PREP.items.push(Array.from({ length: prepPre().slots.length }, () => null)); prepPaint(); });
$('prepRows').addEventListener('change', e => { const s = e.target.closest('select[data-i]'); if (!s) return; PREP.items[+s.dataset.i][+s.dataset.j] = s.value === '' ? null : +s.value; prepChanged(); });
$('prepRows').addEventListener('click', e => { const b = e.target.closest('button[data-rm]'); if (!b) return; PREP.items.splice(+b.dataset.rm, 1); if (!PREP.items.length) PREP.items.push(Array.from({ length: prepPre().slots.length }, () => null)); prepPaint(); });
$('prepCreate').addEventListener('click', async () => { try { await prepCreate(); } catch (e) { toast(`Document prep failed: ${e.message || e}`); } });
$('prepDl').addEventListener('click', () => { if (PREP.out) saveFile(PREP.src.name.replace(/\.pdf$/i, '') + '-prep.pdf', PREP.out, 'application/pdf'); });
$('prepUse').addEventListener('click', async () => {
  if (!PREP.out || !PREP.src || !st.files.includes(PREP.src)) { toast('Create the document first, then use it.'); return; }
  await replaceFile(PREP.src, PREP.out); prepClose(); toast('The job now uses the new document');
});
document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', reqCue) : reqCue();

// Export cue: the Export button on the section rail lights up in the module colour when the options are scrolled to the end
(() => {
  const ticket = document.querySelector('aside.ticket');
  const exp = () => [...document.querySelectorAll('main>.mrail .mrb')].find(b => b.textContent.trim() === 'Export');
  if (!ticket) return;
  const paint = () => { const b = exp(), rail = document.querySelector('main>.mrail'); if (!b) return; const can = ticket.scrollHeight > ticket.clientHeight + 8; const end = can && ticket.scrollTop + ticket.clientHeight >= ticket.scrollHeight - 8;  /* 7.19.11: only when the list scrolls and is at the bottom */ b.classList.toggle('cue', end); if (rail) rail.classList.toggle('atend', end); };
  ticket.addEventListener('scroll', paint, { passive: true });
  window.addEventListener('resize', paint);
  new MutationObserver(paint).observe(ticket, { childList: true, subtree: true });
  paint();
})();
}
