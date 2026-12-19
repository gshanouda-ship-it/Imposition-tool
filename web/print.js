// Printing for every module. The sheet that Save makes is rendered page by page (one image per page,
// at its real size) and sent to a printer: through Windows in the desktop app, or the browser's print dialog.
const PD_KEY = 'p3i.printDefaults';   // the saved print preferences (Save as my defaults)
const PD_DEF = { printer: '', ask: true, copies: 1, collate: true, pages: 'all', range: '', scale: 'fit', pct: 100, orient: 'auto', margin: 'small', colour: 'colour', quality: '300', border: false };
const pdDesk = () => { const d = deskApi(); return d && typeof d.print === 'function' ? d : null; };
function pdLoad() { try { return Object.assign({}, PD_DEF, JSON.parse(localStorage.getItem(PD_KEY) || '{}')); } catch (e) { return Object.assign({}, PD_DEF); } }
function pdSave(o) { try { localStorage.setItem(PD_KEY, JSON.stringify(o)); } catch (e) {} }
let pdDefaultName = '';   // the Windows default printer, for the properties buttons when 'Default printer' is picked

// radio groups in the dialog
const pdRad = n => { const e = document.querySelector(`input[name="${n}"]:checked`); return e ? e.value : ''; };
const pdSetRad = (n, v) => { const e = document.querySelector(`input[name="${n}"][value="${v}"]`); if (e) e.checked = true; };

function pdHasSheet() { return MODE === 'image' ? !!IG.src : MODE === 'contour' ? !!CT.raster : !!st.out; }
function pdName() { return (MODE === 'image' ? IG.name : MODE === 'contour' ? CT.name : st.outName) || 'sheet'; }

// A page as an image on white, at its real size in inches
function pdFlat(src, iw, ih, grey) {
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  x.filter = grey ? 'grayscale(1)' : 'none';
  x.drawImage(src, 0, 0);
  return { src: c.toDataURL('image/jpeg', 0.93), iw, ih };
}
// Renders each page of a PDF at the chosen resolution
async function pdPdf(bytes, dpi, grey, onPage) {
  const doc = await pdfjsLib.getDocument({ data: bytes.slice(0), isEvalSupported: false }).promise;
  const out = [];
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      if (onPage) onPage(i, doc.numPages);
      const pg = await doc.getPage(i), base = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: dpi / 72 });
      const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
      await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      out.push(pdFlat(c, base.width / 72, base.height / 72, grey));
      pg.cleanup();
    }
  } finally { doc.destroy(); }
  return out;
}
// The sheet(s) of the current module as page images
async function pdSource(o, onPage) {
  const grey = o.colour === 'grey';
  if (MODE === 'image') {
    if (!IG.src) return null;
    const c = igRenderPic(igOpts(), 'png');   // Image Studio prints at its own resolution setting
    return [pdFlat(c, IG.inW, IG.inH, grey)];
  }
  if (MODE === 'contour') { if (!CT.raster) return null; return pdPdf(await cutPdf(true), +o.quality, grey, onPage); }
  return st.out ? pdPdf(st.out, +o.quality, grey, onPage) : null;
}

// "1-3, 5" -> zero-based page indexes
function pdRangeIdx(text, n) {
  const set = new Set();
  String(text || '').split(/[,;]/).forEach(part => {
    const m = part.trim().match(/^(\d+)\s*(?:[-–]\s*(\d+))?$/); if (!m) return;
    let a = +m[1], b = m[2] != null ? +m[2] : a; if (a > b) { const t = a; a = b; b = t; }
    for (let i = Math.max(1, a); i <= Math.min(n, b); i++) set.add(i - 1);
  });
  return [...set].sort((x, y) => x - y);
}

// The printable HTML: @page sets the sheet size; each page is one image, fitted, actual size or scaled
// The paper the sheets print on (inches), after the orientation choice
function pdSheet(pages, o) {
  let W = pages[0].iw, H = pages[0].ih;
  if (o.orient === 'portrait' && W > H) [W, H] = [H, W];
  if (o.orient === 'landscape' && W < H) [W, H] = [H, W];
  return { W, H };
}
function pdHtml(pages, o) {
  const { W, H } = pdSheet(pages, o);
  const m = { none: 0, small: 0.25, normal: 0.5 }[o.margin] || 0;
  const fit = o.scale === 'fit', k = o.scale === 'custom' ? (+o.pct || 100) / 100 : 1;
  const border = o.border ? 'outline:0.75pt solid #000;outline-offset:-0.75pt;' : '';
  const body = pages.map(p => {
    const img = fit ? `<img src="${p.src}" alt="">` : `<img src="${p.src}" alt="" style="width:${(p.iw * k).toFixed(4)}in;height:${(p.ih * k).toFixed(4)}in;${border}">`;
    return `<section class="pg">${img}</section>`;
  }).join('\n');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Print</title><style>
@page{size:${W.toFixed(4)}in ${H.toFixed(4)}in;margin:0}
html,body{margin:0;padding:0;background:#fff}
.pg{box-sizing:border-box;width:${W.toFixed(4)}in;height:${H.toFixed(4)}in;padding:${m}in;display:flex;align-items:center;justify-content:center;overflow:hidden;break-after:page;page-break-after:always}
.pg:last-child{break-after:auto;page-break-after:auto}
.pg img{display:block;${fit ? 'width:100%;height:100%;object-fit:contain;' : ''}${border}}
</style></head><body>
${body}
</body></html>`;
}

function pdRead() {
  return {
    printer: $('pdPrinter').value, ask: $('pdAsk').checked,
    copies: Math.max(1, Math.min(999, parseInt($('pdCopies').value, 10) || 1)), collate: $('pdCollate').checked,
    pages: pdRad('pdPagesR') || 'all', range: $('pdRange').value,
    scale: pdRad('pdScaleR') || 'fit', pct: Math.max(10, Math.min(400, parseFloat($('pdPct').value) || 100)),
    orient: pdRad('pdOrientR') || 'auto', margin: $('pdMargin').value, colour: $('pdGrey').checked ? 'grey' : 'colour',
    quality: $('pdQuality').value, border: $('pdBorder').checked,
  };
}
function pdPut(o) {
  $('pdPrinter').value = o.printer || '';
  $('pdAsk').checked = !!o.ask; $('pdCopies').value = o.copies; $('pdCollate').checked = !!o.collate;
  pdSetRad('pdPagesR', o.pages); $('pdRange').value = o.range; $('pdRange').disabled = o.pages !== 'range';
  pdSetRad('pdScaleR', o.scale); $('pdPct').value = o.pct; $('pdPct').disabled = o.scale !== 'custom';
  pdSetRad('pdOrientR', o.orient); $('pdMargin').value = o.margin; $('pdGrey').checked = o.colour === 'grey';
  $('pdQuality').value = o.quality; $('pdBorder').checked = !!o.border;
  $('pdQuality').disabled = MODE === 'image';
}

async function pdFillPrinters() {
  const sel = $('pdPrinter'); sel.innerHTML = '';
  const d = pdDesk();
  if (!d) { sel.add(new Option("Browser's print dialog", '')); sel.disabled = true; return; }
  let list = []; try { list = (await d.printers()) || []; } catch (e) {}
  sel.add(new Option('Default printer', ''));
  list.forEach(p => sel.add(new Option(p.display + (p.isDefault ? ' (default)' : ''), p.name)));
  pdDefaultName = ((list.find(p => p.isDefault) || list[0] || {}).name) || '';
  sel.disabled = false;
}

function pdBrowserPrint(html) {
  const f = document.createElement('iframe');
  f.setAttribute('aria-hidden', 'true');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  f.onload = () => setTimeout(() => {
    try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { toast('Could not open the print dialog'); }
    setTimeout(() => f.remove(), 60000);
  }, 300);
  document.body.appendChild(f);
  f.srcdoc = html;
}

// Preview: the first render of the sheet at screen resolution, with the sheet count and sizes
let pdPrev = [], pdPrevI = 0, pdPrevSeq = 0;
const pdIn = v => (Math.round(v * 100) / 100).toString();
function pdShowPrev() {
  const n = pdPrev.length, has = n > 0;
  $('pdPrevImg').style.display = has ? 'block' : 'none';
  if (has) $('pdPrevImg').src = pdPrev[pdPrevI].src; else $('pdPrevImg').removeAttribute('src');
  $('pdPrevMsg').textContent = has ? '' : 'Preparing preview…';
  $('pdSheetLab').textContent = `Sheet ${has ? pdPrevI + 1 : 0} of ${n}`;
  $('pdPrevPrev').disabled = pdPrevI <= 0; $('pdPrevNext').disabled = pdPrevI >= n - 1;
  pdLabels();
}
function pdLabels() {
  const o = pdRead(), p = pdPrev[0];
  if (p) {
    $("pdPaperTxt").textContent = `${E.un(p.iw)} × ${E.un(p.ih)} ${E.us()}`;
    $('pdPdfSize').textContent = `${E.un(p.iw)} × ${E.un(p.ih)} ${E.us()}`;
    $('pdSheetInfo').textContent = `${E.un(p.iw)} × ${E.un(p.ih)} ${E.us()}`;
  }
  $('pdScaleLab').textContent = o.scale === 'fit' ? 'Scale: fit to page' : o.scale === 'actual' ? 'Scale: 100%' : `Scale: ${o.pct}%`;
}
async function pdPreviewLoad() {
  const seq = ++pdPrevSeq; pdPrev = []; pdPrevI = 0; pdShowPrev();
  try { const pages = await pdSource(Object.assign(pdRead(), { quality: '72' }), null); if (seq === pdPrevSeq) pdPrev = pages || []; }
  catch (e) { pdPrev = []; }
  if (seq === pdPrevSeq) { $('pdPrevMsg').textContent = pdPrev.length ? '' : 'There is no sheet to preview.'; pdShowPrev(); }
}

function openPrint() {
  if (!pdHasSheet()) { toast(MODE === 'image' ? 'Open a picture first' : MODE === 'contour' ? 'Load a picture or PDF first' : 'There is no sheet to print yet'); return; }
  const o = pdLoad(); pdFillPrinters().then(() => pdPut(o));
  const d = pdDesk();
  ['pdCopies', 'pdCollate', 'pdAsk', 'pdPrefs'].forEach(id => { $(id).disabled = !d; });
  $('pdStatus').textContent = d ? '' : 'In a browser, the copies and printer are chosen in the print dialog.';
  $('printM').classList.remove('hide'); setTimeout(() => $('pdGo').focus(), 30);
  pdPreviewLoad();
}
function closePrint() { $('printM').classList.add('hide'); $('pdStatus').textContent = ''; }

async function pdRun() {
  const o = pdRead();
  const go = $('pdGo'), status = t => { $('pdStatus').textContent = t; };
  go.disabled = true;
  try {
    status('Preparing the sheet…');
    const pages = await pdSource(o, (i, n) => status(`Preparing page ${i} of ${n}…`));
    if (!pages || !pages.length) { status('There is no sheet to print yet.'); return; }
    let sel = pages;
    if (o.pages === 'range') {
      const idx = pdRangeIdx(o.range, pages.length);
      if (!idx.length) { status('Type the pages like 1-3, 5'); return; }
      sel = idx.map(i => pages[i]);
    }
    const html = pdHtml(sel, o), d = pdDesk();
    if (d) {
      status(o.ask ? 'Opening the print dialog…' : 'Sending to the printer…');
      // the exact sheet size goes to the printer, so the driver does not fall back to its default paper
      const { W, H } = pdSheet(sel, o);
      const r = await d.print({ html, pageW: W, pageH: H, deviceName: o.printer || '', copies: o.copies, collate: o.collate, silent: !o.ask, color: o.colour !== 'grey' });
      if (r && r.ok) { closePrint(); toast('Sent to the printer'); }
      else if (r && r.error === 'cancelled') status('Printing was cancelled.');
      else status('Could not print: ' + ((r && r.error) || 'unknown error'));
    } else {
      closePrint(); pdBrowserPrint(html); toast("Opened the browser's print dialog");
    }
  } catch (e) { console.error(e); status('Could not print: ' + (e.message || e)); }
  finally { go.disabled = false; }
}

// Printing preferences: the Windows printing preferences (driver defaults) for the chosen printer
async function pdDriver(kind) {
  const d = pdDesk(); if (!d) return;
  const name = $('pdPrinter').value || pdDefaultName;
  if (!name) { $('pdStatus').textContent = 'No printer is installed on this computer.'; return; }
  const r = await d.printerProps(name, kind);
  if (!r || !r.ok) $('pdStatus').textContent = 'Could not open the printing preferences: ' + ((r && r.error) || 'unknown error');
}

$('printBtn').addEventListener('click', openPrint);
$('pdGo').addEventListener('click', pdRun);
$('pdCancel').addEventListener('click', closePrint);
$('printM').addEventListener('click', e => { if (e.target.id === 'printM') closePrint(); });
$('pdPrefs').addEventListener('click', () => pdDriver('defaults'));
// Save as my defaults / Reset defaults (in Advanced)
$('pdSaveDef').addEventListener('click', () => { pdSave(pdRead()); $('pdStatus').textContent = 'Saved as your print defaults.'; });
$('pdResetDef').addEventListener('click', () => { try { localStorage.removeItem(PD_KEY); } catch (e) {} pdPut(PD_DEF); $('pdStatus').textContent = 'Reset to the built-in defaults.'; });
$('pdPrevPrev').addEventListener('click', () => { if (pdPrevI > 0) { pdPrevI--; pdShowPrev(); } });
$('pdPrevNext').addEventListener('click', () => { if (pdPrevI < pdPrev.length - 1) { pdPrevI++; pdShowPrev(); } });
// the enabling of the range and custom % boxes follows their radio buttons; labels follow every change
$('printM').addEventListener('change', e => {
  $('pdRange').disabled = pdRad('pdPagesR') !== 'range';
  $('pdPct').disabled = pdRad('pdScaleR') !== 'custom';
  if (e.target.name === 'pdPagesR' || e.target.name === 'pdScaleR') pdLabels();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('printM').classList.contains('hide')) closePrint(); });
