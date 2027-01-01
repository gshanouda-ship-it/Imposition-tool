// Tab creation (8.2.7): index tabs for binders and dividers.
// Each page is 9 x 11 in: an 8.5 x 11 in blank area, then a 0.5 in tab band on the right.
// One page per tab: 5, 8 or 10 tabs make a PDF of 5, 8 or 10 pages, each with only its own tab in its place.
const TB = { P: 5, n: 5, font: 'Arial', pt: 14, cur: 0, labels: ['Tab 1', 'Tab 2', 'Tab 3', 'Tab 4', 'Tab 5', 'Tab 6', 'Tab 7', 'Tab 8', 'Tab 9', 'Tab 10'] };
// Windows default fonts offered first; the computer's own fonts are listed after them when the app can read them
const TB_WIN_FONTS = ['Arial', 'Calibri', 'Cambria', 'Candara', 'Consolas', 'Constantia', 'Corbel', 'Courier New', 'Georgia', 'Segoe UI', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana'];
// when the computer's fonts cannot be read (for example in a browser), the closest standard PDF font is used
const TB_STD = { Arial: 'Helvetica', Calibri: 'Helvetica', Candara: 'Helvetica', Corbel: 'Helvetica', 'Segoe UI': 'Helvetica', Tahoma: 'Helvetica', 'Trebuchet MS': 'Helvetica', Verdana: 'Helvetica', Cambria: 'TimesRoman', Constantia: 'TimesRoman', Georgia: 'TimesRoman', 'Times New Roman': 'TimesRoman', 'Courier New': 'Courier', Consolas: 'Courier' };
const TB_SIZE_MAX = 25;   // the largest size that fits the 0.5 in band
const TB_MAX_PAGES = 60;
const TB_ICON_PLUS = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
const TB_ICON_MINUS = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg>';
const TB_PAGE_W = 648, TB_PAGE_H = 792, TB_BAND = 36, TB_CONTENT = 612;   // points: 1 in = 72 pt
const tbClean = s => String(s || '').replace(/[^\x20-\x7E\xA0-\xFF]/g, '?').trim();
// the installed font for a family, when the computer's fonts are readable
function tbSysFont(family) {
  if (typeof SYS === 'undefined' || !SYS.list) return null;
  return SYS.list.find(f => f.family === family && f.style === 'Regular') || SYS.list.find(f => f.family === family) || null;
}
const tbCss = () => '"' + TB.font + '"';
// the largest size that fits the band thickness, then shrinks (to 5 pt) until the text fits the tab length;
// text that still does not fit is cut with "..." and the tab is listed in the warning
function tbFit(text, measure, ptMax, tabLen) {
  const avail = tabLen - 12;
  let s = Math.min(ptMax, (TB_BAND - 6) / 1.2);
  while (s > 5 && measure(text, s) > avail) s -= 0.5;
  let t = text, cut = false;
  if (measure(t, s) > avail) {
    cut = true;
    while (t.length > 1 && measure(t + '...', s) > avail) t = t.slice(0, -1);
    t = t.trimEnd() + '...';
  }
  return { size: s, text: t, cut };
}
// the preview: one page at sc pixels per point
function tbDraw(ctx, k, sc) {
  const W = TB_PAGE_W * sc, H = TB_PAGE_H * sc, h = TB_PAGE_H / TB.P, bandX = TB_CONTENT * sc, tabH = h * sc, y0 = (k % TB.P) * tabH;
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#c9c6bb'; ctx.lineWidth = 1; ctx.strokeRect(0.5, 0.5, W - 1, H - 1);
  ctx.strokeStyle = '#62646a'; ctx.strokeRect(bandX + 0.5, y0 + 0.5, TB_BAND * sc - 1, tabH - 1);
  const text = tbClean(TB.labels[k]);
  if (!text) return;
  const fit = tbFit(text, (t, s) => { ctx.font = '100px ' + tbCss(); return ctx.measureText(t).width * s / 100; }, TB.pt, h);
  const shown = fit.text;
  ctx.font = (fit.size * sc) + 'px ' + tbCss();
  const tw = ctx.measureText(shown).width;
  ctx.save();
  ctx.translate(bandX + TB_BAND * sc / 2, y0 + tabH);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = '#1b1a1a'; ctx.textBaseline = 'middle';
  ctx.fillText(shown, (tabH - tw) / 2, 0);
  ctx.restore();
}
function tbPaint() {
  const cv = $('tbCanvas'); if (!cv) return;
  if (TB.cur >= TB.n) TB.cur = TB.n - 1;
  tbDraw(cv.getContext('2d'), TB.cur, 0.5);
  $('tbPage').textContent = 'Page ' + (TB.cur + 1) + ' of ' + TB.n;
  $('tbPrev').disabled = TB.cur === 0; $('tbNext').disabled = TB.cur === TB.n - 1;
  const cutTabs = [], smaller = [];
  const c = document.createElement('canvas').getContext('2d');
  for (let i = 0; i < TB.n; i++) {
    const t = tbClean(TB.labels[i]); if (!t) continue;
    const fit = tbFit(t, (x, s) => { c.font = '100px ' + tbCss(); return c.measureText(x).width * s / 100; }, TB.pt, TB_PAGE_H / TB.P);
    if (fit.cut) cutTabs.push(i + 1); else if (fit.size < Math.min(TB.pt, TB_SIZE_MAX)) smaller.push((i + 1) + ' (' + fit.size + ' pt)');
  }
  const msgs = [];
  if (cutTabs.length) msgs.push('Text is cut on tab ' + cutTabs.join(', ') + ' because it is too long for the tab. Shorten it to show it in full.');
  if (smaller.length) msgs.push('Smaller to fit: tab ' + smaller.join(', ') + '.');
  const w = $('tbWarn'); w.textContent = msgs.join(' '); w.classList.toggle('hide', !msgs.length);
}
function tbLabels() {
  const box = $('tbLabels'); box.innerHTML = '';
  for (let i = 0; i < TB.n; i++) {
    const row = document.createElement('div'); row.className = 'tb-row';
    const lab = document.createElement('label'); lab.className = 'f';
    const sp = document.createElement('span'); sp.textContent = 'Tab ' + (i + 1) + (i < TB.P ? '' : ' (added)');
    const inp = document.createElement('input');
    inp.type = 'text'; inp.value = TB.labels[i] || ''; inp.maxLength = 60;
    inp.addEventListener('input', () => { TB.labels[i] = inp.value; tbPaint(); });
    lab.appendChild(sp); lab.appendChild(inp); row.appendChild(lab);
    if (i >= TB.P) {
      const rm = document.createElement('button');
      rm.type = 'button'; rm.className = 'tb-rm'; rm.setAttribute('aria-label', 'Remove tab ' + (i + 1)); rm.title = 'Remove tab ' + (i + 1);
      rm.innerHTML = TB_ICON_MINUS;
      rm.addEventListener('click', () => tbRemove(i));
      row.appendChild(rm);
    }
    box.appendChild(row);
  }
  const add = document.createElement('button');
  add.type = 'button'; add.className = 'tb-add'; add.disabled = TB.n >= TB_MAX_PAGES;
  add.innerHTML = TB_ICON_PLUS + '<span>Add tab</span>';
  add.addEventListener('click', tbAdd);
  box.appendChild(add);
}
function tbAdd() {
  if (TB.n >= TB_MAX_PAGES) return;
  TB.labels[TB.n] = 'Tab ' + (TB.n + 1);
  TB.n++;
  tbLabels(); tbPaint();
  const inputs = $('tbLabels').querySelectorAll('input'); if (inputs.length) inputs[inputs.length - 1].focus();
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
      const fit = tbFit(text, (t, s) => font.widthOfTextAtSize(t, s), TB.pt, h);
      const size = fit.size, shown = fit.text, tw = font.widthOfTextAtSize(shown, size);
      page.drawText(shown, { x: TB_CONTENT + TB_BAND / 2 + size * 0.35, y: bottom + (h - tw) / 2, size, font, color: PDFLib.rgb(0.1, 0.1, 0.1), rotate: PDFLib.degrees(90) });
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
  $('tbPrev').addEventListener('click', () => { if (TB.cur > 0) { TB.cur--; tbPaint(); } });
  $('tbNext').addEventListener('click', () => { if (TB.cur < TB.n - 1) { TB.cur++; tbPaint(); } });
  $('tbExport2').addEventListener('click', tbExport);
  document.querySelectorAll('#tabRoot .sec > h2').forEach(h => h.addEventListener('click', () => h.parentElement.classList.toggle('closed')));
  seg.forEach(x => x.setAttribute('aria-pressed', +x.dataset.n === TB.P ? 'true' : 'false'));
  tbRail(); tbLabels(); tbPaint();
}
if (typeof MODE !== 'undefined' && MODE === 'tabs') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', tbInit); else tbInit(); }
