// Tab creation (8.2.7): index tabs for binders and dividers.
// Each page is 9 x 11 in: an 8.5 x 11 in blank area, then a 0.5 in tab band on the right.
// One page per tab: 5, 8 or 10 tabs make a PDF of 5, 8 or 10 pages, each with only its own tab in its place.
// 8.2.9: several lines of text per tab, zoom and an All tabs view in the preview, click a tab to select it.
const TB = { P: 5, n: 5, font: 'Arial', pt: 14, cur: 0, view: 'page', zoom: 'fit', labels: ['Tab 1', 'Tab 2', 'Tab 3', 'Tab 4', 'Tab 5', 'Tab 6', 'Tab 7', 'Tab 8', 'Tab 9', 'Tab 10'] };
// Windows default fonts offered first; the computer's own fonts are listed after them when the app can read them
const TB_WIN_FONTS = ['Arial', 'Calibri', 'Cambria', 'Candara', 'Consolas', 'Constantia', 'Corbel', 'Courier New', 'Georgia', 'Segoe UI', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana'];
// when the computer's fonts cannot be read (for example in a browser), the closest standard PDF font is used
const TB_STD = { Arial: 'Helvetica', Calibri: 'Helvetica', Candara: 'Helvetica', Corbel: 'Helvetica', 'Segoe UI': 'Helvetica', Tahoma: 'Helvetica', 'Trebuchet MS': 'Helvetica', Verdana: 'Helvetica', Cambria: 'TimesRoman', Constantia: 'TimesRoman', Georgia: 'TimesRoman', 'Times New Roman': 'TimesRoman', 'Courier New': 'Courier', Consolas: 'Courier' };
const TB_SIZE_MAX = 25;   // the largest size that fits the 0.5 in band on one line
const TB_MAX_PAGES = 60;
const TB_MAX_LINES = 5;   // the most lines that fit across the band at the smallest size
const TB_LEAD = 1.1;      // line spacing, as a multiple of the text size
const TB_CAP = 0.72;      // the height of capital letters, as a multiple of the text size
const TB_ZOOMS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4];   // 1 = actual size (96 dpi)
const TB_ICON_PLUS = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
const TB_ICON_MINUS = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg>';
const TB_PAGE_W = 648, TB_PAGE_H = 792, TB_BAND = 36, TB_CONTENT = 612;   // points: 1 in = 72 pt
// All tabs: the full page, with every tab in one column on its band; the active tab is pulled forward to the left
const TB_TAB_GAP = 4, TB_ACTIVE_DX = 8;
// keeps line breaks (the user presses Enter for a new line); other odd characters become "?"
const tbClean = s => String(s || '').replace(/\r\n?/g, '\n').replace(/[^\n\x20-\x7E\xA0-\xFF]/g, '?').split('\n').map(l => l.trim()).join('\n').replace(/^\n+|\n+$/g, '');
// the installed font for a family, when the computer's fonts are readable
function tbSysFont(family) {
  if (typeof SYS === 'undefined' || !SYS.list) return null;
  return SYS.list.find(f => f.family === family && f.style === 'Regular') || SYS.list.find(f => f.family === family) || null;
}
const tbCss = () => '"' + TB.font + '"';
// Lays the text out for one tab at the size chosen: each line of text is wrapped at the tab length, and the lines stack
// across the 0.5 in band (line 1 on the left). The size is never changed. Lines that do not fit the band are cut with "..."
// and the tab is listed in the warning.
function tbLayout(text, measure, size, tabLen) {
  const avail = tabLen - 12, s = size;
  const wrap = para => {
    const out = [];
    let cur = '';
    para.split(' ').forEach(w => {
      const cand = cur ? cur + ' ' + w : w;
      if (measure(cand, s) <= avail) { cur = cand; return; }
      if (cur) out.push(cur);
      let rest = w;
      while (measure(rest, s) > avail && rest.length > 1) {
        let n = rest.length - 1;
        while (n > 1 && measure(rest.slice(0, n), s) > avail) n--;
        out.push(rest.slice(0, n)); rest = rest.slice(n);
      }
      cur = rest;
    });
    out.push(cur);
    return out;
  };
  let lines = [];
  (text ? text.split('\n') : []).forEach(p => { lines = lines.concat(p.trim() ? wrap(p) : ['']); });
  const inner = TB_BAND - 4;   // the width across the band the lines may use, in points
  const maxN = Math.max(1, Math.floor((inner - s * TB_CAP) / (s * TB_LEAD)) + 1);
  const fits = lines.length <= maxN;
  if (fits) return { size: s, lines, cut: false };
  lines = lines.slice(0, maxN);
  const last = lines.length - 1;
  let t = lines[last];
  while (t.length > 1 && measure(t + '...', s) > avail) t = t.slice(0, -1);
  lines[last] = t.trimEnd() + '...';
  return { size: s, lines, cut: true };
}
// the preview of one page at sc pixels per point; the tab band is drawn with its own text lines
function tbDraw(ctx, k, sc) {
  const W = TB_PAGE_W * sc, H = TB_PAGE_H * sc, h = TB_PAGE_H / TB.P, bandX = TB_CONTENT * sc, tabH = h * sc, y0 = (k % TB.P) * tabH;
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#c9c6bb'; ctx.lineWidth = 1; ctx.strokeRect(0.5, 0.5, W - 1, H - 1);
  ctx.strokeStyle = '#62646a'; ctx.strokeRect(bandX + 0.5, y0 + 0.5, TB_BAND * sc - 1, tabH - 1);
  const text = tbClean(TB.labels[k]);
  if (!text) return;
  const lay = tbLayout(text, (t, s) => { ctx.font = '100px ' + tbCss(); return ctx.measureText(t).width * s / 100; }, TB.pt, h);
  ctx.font = (lay.size * sc) + 'px ' + tbCss();
  ctx.fillStyle = '#1b1a1a'; ctx.textBaseline = 'middle';
  const lineH = lay.size * TB_LEAD * sc, nl = lay.lines.length;
  lay.lines.forEach((line, i) => {
    const tw = ctx.measureText(line).width;
    ctx.save();
    ctx.translate(bandX + TB_BAND * sc / 2, y0 + tabH);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(line, (tabH - tw) / 2, (i - (nl - 1) / 2) * lineH);
    ctx.restore();
  });
}
// the preview scale in pixels per point: the chosen zoom, or a fit to the preview window
function tbScale() {
  const view = $('tbView');
  if (TB.zoom !== 'fit') return TB.zoom * 96 / 72;
  const vw = view && view.clientWidth ? view.clientWidth - 48 : 600;
  const vh = view && view.clientHeight ? view.clientHeight - 48 : 700;
  // the whole page (All tabs: the full column of tabs too) fits the window at Fit
  const s = Math.min(vw / TB_PAGE_W, vh / (TB.view === 'all' ? tbStripH() : TB_PAGE_H));
  return Math.max(0.2, s);
}
// the zoom shown as a percentage of actual size (1 = 100%)
const tbMult = () => tbScale() / (96 / 72);
// sets a canvas to the scale, sharp on high-density screens, and returns its 2d context
function tbSize(cv, sc, wpt, hpt) {
  const dpr = window.devicePixelRatio || 1;
  wpt = wpt || TB_PAGE_W; hpt = hpt || TB_PAGE_H;
  cv.style.width = (wpt * sc) + 'px'; cv.style.height = (hpt * sc) + 'px';
  cv.width = Math.round(wpt * sc * dpr); cv.height = Math.round(hpt * sc * dpr);
  const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}
// tab height and the gap between tabs in the column, in points
const tbTabH = () => TB_PAGE_H / TB.P;
const tbStripH = () => TB.n * tbTabH() + Math.max(0, TB.n - 1) * TB_TAB_GAP;
// All tabs: the full page with every tab in one column on its band; the active tab is drawn last, pulled forward to the left
function tbDrawStrip(ctx, sc) {
  const h = tbTabH(), H = tbStripH();
  ctx.clearRect(0, 0, TB_PAGE_W * sc, H * sc);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, TB_PAGE_W * sc, H * sc);
  ctx.strokeStyle = '#c9c6bb'; ctx.lineWidth = 1; ctx.strokeRect(0.5, 0.5, TB_PAGE_W * sc - 1, H * sc - 1);
  const draw = (k) => {
    const y = k * (h + TB_TAB_GAP), active = k === TB.cur;
    const x = active ? TB_CONTENT - TB_ACTIVE_DX : TB_CONTENT, w = TB_BAND + (active ? TB_ACTIVE_DX : 0);
    ctx.fillStyle = active ? '#e4ecdb' : '#ffffff';
    ctx.fillRect(x * sc, y * sc, w * sc, h * sc);
    ctx.strokeStyle = active ? '#5d6e4f' : '#62646a'; ctx.lineWidth = active ? 1.6 : 0.8;
    ctx.strokeRect(x * sc, y * sc, w * sc, h * sc);
    const typed = tbClean(TB.labels[k]);
    const text = typed || ('Tab ' + (k + 1));
    const lay = tbLayout(text, (t, s) => { ctx.font = '100px ' + tbCss(); return ctx.measureText(t).width * s / 100; }, TB.pt, h);
    ctx.font = (lay.size * sc) + 'px ' + tbCss();
    ctx.fillStyle = typed ? '#1b1a1a' : '#9a9ca3'; ctx.textBaseline = 'middle';
    const cx = x + w / 2, lineH = lay.size * TB_LEAD * sc, nl = lay.lines.length;
    lay.lines.forEach((line, i) => {
      const tw = ctx.measureText(line).width;
      ctx.save();
      ctx.translate(cx * sc, (y + h) * sc);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(line, (h * sc - tw) / 2, (i - (nl - 1) / 2) * lineH);
      ctx.restore();
    });
  };
  for (let k = 0; k < TB.n; k++) if (k !== TB.cur) draw(k);
  draw(TB.cur);
}
// the tab under a click on the All tabs column
function tbStripClick(e) {
  const cv = $('tbStrip'); const r = cv.getBoundingClientRect();
  const sc = r.height / tbStripH();
  const ypt = (e.clientY - r.top) / sc, xpt = (e.clientX - r.left) / sc, step = tbTabH() + TB_TAB_GAP;
  const k = Math.floor(ypt / step);
  if (xpt < TB_CONTENT - TB_ACTIVE_DX || k < 0 || k >= TB.n || ypt - k * step > tbTabH()) return;
  tbSelect(k, false);
}
// brings the selected tab to the top of the preview
function tbScrollTo(k) {
  const view = $('tbView'), cv = $('tbStrip'); if (!view || !cv) return;
  const sc = tbScale();
  const top = view.scrollTop + (cv.getBoundingClientRect().top - view.getBoundingClientRect().top) + k * (tbTabH() + TB_TAB_GAP) * sc - 12;
  view.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
}
function tbPaint(opts) {
  const view = $('tbView'); if (!view) return;
  opts = opts || {};
  if (TB.cur >= TB.n) TB.cur = TB.n - 1;
  const all = TB.view === 'all';
  const sc = tbScale();
  view.classList.toggle('allmode', all);
  $('tbPageBox').classList.toggle('hide', all);
  $('tbAll').classList.toggle('hide', !all);
  if (!all) {
    tbDraw(tbSize($('tbCanvas'), sc), TB.cur, sc);
    $('tbPage').textContent = 'Page ' + (TB.cur + 1) + ' of ' + TB.n;
  } else {
    tbDrawStrip(tbSize($('tbStrip'), sc, TB_PAGE_W, tbStripH()), sc);
    $('tbPage').textContent = 'Tab ' + (TB.cur + 1) + ' of ' + TB.n;
    if (opts.scroll) tbScrollTo(TB.cur);
  }
  $('tbPrev').disabled = TB.cur === 0; $('tbNext').disabled = TB.cur === TB.n - 1;
  $('tbViewSeg').querySelectorAll('[data-v]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === TB.view ? 'true' : 'false'));
  tbZoomSync();
  tbMark();
  const cutTabs = [];
  const c = document.createElement('canvas').getContext('2d');
  for (let i = 0; i < TB.n; i++) {
    const t = tbClean(TB.labels[i]); if (!t) continue;
    const lay = tbLayout(t, (x, s) => { c.font = '100px ' + tbCss(); return c.measureText(x).width * s / 100; }, TB.pt, TB_PAGE_H / TB.P);
    if (lay.cut) cutTabs.push(i + 1);
  }
  const msgs = [];
  if (cutTabs.length) msgs.push('Text does not fit on tab ' + cutTabs.join(', ') + ' at this size, so it is cut. Shorten it, or lower the text size, to show it in full.');
  const w = $('tbWarn'); w.textContent = msgs.join(' '); w.classList.toggle('hide', !msgs.length);
}
// the zoom menu shows the current zoom, or "fit"; a zoom that is not on the list gets its own entry
function tbZoomSync() {
  const sel = $('tbZSel'); if (!sel) return;
  const z = TB.zoom;
  let tmp = [...sel.options].find(o => o.dataset.tmp !== undefined);
  if (z !== 'fit' && !TB_ZOOMS.includes(z)) {
    if (!tmp) { tmp = document.createElement('option'); tmp.dataset.tmp = ''; sel.appendChild(tmp); }
    tmp.value = String(z); tmp.textContent = Math.round(z * 100) + '%';
  } else if (tmp) tmp.remove();
  sel.value = z === 'fit' ? 'fit' : String(z);
  $('tbZFit').setAttribute('aria-pressed', z === 'fit' ? 'true' : 'false');
}
function tbSetZoom(z) { TB.zoom = z; tbPaint(); }
// one step in or out through the zoom levels, starting from the current zoom
function tbZoomStep(dir) {
  const cur = TB.zoom === 'fit' ? tbMult() : TB.zoom;
  let next = null;
  if (dir > 0) next = TB_ZOOMS.find(z => z > cur + 1e-3);
  else { const below = TB_ZOOMS.filter(z => z < cur - 1e-3); next = below.length ? below[below.length - 1] : null; }
  if (next !== null) tbSetZoom(next);
}
// marks the selected tab in the list of text and makes its row visible
function tbMark(scrollRow) {
  const rows = document.querySelectorAll('#tbLabels .tb-row');
  rows.forEach(r => r.classList.toggle('cur', +r.dataset.k === TB.cur));
  if (scrollRow) { const r = [...rows].find(x => +x.dataset.k === TB.cur); if (r) r.scrollIntoView({ block: 'nearest' }); }
}
// selects a tab: the preview shows it and its row in the list is highlighted
function tbSelect(k, fromList) {
  if (k < 0 || k >= TB.n) return;
  TB.cur = k;
  tbPaint({ scroll: true });
  if (!fromList) tbMark(true);
}
// autosizes a text box to its lines
function tbGrow(ta) { ta.style.height = 'auto'; ta.style.height = (ta.scrollHeight + 2) + 'px'; }
function tbLabels() {
  const box = $('tbLabels'); box.innerHTML = '';
  for (let i = 0; i < TB.n; i++) {
    const row = document.createElement('div'); row.className = 'tb-row'; row.dataset.k = i;
    const lab = document.createElement('label'); lab.className = 'f';
    const sp = document.createElement('span'); sp.textContent = 'Tab ' + (i + 1) + (i < TB.P ? '' : ' (added)');
    const ta = document.createElement('textarea');
    ta.rows = 1; ta.value = TB.labels[i] || ''; ta.maxLength = 60; ta.spellcheck = false;
    ta.setAttribute('aria-label', 'Text for tab ' + (i + 1) + '. Press Enter for a new line.');
    ta.addEventListener('focus', () => tbSelect(i, true));
    ta.addEventListener('input', () => { TB.labels[i] = ta.value; tbGrow(ta); tbPaint(); });
    lab.appendChild(sp); lab.appendChild(ta); row.appendChild(lab);
    if (i >= TB.P) {
      const rm = document.createElement('button');
      rm.type = 'button'; rm.className = 'tb-rm'; rm.setAttribute('aria-label', 'Remove tab ' + (i + 1)); rm.title = 'Remove tab ' + (i + 1);
      rm.innerHTML = TB_ICON_MINUS;
      rm.addEventListener('click', () => tbRemove(i));
      row.appendChild(rm);
    }
    box.appendChild(row);
    tbGrow(ta);
  }
  const add = document.createElement('button');
  add.type = 'button'; add.className = 'tb-add'; add.disabled = TB.n >= TB_MAX_PAGES;
  add.innerHTML = TB_ICON_PLUS + '<span>Add tab</span>';
  add.addEventListener('click', tbAdd);
  box.appendChild(add);
  tbMark();
}
function tbAdd() {
  if (TB.n >= TB_MAX_PAGES) return;
  TB.labels[TB.n] = 'Tab ' + (TB.n + 1);
  TB.n++;
  tbLabels(); tbPaint();
  const areas = $('tbLabels').querySelectorAll('textarea'); if (areas.length) areas[areas.length - 1].focus();
}
function tbRemove(k) {
  if (k < TB.P || k >= TB.n) return;
  TB.labels.splice(k, 1);
  TB.n--;
  if (TB.cur >= TB.n) TB.cur = TB.n - 1;
  tbLabels(); tbPaint();
}
// the chosen Windows or computer font, embedded in the PDF; the standard font when the computer's fonts are not readable
async function tbEmbedFont(doc) {
  const sys = tbSysFont(TB.font);
  if (sys && window.fontkit && typeof sysFontBytes === 'function') {
    try {
      const bytes = await sysFontBytes(sys.postscriptName);
      doc.registerFontkit({ create: b => { const f = window.fontkit.create(b); return f.fonts ? (f.getFont(sys.postscriptName) || f.fonts[0]) : f; } });
      return await doc.embedFont(bytes, { subset: true });
    } catch (e) { /* fall through to the standard font */ }
  }
  return doc.embedFont(PDFLib.StandardFonts[TB_STD[TB.font] || 'Helvetica']);
}
async function tbExport() {
  if (typeof PDFLib === 'undefined') { toast('The PDF library is not loaded.'); return; }
  const doc = await PDFLib.PDFDocument.create();
  const font = await tbEmbedFont(doc);
  const h = TB_PAGE_H / TB.P;
  for (let k = 0; k < TB.n; k++) {
    const page = doc.addPage([TB_PAGE_W, TB_PAGE_H]);
    const bottom = TB_PAGE_H - ((k % TB.P) + 1) * h;
    page.drawRectangle({ x: TB_CONTENT, y: bottom, width: TB_BAND, height: h, borderColor: PDFLib.rgb(0.38, 0.39, 0.42), borderWidth: 0.5 });
    const text = tbClean(TB.labels[k]);
    if (text) {
      const lay = tbLayout(text, (t, s) => font.widthOfTextAtSize(t, s), TB.pt, h);
      const size = lay.size, nl = lay.lines.length, lineH = size * TB_LEAD;
      lay.lines.forEach((line, i) => {
        if (!line) return;
        const tw = font.widthOfTextAtSize(line, size);
        // rotated 90 degrees: the line's top points left, so its baseline sits to the right of the band's centre
        const x = TB_CONTENT + TB_BAND / 2 + (i - (nl - 1) / 2) * lineH + size * 0.35;
        page.drawText(line, { x, y: bottom + (h - tw) / 2, size, font, color: PDFLib.rgb(0.1, 0.1, 0.1), rotate: PDFLib.degrees(90) });
      });
    }
  }
  const bytes = await doc.save();
  await saveFile('Tabs - ' + TB.n + ' tabs.pdf', bytes, 'application/pdf');
}
const TB_RAIL = [
  { id: 'secTabs', name: 'Tabs', ico: '<rect x="4" y="3" width="11" height="18" rx="1.5"/><path d="M15 6h5M15 11h5M15 16h5"/>' },
  { id: 'secText', name: 'Text', ico: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>' },
  { id: 'secExport', name: 'Export', ico: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>' }
];
function tbRail() {
  const rail = $('tbRail'); rail.innerHTML = '';
  TB_RAIL.forEach(r => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'mrb'; b.dataset.sec = r.id;
    b.innerHTML = '<span class="mi"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + r.ico + '</svg></span><span class="ml">' + r.name + '</span>';
    b.addEventListener('click', () => {
      const sec = $(r.id); if (!sec) return;
      sec.classList.remove('closed');
      sec.scrollIntoView({ block: 'start', behavior: 'smooth' });
      rail.querySelectorAll('.mrb').forEach(x => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
    });
    rail.appendChild(b);
  });
}
function tbInit() {
  document.title = 'Tab creation · Imposition Tool';
  const seg = document.querySelectorAll('#secTabs [data-n]');
  seg.forEach(b => b.addEventListener('click', () => {
    TB.P = +b.dataset.n; TB.n = TB.P; TB.cur = 0;
    seg.forEach(x => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
    tbLabels(); tbPaint();
  }));
  const sel = $('tbFont');
  const fillFonts = () => {
    const sys = (typeof SYS !== 'undefined' && SYS.list) ? [...new Set(SYS.list.map(f => f.family))].filter(f => !TB_WIN_FONTS.includes(f)).sort() : [];
    const opt = f => { const o = document.createElement('option'); o.value = f; o.textContent = f; return o; };
    sel.innerHTML = '';
    const g1 = document.createElement('optgroup'); g1.label = 'Windows default fonts';
    TB_WIN_FONTS.forEach(f => g1.appendChild(opt(f)));
    sel.appendChild(g1);
    if (sys.length) { const g2 = document.createElement('optgroup'); g2.label = 'Other fonts on this computer'; sys.forEach(f => g2.appendChild(opt(f))); sel.appendChild(g2); }
    sel.value = TB.font;
  };
  fillFonts();
  if (typeof loadSysFonts === 'function' && typeof SYS !== 'undefined' && !SYS.list) loadSysFonts(true).then(ok => { if (ok) { fillFonts(); tbPaint(); } });
  sel.addEventListener('change', () => { TB.font = sel.value; tbPaint(); });
  const pt = $('tbPt'); pt.min = 6; pt.max = TB_SIZE_MAX; pt.value = TB.pt;
  pt.addEventListener('input', () => { const v = +pt.value; if (v >= 6 && v <= TB_SIZE_MAX) { TB.pt = v; tbPaint(); } });
  // page movement: in All tabs view the selected tab is scrolled into view
  $('tbPrev').addEventListener('click', () => tbSelect(TB.cur - 1, false));
  $('tbNext').addEventListener('click', () => tbSelect(TB.cur + 1, false));
  // preview view: one page or all tabs
  $('tbViewSeg').querySelectorAll('[data-v]').forEach(b => b.addEventListener('click', () => { TB.view = b.dataset.v; tbPaint({ scroll: true }); }));
  // zoom, like the Layout preview
  $('tbZOut').addEventListener('click', () => tbZoomStep(-1));
  $('tbZIn').addEventListener('click', () => tbZoomStep(1));
  $('tbZFit').addEventListener('click', () => tbSetZoom('fit'));
  $('tbZ100').addEventListener('click', () => tbSetZoom(1));
  $('tbZSel').addEventListener('change', () => tbSetZoom(sel2zoom($('tbZSel').value)));
  const view = $('tbView');
  view.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); tbZoomStep(e.deltaY < 0 ? 1 : -1); }, { passive: false });
  window.addEventListener('resize', () => { if (MODE === 'tabs' && TB.zoom === 'fit') tbPaint(); });
  $('tbStrip').addEventListener('click', tbStripClick);
  $('tbExport2').addEventListener('click', tbExport);
  document.querySelectorAll('#tabRoot .sec > h2').forEach(h => h.addEventListener('click', () => h.parentElement.classList.toggle('closed')));
  seg.forEach(x => x.setAttribute('aria-pressed', +x.dataset.n === TB.P ? 'true' : 'false'));
  tbRail(); tbLabels(); tbPaint();
}
// a zoom menu value ("fit" or a multiple of actual size) as a zoom setting
function sel2zoom(v) { return v === 'fit' ? 'fit' : +v; }
if (typeof MODE !== 'undefined' && MODE === 'tabs') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', tbInit); else tbInit(); }
