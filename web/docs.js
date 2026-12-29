/* ---- Document / PDF module. Word side: a Word-style editor (ribbon, paper page, Word, text and web page files).
   PDF side: an Acrobat-style viewer with text, highlight, rectangle, whiteout and ink annotations, page rotation and
   deletion, saved as a new PDF. The module colour is a 50/50 blend of red and blue: #7A3B80. ---- */
const DC = { view: 'word', paper: { w: 8.5, h: 11 }, orient: 'portrait', margin: 1, zoom: 1, pz: 1, pdf: null, pt: 'select', drag: null, sel: null, saved: '' };
const DC_RASTER = 150;
const dcq = id => document.getElementById(id);
const dcEsc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---- zip (for .docx): stored CRC-32 and deflate through the browser's own compression streams ----
const DC_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function dcCrc(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = DC_CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
async function dcDeflate(b) { const s = new Blob([b]).stream().pipeThrough(new CompressionStream('deflate-raw')); return new Uint8Array(await new Response(s).arrayBuffer()); }
async function dcZip(files) {
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = await dcDeflate(f.data), crc = dcCrc(f.data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(8, 8, true); lh.setUint16(12, 0x21, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, f.data.length, true); lh.setUint16(26, name.length, true);
    parts.push(new Uint8Array(lh.buffer), name, data);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint16(10, 8, true); cd.setUint16(14, 0x21, true);
    cd.setUint32(16, crc, true); cd.setUint32(20, data.length, true); cd.setUint32(24, f.data.length, true); cd.setUint16(28, name.length, true); cd.setUint32(42, off, true);
    central.push(new Uint8Array(cd.buffer), name);
    off += 30 + name.length + data.length;
  }
  let cdLen = 0; for (const c of central) cdLen += c.length;
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cdLen, true); end.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)]);
}
async function dcUnzip(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); let e = -1;
  for (let i = bytes.length - 22; i >= 0 && i > bytes.length - 70000; i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('that file is not a Word document');
  const n = dv.getUint16(e + 10, true), out = {}; let p = dv.getUint32(e + 16, true);
  for (let k = 0; k < n; k++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nlen)); p += 46 + nlen + xlen + clen;
    const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true), raw = bytes.subarray(start, start + csize);
    out[name] = method === 0 ? raw : new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  }
  return out;
}

// ---- Word: the page, its paper, and the status line ----
function dcPageEl() { return dcq('dcPage'); }
function dcPx(inches) { return Math.round(inches * 96); }
function dcApplyPaper() {
  const p = dcPageEl(), land = DC.orient === 'landscape', W = dcPx(land ? DC.paper.h : DC.paper.w), H = dcPx(land ? DC.paper.w : DC.paper.h), m = dcPx(DC.margin);
  p.style.width = W + 'px'; p.style.minHeight = H + 'px'; p.style.padding = `${m}px`; p.dataset.h = H;
  p.style.backgroundImage = `repeating-linear-gradient(to bottom, #fff 0, #fff ${H - 1}px, #c8c6c4 ${H - 1}px, #c8c6c4 ${H}px)`;
  p.style.zoom = DC.zoom; dcStatus();
}
function dcStatus() {
  const p = dcPageEl(), H = +p.dataset.h || 1056, pages = Math.max(1, Math.ceil(p.scrollHeight / H));
  const words = (p.innerText || '').trim().split(/\s+/).filter(Boolean).length;
  dcq('dcSt1').textContent = `Page ${pages} of ${pages}`;
  dcq('dcSt2').textContent = `${words} word${words === 1 ? '' : 's'}`;
  dcq('dcSt3').textContent = Math.round(DC.zoom * 100) + '%';
}
function dcZoomSet(z) { DC.zoom = Math.max(0.5, Math.min(2, Math.round(z * 100) / 100)); if (DC.view === 'word') dcApplyPaper(); else dcPdfZoom(DC.pz); dcq('dcZoomV') && (dcq('dcZoomV').textContent = Math.round(DC.zoom * 100) + '%'); }
function dcExec(cmd, val) { const p = dcPageEl(); p.focus(); document.execCommand(cmd, false, val); dcStatus(); }
function dcSetSize(pt) {
  const p = dcPageEl(); p.focus(); document.execCommand('styleWithCSS', false, false); document.execCommand('fontSize', false, '7');
  p.querySelectorAll('font[size="7"]').forEach(f => { const s = document.createElement('span'); s.style.fontSize = pt + 'pt'; s.innerHTML = f.innerHTML; f.replaceWith(s); });
  dcStatus();
}
function dcInsertHtml(h) { const p = dcPageEl(); p.focus(); document.execCommand('insertHTML', false, h); dcStatus(); }
function dcNewWord() {
  dcPageEl().innerHTML = '<p><br></p>'; dcq('dcName').textContent = 'Document1'; DC.name = 'Document1'; dcApplyPaper();
}

// ---- Word: reading a .docx, and writing one ----
const DC_W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
function dcHex(c) { const m = /rgb\((\d+),\s*(\d+),\s*(\d+)\)/.exec(c || ''); if (m) return [m[1], m[2], m[3]].map(v => (+v).toString(16).padStart(2, '0')).join(''); return String(c || '').replace('#', '').slice(0, 6); }
function dcRuns(node, fmt, out) {
  for (const c of node.childNodes) {
    if (c.nodeType === 3) { if (c.nodeValue) out.push({ t: c.nodeValue, ...fmt }); continue; }
    if (c.nodeType !== 1) continue;
    const tag = c.tagName;
    if (tag === 'BR') { out.push({ br: true }); continue; }
    const f = { ...fmt }, st = c.style;
    if (tag === 'B' || tag === 'STRONG') f.b = true;
    if (tag === 'I' || tag === 'EM') f.i = true;
    if (tag === 'U') f.u = true;
    if (tag === 'SUP') f.sup = true;
    if (tag === 'SUB') f.sub = true;
    if (tag === 'S' || tag === 'STRIKE') f.s = true;
    if (tag === 'FONT') { if (c.color) f.color = dcHex(c.color); if (c.face) f.font = c.face; }
    if (st.color) f.color = dcHex(st.color);
    if (st.fontSize) { const v = parseFloat(st.fontSize); f.pt = /px/.test(st.fontSize) ? v * 0.75 : v; }
    if (st.fontFamily) f.font = st.fontFamily.split(',')[0].replace(/["']/g, '').trim();
    if (st.fontWeight === 'bold' || +st.fontWeight >= 600) f.b = true;
    if (st.fontStyle === 'italic') f.i = true;
    if (/underline/.test(st.textDecorationLine || st.textDecoration || '')) f.u = true;
    dcRuns(c, f, out);
  }
  return out;
}
function dcRunXml(r) {
  if (r.br) return '<w:r><w:br/></w:r>';
  let rp = '';
  if (r.font) rp += `<w:rFonts w:ascii="${dcEsc(r.font)}" w:hAnsi="${dcEsc(r.font)}"/>`;
  if (r.b) rp += '<w:b/>'; if (r.i) rp += '<w:i/>'; if (r.s) rp += '<w:strike/>';
  if (r.color) rp += `<w:color w:val="${r.color}"/>`;
  if (r.pt) rp += `<w:sz w:val="${Math.round(r.pt * 2)}"/>`;
  if (r.u) rp += '<w:u w:val="single"/>';
  if (r.sup) rp += '<w:vertAlign w:val="superscript"/>'; if (r.sub) rp += '<w:vertAlign w:val="subscript"/>';
  return `<w:r>${rp ? `<w:rPr>${rp}</w:rPr>` : ''}<w:t xml:space="preserve">${dcEsc(r.t)}</w:t></w:r>`;
}
function dcParaXml(el, runs, forced) {
  const tag = el.tagName, al = (el.style && el.style.textAlign) || '';
  const jc = { center: 'center', right: 'right', justify: 'both', left: 'left' }[al];
  const lh = parseFloat((el.style && el.style.lineHeight) || ''); let pp = '';
  if (lh > 0) pp += `<w:spacing w:line="${Math.round(lh * 240)}" w:lineRule="auto"/>`;
  if (jc) pp += `<w:jc w:val="${jc}"/>`;
  const ppr = pp ? `<w:pPr>${pp}</w:pPr>` : '';
  const head = { H1: 20, H2: 16, H3: 13 }[tag];
  if (head) runs = runs.map(r => ({ ...r, b: true, pt: r.pt || head }));
  if (forced) runs = [...runs, ...forced];
  return `<w:p>${ppr}${runs.map(dcRunXml).join('')}</w:p>`;
}
function dcDocxBody() {
  const p = dcPageEl(), out = [];
  for (const el of p.childNodes) {
    if (el.nodeType === 3) { if (el.nodeValue.trim()) out.push(dcParaXml({ tagName: 'P', style: {} }, [{ t: el.nodeValue.trim() }])); continue; }
    if (el.nodeType !== 1) continue;
    const tag = el.tagName;
    if (tag === 'BR') { out.push('<w:p/>'); continue; }
    if (el.classList.contains('dc-pb')) { out.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>'); continue; }
    if (tag === 'UL' || tag === 'OL') {
      let n = 0;
      for (const li of el.children) { n++; const pre = tag === 'UL' ? '•\t' : `${n}.\t`; out.push(dcParaXml(li, [{ t: pre }, ...dcRuns(li, {}, [])])); }
      continue;
    }
    if (tag === 'TABLE') {
      for (const row of el.rows) out.push(dcParaXml(row, [{ t: [...row.cells].map(c => c.innerText.trim()).join('  |  ') }]));
      continue;
    }
    if (tag === 'HR') { out.push('<w:p><w:r><w:t xml:space="preserve">────────────────</w:t></w:r></w:p>'); continue; }
    if (tag === 'IMG') { out.push('<w:p><w:r><w:t xml:space="preserve">[picture]</w:t></w:r></w:p>'); continue; }
    const runs = dcRuns(el, {}, []);
    if (tag === 'BLOCKQUOTE') runs.forEach(r => { r.i = true; });
    out.push(dcParaXml(el, runs.length ? runs : [], null));
  }
  return out.join('') || '<w:p/>';
}
async function dcSaveDocx() {
  const W = Math.round(DC.paper.w * 1440), H = Math.round(DC.paper.h * 1440), land = DC.orient === 'landscape', m = Math.round(DC.margin * 1440);
  const body = dcDocxBody();
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document xmlns:w="${DC_W}"><w:body>${body}<w:sectPr><w:pgSz w:w="${land ? H : W}" w:h="${land ? W : H}"${land ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${m}" w:right="${m}" w:bottom="${m}" w:left="${m}" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
  const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
  const enc = new TextEncoder();
  const blob = await dcZip([{ name: '[Content_Types].xml', data: enc.encode(ct) }, { name: '_rels/.rels', data: enc.encode(rels) }, { name: 'word/document.xml', data: enc.encode(doc) }]);
  return new Uint8Array(await blob.arrayBuffer());
}
// reads paragraphs, runs (bold, italic, underline, colour, size, font), headings, alignment and tables
async function dcReadDocx(bytes) {
  const files = await dcUnzip(bytes), xml = files['word/document.xml'];
  if (!xml) throw new Error('no text found in that Word file');
  const d = new DOMParser().parseFromString(new TextDecoder().decode(xml), 'application/xml');
  const ns = (el, n) => [...el.getElementsByTagNameNS(DC_W, n)];
  const html = [];
  const para = (p) => {
    const style = (ns(p, 'pStyle')[0] || {}).getAttributeNS ? ns(p, 'pStyle')[0].getAttributeNS(DC_W, 'val') : '';
    const jc = (ns(p, 'jc')[0] || {}).getAttributeNS ? ns(p, 'jc')[0].getAttributeNS(DC_W, 'val') : '';
    let inner = '';
    for (const r of ns(p, 'r')) {
      const rp = ns(r, 'rPr')[0]; let css = '', open = '', close = '';
      const on = n => { const e = rp && ns(rp, n)[0]; return !!e && e.getAttributeNS(DC_W, 'val') !== '0' && e.getAttributeNS(DC_W, 'val') !== 'false'; };
      if (on('b')) { open += '<b>'; close = '</b>' + close; }
      if (on('i')) { open += '<i>'; close = '</i>' + close; }
      if (on('u')) { open += '<u>'; close = '</u>' + close; }
      const col = rp && ns(rp, 'color')[0]; if (col) css += `color:#${col.getAttributeNS(DC_W, 'val')};`;
      const sz = rp && ns(rp, 'sz')[0]; if (sz) css += `font-size:${(+sz.getAttributeNS(DC_W, 'val') / 2)}pt;`;
      const f = rp && ns(rp, 'rFonts')[0]; if (f) css += `font-family:${f.getAttributeNS(DC_W, 'ascii') || 'Calibri'};`;
      let txt = '';
      for (const c of r.childNodes) {
        if (c.nodeType !== 1) continue;
        if (c.localName === 't') txt += dcEsc(c.textContent);
        else if (c.localName === 'tab') txt += '&emsp;';
        else if (c.localName === 'br') txt += (c.getAttributeNS(DC_W, 'type') === 'page' ? '' : '<br>');
      }
      if (txt) inner += (css ? `<span style="${css}">` : '') + open + txt + close + (css ? '</span>' : '');
    }
    const tag = /^Heading1|^Title/.test(style) ? 'h1' : /^Heading2/.test(style) ? 'h2' : /^Heading3/.test(style) ? 'h3' : 'p';
    const al = { center: 'center', right: 'right', both: 'justify' }[jc];
    if (ns(p, 'br').some(b => b.getAttributeNS(DC_W, 'type') === 'page')) html.push('<div class="dc-pb" contenteditable="false"></div>');
    html.push(`<${tag}${al ? ` style="text-align:${al}"` : ''}>${inner || '<br>'}</${tag}>`);
  };
  const body = ns(d, 'body')[0] || d.documentElement;
  for (const el of body.children) {
    if (el.localName === 'p') para(el);
    else if (el.localName === 'tbl') for (const row of ns(el, 'tr')) { const cells = ns(row, 'tc').map(c => ns(c, 't').map(t => t.textContent).join('')); html.push(`<p>${dcEsc(cells.join('  |  '))}</p>`); }
  }
  return html.join('') || '<p><br></p>';
}
function dcTextToHtml(t) { return t.split(/\r?\n/).map(l => `<p>${l.trim() ? dcEsc(l) : '<br>'}</p>`).join('') || '<p><br></p>'; }
function dcHtmlToEditable(h) {
  const d = new DOMParser().parseFromString(h, 'text/html');
  d.querySelectorAll('script,style,iframe,object,embed,link,meta').forEach(e => e.remove());
  d.querySelectorAll('*').forEach(e => [...e.attributes].forEach(a => { if (/^on/i.test(a.name) || /^(href|src)$/i.test(a.name) && /^\s*javascript:/i.test(a.value)) e.removeAttribute(a.name); }));
  return d.body.innerHTML || '<p><br></p>';
}

// ---- files: open by type, save in the chosen format ----
function dcBaseName(n) { return String(n || 'Document1').replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N} _().-]/gu, '').trim() || 'Document1'; }
async function dcOpenFile(f) {
  if (!f) return;
  const name = f.name, ext = (name.match(/\.[^.]+$/) || [''])[0].toLowerCase();
  try {
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (ext === '.pdf') { await dcLoadPdf(bytes, name); dcView('pdf'); return; }
    if (ext === '.png' || ext === '.jpg' || ext === '.jpeg' || ext === '.webp') {
      dcView('word'); const url = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(new Blob([bytes], { type: f.type || 'image/png' })); });
      dcInsertHtml(`<img src="${url}" alt="">`); toast('Picture inserted into the document'); return;
    }
    dcView('word');
    let h;
    if (ext === '.docx') h = await dcReadDocx(bytes);
    else if (ext === '.html' || ext === '.htm') h = dcHtmlToEditable(new TextDecoder().decode(bytes));
    else if (ext === '.txt' || ext === '') h = dcTextToHtml(new TextDecoder().decode(bytes));
    else { toast('This module opens Word (.docx), text, web pages, pictures and PDF files'); return; }
    dcPageEl().innerHTML = h; dcq('dcName').textContent = dcBaseName(name); DC.name = dcBaseName(name); dcApplyPaper();
    toast(`Opened ${name}`);
  } catch (e) { console.error(e); toast('Could not open that file: ' + (e.message || e)); }
}
async function dcSave() {
  if (DC.view === 'pdf') return dcSavePdf();
  const kind = dcq('dcExport').value, base = dcBaseName(DC.name || dcq('dcName').textContent);
  try {
    if (kind === 'docx') await saveFile(base + '.docx', await dcSaveDocx(), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    else if (kind === 'html') {
      const h = `<!doctype html><html><head><meta charset="utf-8"><title>${dcEsc(base)}</title></head><body>${dcPageEl().innerHTML}</body></html>`;
      await saveFile(base + '.html', new TextEncoder().encode(h), 'text/html');
    } else await saveFile(base + '.txt', new TextEncoder().encode(dcPageEl().innerText), 'text/plain');
  } catch (e) { console.error(e); toast('Could not save: ' + (e.message || e)); }
}

// ---- PDF: loading, pages, rotation, rendering on demand ----
async function dcLoadPdf(bytes, name) {
  const lib = await PDFLib.PDFDocument.load(bytes.slice(0), { ignoreEncryption: true }), n = lib.getPageCount();
  const pages = [];
  for (let i = 0; i < n; i++) { const pg = lib.getPage(i), s = pg.getSize(); pages.push({ W: s.width, H: s.height, rot0: pg.getRotation().angle, extra: 0, ann: [], base: null, disp: null, dispKey: -1, del: false, src: i }); }
  DC.pdf = { name, bytes, pages, cur: 0, undo: [], nid: 1, imgs: [] };
  dcq('dcName').textContent = name; DC.name = dcBaseName(name);
  dcPdfLayout();
}
const dcTot = p => ((p.rot0 + p.extra) % 360 + 360) % 360;
const dcDims = p => { const T = dcTot(p); return T % 180 ? [p.H, p.W] : [p.W, p.H]; };
// the page as shown: the raster is turned by the extra rotation only (the first render already has the PDF's own turn)
// 7.15.9: a mirrored page is flipped left to right after its turn (the flip is part of the page, so it is kept in undo and on save)
function dcDispCanvas(p) {
  const e = ((p.extra % 360) + 360) % 360, key = e + (p.mirror ? 1000 : 0);
  if ((!e && !p.mirror) || !p.base) return p.base;
  if (p.disp && p.dispKey === key) return p.disp;
  const sw = e % 180 ? p.base.height : p.base.width, sh = e % 180 ? p.base.width : p.base.height;
  const c = compCanvas(sw, sh), x = c.getContext('2d');
  x.translate(sw / 2, sh / 2); if (p.mirror) x.scale(-1, 1); x.rotate(e * Math.PI / 180); x.drawImage(p.base, -p.base.width / 2, -p.base.height / 2);
  p.disp = c; p.dispKey = key; return c;
}
async function dcEnsureBase(i) {
  const P = DC.pdf, p = P.pages[i]; if (p.base) return;
  if (p.blank) {
    const c = compCanvas(Math.round(p.W * DC_RASTER / 72), Math.round(p.H * DC_RASTER / 72));
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); p.base = c; return;
  }
  p.base = await pdfPageCanvas(P.bytes, p.src, DC_RASTER);
}
function dcPdfLayout() {
  const view = dcq('dcPView'), thumbs = dcq('dcThumbs'); view.innerHTML = ''; thumbs.innerHTML = '';
  const P = DC.pdf; if (!P) return;
  if (DC.io) DC.io.disconnect();
  DC.io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) dcRenderPage(+e.target.dataset.i); }), { root: view, rootMargin: '800px 0px' });
  let shown = 0;
  P.pages.forEach((p, i) => {
    const th = document.createElement('div'); th.className = 'th'; th.dataset.i = i; const tdw = 120, tdh = Math.round(tdw * (dcDims(p)[1] / dcDims(p)[0])); th.innerHTML = `<canvas width="${tdw}" height="${tdh}" style="width:${tdw}px;height:${tdh}px"></canvas><div>${i + 1}</div>`;
    th.style.display = p.del ? 'none' : '';
    th.addEventListener('click', () => { P.cur = i; dcPdfMark(); dcq('dcPView').querySelector(`.dc-pg[data-i="${i}"]`)?.scrollIntoView({ block: 'start' }); });
    thumbs.appendChild(th);
    if (p.del) return;
    shown++;
    const [dw, dh] = dcDims(p), wrap = document.createElement('div');
    wrap.className = 'dc-pg'; wrap.dataset.i = i;
    wrap.style.width = Math.round(dw * DC.pz * 96 / 72) + 'px'; wrap.style.height = Math.round(dh * DC.pz * 96 / 72) + 'px';
    wrap.innerHTML = `<div class="dc-pl">Loading page ${i + 1}…</div><svg class="dc-ov" viewBox="0 0 ${dw} ${dh}" preserveAspectRatio="none" aria-label="Page ${i + 1} annotations"></svg>`;
    wrap.addEventListener('pointerdown', e => dcPdfDown(e, i));
    view.appendChild(wrap); DC.io.observe(wrap);
  });
  dcPdfStatus(shown);
  dcPdfMark();
  if (DC.sel) dcDrawAnn(DC.sel.i);
  for (let i = 0; i < P.pages.length; i++) if (P.pages[i].base) dcThumb(i);
}
async function dcRenderPage(i) {
  const P = DC.pdf; if (!P) return; const p = P.pages[i]; if (p.del) return;
  const wrap = dcq('dcPView').querySelector(`.dc-pg[data-i="${i}"]`); if (!wrap) return;
  if (!p.base) { await dcEnsureBase(i); if (!DC.pdf || DC.pdf.pages[i] !== p) return; }
  const c = dcDispCanvas(p), cv = document.createElement('canvas');
  cv.width = c.width; cv.height = c.height; cv.getContext('2d').drawImage(c, 0, 0);
  wrap.querySelector('.dc-pl')?.remove(); wrap.insertBefore(cv, wrap.firstChild);
  dcThumb(i); dcDrawAnn(i);
}
function dcThumb(i) {
  const P = DC.pdf, p = P.pages[i]; if (!p.base) return;
  const el = dcq('dcThumbs').querySelector(`.th[data-i="${i}"] canvas`); if (!el) return;
  const c = dcDispCanvas(p), w = 120, h = Math.round(c.height * w / c.width);
  el.width = w; el.height = h; el.getContext('2d').drawImage(c, 0, 0, w, h);
}
function dcPdfZoom(z) {
  DC.pz = Math.max(0.5, Math.min(3, Math.round(z * 100) / 100)); dcq('dcPZv').textContent = Math.round(DC.pz * 100) + '%';
  if (DC.pdf) dcPdfLayout();
}
function dcPdfStatus(shown) {
  const P = DC.pdf; if (!P) { dcq('dcPSt').textContent = 'No PDF open. Use Open to choose one.'; return; }
  const live = P.pages.filter(p => !p.del).length;
  dcq('dcPSt').textContent = `${P.name} · ${live} page${live === 1 ? '' : 's'}${live !== P.pages.length ? ` (${P.pages.length - live} deleted)` : ''}`;
  dcq('dcPHint').textContent = { select: 'Click an annotation to select it. Drag to move it. Delete removes it.', text: 'Click where the text goes, type, then press Enter.', hl: 'Drag over the text to highlight it.', rect: 'Drag to draw a rectangle.', white: 'Drag to cover an area with white.', ink: 'Drag to draw.' }[DC.pt] || '';
}
function dcPdfMark() { dcq('dcThumbs').querySelectorAll('.th').forEach(t => t.classList.toggle('on', +t.dataset.i === (DC.pdf ? DC.pdf.cur : -1))); }

// ---- PDF annotations: drawn on top of each page in page points (72 to the inch), top-left origin ----
function dcSnap() {
  const P = DC.pdf;
  P.undo.push({ arr: P.pages.slice(), st: P.pages.map(p => JSON.stringify({ ann: p.ann, extra: p.extra, del: p.del, mirror: !!p.mirror })) });
  if (P.undo.length > 60) P.undo.shift();
}
function dcUndo() {
  const P = DC.pdf; if (!P || !P.undo.length) return;
  const e = P.undo.pop(); P.pages = e.arr;
  e.arr.forEach((p, i) => { const v = JSON.parse(e.st[i]); p.ann = v.ann; p.extra = v.extra; p.del = v.del; p.mirror = !!v.mirror; p.disp = null; });
  DC.sel = null; P.cur = Math.max(0, Math.min(P.cur, P.pages.length - 1)); dcPdfLayout();
}
function dcAnnSvg(a) {
  const c = a.c || '#1b1a1a', sel = DC.sel && DC.sel.id === a.id;
  let s = '';
  if (a.t === 'img') s = `<image data-id="${a.id}" href="${DC.pdf.imgs[a.ref].url}" x="${a.x}" y="${a.y}" width="${a.w}" height="${a.h}" preserveAspectRatio="none"/>`;
  else if (a.t === 'hl') s = `<rect data-id="${a.id}" x="${a.x}" y="${a.y}" width="${a.w}" height="${a.h}" fill="#ffe600" fill-opacity=".42" style="mix-blend-mode:multiply"/>`;
  else if (a.t === 'rect') s = `<rect data-id="${a.id}" x="${a.x}" y="${a.y}" width="${a.w}" height="${a.h}" fill="none" stroke="${c}" stroke-width="1.5"/>`;
  else if (a.t === 'white') s = `<rect data-id="${a.id}" x="${a.x}" y="${a.y}" width="${a.w}" height="${a.h}" fill="#fff"/>`;
  else if (a.t === 'ink') { const pts = []; for (let k = 0; k < a.pts.length; k += 2) pts.push(a.pts[k] + ',' + a.pts[k + 1]); s = `<polyline data-id="${a.id}" points="${pts.join(' ')}" fill="none" stroke="${c}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`; }
  else if (a.t === 'text') {
    const lh = a.size * 1.2, asc = a.size * 0.8;
    const lines = String(a.text).split('\n').map((ln, k) => `<tspan x="0" y="${(asc + k * lh).toFixed(2)}">${dcEsc(ln)}</tspan>`).join('');
    s = `<text data-id="${a.id}" transform="translate(${a.x} ${a.y}) rotate(${a.rot || 0})" font-family="Helvetica, Arial, sans-serif" font-size="${a.size}" fill="${c}">${lines}</text>`;
  }
  if (sel) s += dcSelBox(a);
  return s;
}
function dcAnnBox(a) {
  if (a.t === 'ink') { const xs = [], ys = []; for (let k = 0; k < a.pts.length; k += 2) { xs.push(a.pts[k]); ys.push(a.pts[k + 1]); } return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }; }
  if (a.t === 'text') { const lines = String(a.text).split('\n'); const w = Math.max(...lines.map(l => l.length)) * a.size * 0.55; return { x: a.x, y: a.y, w, h: lines.length * a.size * 1.2 }; }
  return { x: a.x, y: a.y, w: a.w, h: a.h };
}
function dcSelBox(a) { const b = dcAnnBox(a); return `<rect x="${b.x - 2}" y="${b.y - 2}" width="${b.w + 4}" height="${b.h + 4}" fill="none" stroke="#7A3B80" stroke-width="1" stroke-dasharray="3 2" pointer-events="none"/>`; }
function dcDrawAnn(i) {
  const p = DC.pdf && DC.pdf.pages[i]; const wrap = dcq('dcPView').querySelector(`.dc-pg[data-i="${i}"]`); if (!p || !wrap) return;
  wrap.querySelector('svg.dc-ov').innerHTML = p.ann.map(dcAnnSvg).join('');
}
// a screen point to page points
function dcPt(e, i) {
  const wrap = dcq('dcPView').querySelector(`.dc-pg[data-i="${i}"]`), r = wrap.getBoundingClientRect(), [dw, dh] = dcDims(DC.pdf.pages[i]);
  return [(e.clientX - r.left) * dw / r.width, (e.clientY - r.top) * dh / r.height];
}
function dcPdfDown(e, i) {
  if (!DC.pdf || e.button !== 0) return;
  if (e.target.classList && e.target.classList.contains('dc-tx')) return;
  DC.pdf.cur = i; dcPdfMark();
  const [x, y] = dcPt(e, i), p = DC.pdf.pages[i];
  if (DC.pt === 'select') {
    const hit = e.target.closest && e.target.closest('[data-id]'), id = hit ? +hit.dataset.id : null;
    DC.sel = id ? { i, id } : null;
    if (id) { const a = p.ann.find(q => q.id === id); DC.drag = { mode: 'move', i, id, x0: x, y0: y, snap: false, a: JSON.parse(JSON.stringify(a)) }; }
    dcDrawAnn(i); dcPdfStatus(); e.currentTarget.setPointerCapture(e.pointerId); return;
  }
  if (DC.pt === 'text') { e.preventDefault(); dcTextEdit(i, x, y); return; }
  DC.drag = { mode: 'make', i, t: DC.pt, x0: x, y0: y, pts: [x, y], x1: x, y1: y };
  e.currentTarget.setPointerCapture(e.pointerId);
}
function dcPdfMove(e) {
  const d = DC.drag; if (!d) return;
  const [x, y] = dcPt(e, d.i), p = DC.pdf.pages[d.i];
  if (d.mode === 'move') {
    const a = p.ann.find(q => q.id === d.id); if (!a) return;
    const dx = x - d.x0, dy = y - d.y0;
    if (!d.snap && Math.hypot(dx, dy) < 2) return;
    if (!d.snap) { dcSnap(); d.snap = true; }
    if (a.t === 'ink') { for (let k = 0; k < a.pts.length; k += 2) { a.pts[k] = d.a.pts[k] + dx; a.pts[k + 1] = d.a.pts[k + 1] + dy; } }
    else { a.x = d.a.x + dx; a.y = d.a.y + dy; }
    dcDrawAnn(d.i); return;
  }
  if (d.t === 'ink') { d.pts.push(x, y); }
  d.x1 = x; d.y1 = y;
  dcPreview(d);
}
function dcPreview(d) {
  const wrap = dcq('dcPView').querySelector(`.dc-pg[data-i="${d.i}"]`); const svg = wrap.querySelector('svg.dc-ov');
  let t = svg.querySelector('#dcTmp'); if (!t) { t = document.createElementNS('http://www.w3.org/2000/svg', 'g'); t.id = 'dcTmp'; svg.appendChild(t); }
  const x = Math.min(d.x0, d.x1), y = Math.min(d.y0, d.y1), w = Math.abs(d.x1 - d.x0), h = Math.abs(d.y1 - d.y0);
  if (d.t === 'ink') t.innerHTML = `<polyline points="${d.pts.reduce((s, v, k) => s + (k % 2 ? ',' : ' ') + v, '').trim()}" fill="none" stroke="${dcq('dcPColor').value}" stroke-width="1.5" stroke-linecap="round"/>`;
  else if (d.t === 'hl') t.innerHTML = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#ffe600" fill-opacity=".42" style="mix-blend-mode:multiply"/>`;
  else if (d.t === 'white') t.innerHTML = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff" stroke="#999" stroke-dasharray="3 2"/>`;
  else t.innerHTML = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="${dcq('dcPColor').value}" stroke-width="1.5"/>`;
}
function dcPdfUp() {
  const d = DC.drag; DC.drag = null; if (!d) return;
  const svg = d.i != null && dcq('dcPView').querySelector(`.dc-pg[data-i="${d.i}"] svg.dc-ov`);
  if (svg) svg.querySelector('#dcTmp')?.remove();
  if (d.mode === 'move') { if (d.snap) toast('Moved'); return; }
  const c = dcq('dcPColor').value, P = DC.pdf;
  let a = null;
  if (d.t === 'ink') { if (d.pts.length >= 4) a = { t: 'ink', pts: d.pts, c, sw: 1.5 }; }
  else {
    const x = Math.min(d.x0, d.x1), y = Math.min(d.y0, d.y1), w = Math.abs(d.x1 - d.x0), h = Math.abs(d.y1 - d.y0);
    if (w >= 2 && h >= 2) a = { t: d.t, x, y, w, h, c };
  }
  if (!a) return;
  dcSnap(); a.id = P.nid++; P.pages[d.i].ann.push(a); DC.sel = { i: d.i, id: a.id };
  dcDrawAnn(d.i); dcPdfStatus();
}
function dcTextEdit(i, x, y) {
  const wrap = dcq('dcPView').querySelector(`.dc-pg[data-i="${i}"]`), [dw, dh] = dcDims(DC.pdf.pages[i]);
  const k = DC.pz * 96 / 72, size = +dcq('dcPSize').value || 12;
  const el = document.createElement('div');
  el.className = 'dc-tx'; el.contentEditable = 'true'; el.spellcheck = false;
  el.style.left = (x * k) + 'px'; el.style.top = (y * k) + 'px'; el.style.fontSize = (size * k) + 'px'; el.style.color = dcq('dcPColor').value;
  wrap.appendChild(el); setTimeout(() => el.focus(), 0);
  let done = false;
  const finish = keep => {
    if (done) return; done = true;
    const text = el.innerText.replace(/\n$/, '');
    el.remove();
    if (keep && text.trim()) {
      dcSnap(); const P = DC.pdf; const a = { id: P.nid++, t: 'text', x, y, text, size, c: dcq('dcPColor').value, rot: 0 };
      P.pages[i].ann.push(a); DC.sel = { i, id: a.id }; dcDrawAnn(i); dcPdfStatus();
    }
  };
  el.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish(true); } else if (e.key === 'Escape') { e.preventDefault(); finish(false); } });
  el.addEventListener('blur', () => finish(true));
}
// rotate the page a quarter turn clockwise; its annotations turn with it
function dcRotatePage(dir) {
  const P = DC.pdf; if (!P) return; const i = P.cur, p = P.pages[i];
  dcSnap();
  const k = dir > 0 ? 1 : 3;   // a turn left is three turns right
  for (let s = 0; s < k; s++) {
    const [dw, dh] = dcDims(p);
    p.ann.forEach(a => {
      if (a.t === 'ink') { for (let q = 0; q < a.pts.length; q += 2) { const x = a.pts[q], y = a.pts[q + 1]; a.pts[q] = dh - y; a.pts[q + 1] = x; } }
      else if (a.t === 'text') { const x = a.x, y = a.y; a.x = dh - y; a.y = x; a.rot = ((a.rot || 0) + 90) % 360; }
      else { if (a.t === 'img') a.ref = dcRotImg(a.ref, 90); const x = a.x, y = a.y; a.x = dh - (y + a.h); a.y = x; const w = a.w; a.w = a.h; a.h = w; }
    });
    p.extra = (p.extra + (p.mirror ? 270 : 90)) % 360;
  }
  p.disp = null;
  dcPdfLayout();
}
// 7.15.9: mirror pages left to right (each listed page is flipped; a second mirror turns it back)
function dcMirrorPages(list) {
  const P = DC.pdf; if (!P) { toast('Open a PDF first'); return; }
  const idx = [...new Set(list)].filter(i => Number.isInteger(i) && i >= 0 && i < P.pages.length && !P.pages[i].del);
  if (!idx.length) { toast('No matching pages'); return; }
  dcSnap();
  idx.forEach(i => {
    const p = P.pages[i], dw = dcDims(p)[0];
    p.ann.forEach(a => {
      if (a.t === 'ink') { for (let q = 0; q < a.pts.length; q += 2) a.pts[q] = dw - a.pts[q]; }
      else if (a.t === 'text') a.x = dw - a.x;
      else a.x = dw - (a.x + a.w);
    });
    p.mirror = !p.mirror; p.disp = null;
  });
  DC.sel = null; dcPdfLayout();
  toast(idx.length === 1 ? 'Page ' + (idx[0] + 1) + ' mirrored' : idx.length + ' pages mirrored');
}
// the Mirror pages box: numbers are the pages as the user sees them (deleted pages are not counted); 'all' takes every live page
function dcMirrorAsk() {
  const P = DC.pdf; if (!P) { toast('Open a PDF first'); return; }
  let box = dcq('dcMirBox');
  if (!box) {
    box = document.createElement('div'); box.id = 'dcMirBox'; box.className = 'dc-ask'; box.hidden = true;
    box.innerHTML = '<label>Mirror pages <input type="text" id="dcMirIn" placeholder="e.g. 2, 4-6 or all"></label><button type="button" class="dc-mi" id="dcMirGo">Mirror</button><button type="button" class="dc-mi" id="dcMirNo">Cancel</button>';
    dcq('dcPdf').appendChild(box);
    const go = () => {
      const live = DC.pdf ? DC.pdf.pages.map((p, i) => i).filter(i => !DC.pdf.pages[i].del) : [];
      const t = dcq('dcMirIn').value.trim().toLowerCase(); let pick = [];
      if (t === 'all') pick = live;
      else t.split(/[\s,]+/).filter(Boolean).forEach(part => {
        const m = part.match(/^(\d+)(?:-(\d+))?$/); if (!m) return;
        let a = +m[1], b = m[2] ? +m[2] : a; if (a > b) [a, b] = [b, a];
        for (let k = a; k <= b; k++) if (k >= 1 && k <= live.length) pick.push(live[k - 1]);
      });
      if (!pick.length) { toast('Enter page numbers such as 2, 4-6 or all'); return; }
      box.hidden = true; dcMirrorPages(pick);
    };
    dcq('dcMirGo').addEventListener('click', go);
    dcq('dcMirNo').addEventListener('click', () => { box.hidden = true; });
    dcq('dcMirIn').addEventListener('keydown', e => { if (e.key === 'Enter') go(); if (e.key === 'Escape') box.hidden = true; });
  }
  box.hidden = false; dcq('dcMirIn').value = ''; setTimeout(() => dcq('dcMirIn').focus(), 20);
}
function dcDeletePage() {
  const P = DC.pdf; if (!P) return; const live = P.pages.filter(p => !p.del).length;
  if (live <= 1) { toast('A PDF needs at least one page'); return; }
  dcSnap(); P.pages[P.cur].del = true; DC.sel = null;
  P.cur = P.pages.findIndex(p => !p.del); dcPdfLayout();
}
function dcDeleteSel() {
  if (!DC.sel) return; const i = DC.sel.i, p = DC.pdf.pages[i]; dcSnap();
  p.ann = p.ann.filter(a => a.id !== DC.sel.id); DC.sel = null; dcDrawAnn(i); dcPdfStatus();
}
// the PDF in points: each page's annotations map back to the page's own (unturned) space
function dcToUser(x, y, p, T) {
  const W = p.W, H = p.H;
  if (T === 0) return [x, H - y];
  if (T === 90) return [y, x];
  if (T === 180) return [W - x, y];
  return [W - y, H - x];
}
async function dcSavePdf() {
  const P = DC.pdf; if (!P) { toast('Open a PDF first'); return; }
  try {
    const doc = await PDFLib.PDFDocument.load(P.bytes.slice(0), { ignoreEncryption: true });
    const font = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
    // blank pages go in at their place in the order shown (ascending, so earlier positions are already right)
    P.pages.forEach((pe, j) => { if (pe.blank) doc.insertPage(j, [pe.W, pe.H]); });
    // mirrored pages: a new page with the original drawn flipped (across the axis that is horizontal on screen), in the same place
    for (let j = 0; j < P.pages.length; j++) {
      const pe = P.pages[j]; if (!pe.mirror || pe.del || pe.blank) continue;
      const orig = doc.getPage(j), { width: w, height: h } = orig.getSize();
      const emb = await doc.embedPage(orig), np = doc.insertPage(j + 1, [w, h]);
      if (dcTot(pe) % 180 === 0) np.drawPage(emb, { x: w, y: 0, xScale: -1, yScale: 1 });
      else np.drawPage(emb, { x: 0, y: h, xScale: 1, yScale: -1 });
      doc.removePage(j);
    }
    const pages = doc.getPages();
    const rgb = hex => { const h = hex.replace('#', ''); return PDFLib.rgb(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255); };
    const embeds = new Map();
    for (let i = 0; i < P.pages.length; i++) {
      const pe = P.pages[i]; if (pe.del) continue;
      const pg = pages[i], T = dcTot(pe); pg.setRotation(PDFLib.degrees(T));
      const map = (x, y) => dcToUser(x, y, pe, T);
      for (const a of pe.ann) {
        if (a.t === 'ink') {
          for (let q = 0; q + 3 < a.pts.length; q += 2) {
            const [x1, y1] = map(a.pts[q], a.pts[q + 1]), [x2, y2] = map(a.pts[q + 2], a.pts[q + 3]);
            pg.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 1.5, color: rgb(a.c) });
          }
        } else if (a.t === 'text') {
          const r = (a.rot || 0) * Math.PI / 180, asc = a.size * 0.8, lh = a.size * 1.2;
          String(a.text).split('\n').forEach((ln, k) => {
            const off = asc + k * lh, bx = a.x - off * Math.sin(r), by = a.y + off * Math.cos(r);
            const [ux, uy] = map(bx, by);
            pg.drawText(ln, { x: ux, y: uy, size: a.size, font, color: rgb(a.c), rotate: PDFLib.degrees(((T - (a.rot || 0)) % 360 + 360) % 360) });
          });
        } else {
          const cs = [map(a.x, a.y), map(a.x + a.w, a.y), map(a.x, a.y + a.h), map(a.x + a.w, a.y + a.h)];
          const xs = cs.map(c => c[0]), ys = cs.map(c => c[1]);
          const box = { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
          if (a.t === 'hl') pg.drawRectangle({ ...box, color: rgb('ffe600'), opacity: 0.42 });
          else if (a.t === 'white') pg.drawRectangle({ ...box, color: rgb('ffffff') });
          else if (a.t === 'img') {
            let emb = embeds.get(a.ref);
            if (!emb) { emb = await doc.embedPng(P.imgs[a.ref].bytes); embeds.set(a.ref, emb); }
            pg.drawImage(emb, box);
          }
          else pg.drawRectangle({ ...box, borderColor: rgb(a.c), borderWidth: 1.5 });
        }
      }
    }
    for (let i = P.pages.length - 1; i >= 0; i--) if (P.pages[i].del) doc.removePage(i);
    const out = await doc.save();
    await saveFile(dcBaseName(P.name) + '-edited.pdf', out, 'application/pdf');
  } catch (e) { console.error(e); toast('Could not save the PDF: ' + (e.message || e)); }
}
// ---- PDF: pictures, blank pages, page movement, menus ----
function dcB64(url) { const b = atob(url.split(',')[1]); return Uint8Array.from(b, c => c.charCodeAt(0)); }
function dcAddBitmap(canvas) { const P = DC.pdf, url = canvas.toDataURL('image/png'); P.imgs.push({ url, el: canvas, bytes: dcB64(url) }); return P.imgs.length - 1; }
// a picture turned by a quarter turn, as new bitmap data
function dcRotImg(ref, deg) {
  const s = DC.pdf.imgs[ref].el, c = compCanvas(s.height, s.width), x = c.getContext('2d');
  x.translate(c.width / 2, c.height / 2); x.rotate(deg * Math.PI / 180); x.drawImage(s, -s.width / 2, -s.height / 2);
  return dcAddBitmap(c);
}
function dcAddPicture(file) {
  if (!DC.pdf) { toast('Open a PDF first'); return; }
  const r = new FileReader();
  r.onload = () => {
    const im = new Image();
    im.onload = () => {
      const c = compCanvas(im.naturalWidth, im.naturalHeight); c.getContext('2d').drawImage(im, 0, 0);
      const P = DC.pdf, ref = dcAddBitmap(c), [dw, dh] = dcDims(P.pages[P.cur]);
      const w = Math.min(dw * 0.4, im.naturalWidth), h = w * im.naturalHeight / im.naturalWidth;
      dcSnap(); const a = { id: P.nid++, t: 'img', ref, x: (dw - w) / 2, y: (dh - h) / 2, w, h };
      P.pages[P.cur].ann.push(a); DC.sel = { i: P.cur, id: a.id };
      dcDrawAnn(P.cur); dcPdfStatus(); dcSetTool('select');
    };
    im.src = r.result;
  };
  r.readAsDataURL(file);
}
function dcInsertBlank() {
  const P = DC.pdf; if (!P) { toast('Open a PDF first'); return; }
  const [W, H] = dcDims(P.pages[P.cur]);
  dcSnap(); P.pages.splice(P.cur + 1, 0, { blank: true, W, H, rot0: 0, extra: 0, ann: [], base: null, disp: null, dispKey: -1, del: false });
  P.cur = P.cur + 1; dcPdfLayout(); dcGoPage(P.cur); toast('Blank page added');
}
function dcGoPage(i) {
  const P = DC.pdf; if (!P) return;
  const live = P.pages.map((p, k) => (p.del ? -1 : k)).filter(k => k >= 0);
  const k = i >= P.pages.length ? live[live.length - 1] : live.includes(i) ? i : live.find(x => x > i) ?? live[0];
  P.cur = k; dcPdfMark();
  dcq('dcPView').querySelector(`.dc-pg[data-i="${k}"]`)?.scrollIntoView({ block: 'start' });
}
function dcPdfFit() {
  const P = DC.pdf; if (!P) return;
  const [dw] = dcDims(P.pages[P.cur]), w = dcq('dcPView').clientWidth - 48;
  dcPdfZoom(w / (dw * 96 / 72));
}
function dcClosePdf() {
  if (!DC.pdf) return;
  DC.pdf = null; DC.sel = null; dcPdfLayout();
  dcPdfStatus();
}
const DC_MENUS = {
  file: [['Open PDF or Word…', () => dcq('dcIn').click()], ['Save PDF', dcSave], ['Close PDF', dcClosePdf]],
  edit: [['Undo', dcUndo], ['Delete selected item', dcDeleteSel], ['Select tool', () => dcSetTool('select')], ['Add picture…', () => dcq('dcPImgIn').click()]],
  view: [['Zoom in', () => dcPdfZoom(DC.pz + 0.1)], ['Zoom out', () => dcPdfZoom(DC.pz - 0.1)], ['Actual size', () => dcPdfZoom(1)], ['Fit page width', dcPdfFit]],
  comment: [['Add text', () => dcSetTool('text')], ['Highlight', () => dcSetTool('hl')], ['Rectangle', () => dcSetTool('rect')], ['Whiteout', () => dcSetTool('white')], ['Draw', () => dcSetTool('ink')], ['Add picture…', () => dcq('dcPImgIn').click()]],
  pages: [['Rotate left', () => dcRotatePage(-1)], ['Rotate right', () => dcRotatePage(1)], ['Mirror this page', () => dcMirrorPages([DC.pdf ? DC.pdf.cur : -1])], ['Mirror pages…', dcMirrorAsk], ['Insert blank page after this one', dcInsertBlank], ['Delete this page', dcDeletePage], ['First page', () => dcGoPage(0)], ['Last page', () => dcGoPage(999)]],
  tools: [['Merge PDFs…', () => dcToolMerge()], ['Split PDF…', () => dcToolSplit()], ['Reorder pages…', () => dcToolReorder()], ['Compress PDF…', () => dcToolCompress()]],
};
function dcMenuClose() {
  const dd = dcq('dcDD'); if (!dd) return;
  dd.hidden = true; dd.innerHTML = '';
  document.querySelectorAll('#dcPdf .dc-mn').forEach(b => b.setAttribute('aria-expanded', 'false'));
}
function dcMenuOpen(btn) {
  const k = btn.dataset.menu, dd = dcq('dcDD');
  if (!dd.hidden && dd.dataset.m === k) { dcMenuClose(); return; }
  const items = DC_MENUS[k];
  dd.dataset.m = k;
  dd.innerHTML = items.map((it, i) => `<button type="button" class="dc-mi" role="menuitem" data-i="${i}">${dcEsc(it[0])}</button>`).join('');
  const r = btn.getBoundingClientRect(), host = dcq('dcPdf').getBoundingClientRect();
  dd.style.left = (r.left - host.left) + 'px'; dd.style.top = (r.bottom - host.top) + 'px';
  dd.hidden = false;
  document.querySelectorAll('#dcPdf .dc-mn').forEach(b => b.setAttribute('aria-expanded', String(b === btn)));
  dd.onclick = e => { const it = e.target.closest('.dc-mi'); if (!it) return; const fn = items[+it.dataset.i][1]; dcMenuClose(); fn(); };
}

// ---- PDF tools (Tools menu): merge, split, reorder and compress. The desktop app's PDF engine does the work and
// asks where to save; the page only picks the files and the pages. ----
async function dcNeedEngine() {
  const d = window.p3iDesktop;
  if (!d || typeof d.pdfAvailable !== 'function') { toast('PDF tools work in the desktop app'); return null; }
  if (!(await d.pdfAvailable())) { toast('PDF tools are not in this build'); return null; }
  return d;
}
function dcPickPdfs(multi) {
  return new Promise(res => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = '.pdf,application/pdf'; i.multiple = !!multi;
    i.onchange = () => res([...i.files]);
    i.addEventListener('cancel', () => res([]));
    i.click();
  });
}
async function dcBytes(f) { return new Uint8Array(await f.arrayBuffer()); }
async function dcPageTotal(bytes) {
  try { return (await PDFLib.PDFDocument.load(bytes.slice(0), { ignoreEncryption: true })).getPageCount(); }
  catch (e) { return 0; }
}
// "1-3, 5, 7-8" -> 0-based page groups. oneGroupPerItem: each comma item is its own group (split);
// otherwise one flat list in the order typed (reorder).
function dcParsePages(text, total, oneGroupPerItem) {
  const items = String(text || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!items.length) return { error: 'Type at least one page number.' };
  const groups = [];
  for (const item of items) {
    const m = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(item);
    if (!m) return { error: `"${item}" is not a page or a page range such as 2 or 4-6.` };
    const a = +m[1], b = m[2] !== undefined ? +m[2] : a;
    if (a < 1 || b < a || b > total) return { error: `"${item}" is outside pages 1 to ${total}.` };
    const pages = [];
    for (let p = a; p <= b; p++) pages.push(p - 1);
    if (oneGroupPerItem) groups.push(pages);
    else groups.push(...pages.map(p => [p]));
  }
  if (oneGroupPerItem) return { groups };
  return { groups: [groups.flat()] };
}
// A small input box in the PDF editor (same style as Mirror pages). Resolves with the text, or null.
function dcAskText(label, placeholder) {
  return new Promise(res => {
    const box = document.createElement('div');
    box.className = 'dc-ask';
    box.innerHTML = '<label class="dcAskL"></label><input type="text" autocomplete="off"><button type="button" class="dc-mi go">OK</button><button type="button" class="dc-mi">Cancel</button>';
    box.querySelector('.dcAskL').textContent = label;
    const input = box.querySelector('input');
    input.placeholder = placeholder || '';
    const done = v => { box.remove(); res(v); };
    box.querySelector('.go').addEventListener('click', () => done(input.value));
    box.querySelectorAll('button')[1].addEventListener('click', () => done(null));
    input.addEventListener('keydown', e => { if (e.key === 'Enter') done(input.value); if (e.key === 'Escape') done(null); });
    dcq('dcPdf').appendChild(box);
    setTimeout(() => input.focus(), 20);
  });
}
function dcToolFail(r) { if (r && r.error) { toast(r.error); return true; } return false; }
async function dcToolMerge() {
  const eng = await dcNeedEngine(); if (!eng) return;
  const files = await dcPickPdfs(true);
  if (files.length < 2) { if (files.length) toast('Choose at least two PDF files'); return; }
  const inputs = []; for (const f of files) inputs.push(await dcBytes(f));
  const r = await eng.pdfMerge(inputs);
  if (!dcToolFail(r) && r.saved) toast('Merged PDF saved');
}
async function dcToolSplit() {
  const eng = await dcNeedEngine(); if (!eng) return;
  const [f] = await dcPickPdfs(false); if (!f) return;
  const bytes = await dcBytes(f), total = await dcPageTotal(bytes);
  if (!total) { toast('This file could not be read'); return; }
  const text = await dcAskText(`Pages to save, one file for each item (1 to ${total}). Example: 1-3, 4, 5-7`, '1-3, 4');
  if (text === null) return;
  const { groups, error } = dcParsePages(text, total, true);
  if (error) { toast(error); return; }
  const r = await eng.pdfSplit(bytes, groups, dcBaseName(f.name));
  if (!dcToolFail(r) && r.saved) toast(`${groups.length} split file${groups.length === 1 ? '' : 's'} saved`);
}
async function dcToolReorder() {
  const eng = await dcNeedEngine(); if (!eng) return;
  const [f] = await dcPickPdfs(false); if (!f) return;
  const bytes = await dcBytes(f), total = await dcPageTotal(bytes);
  if (!total) { toast('This file could not be read'); return; }
  const text = await dcAskText(`New page order, pages 1 to ${total}, in the order you want them. Example: 3, 1, 2`, '3, 1, 2');
  if (text === null) return;
  const { groups, error } = dcParsePages(text, total, false);
  if (error) { toast(error); return; }
  const r = await eng.pdfReorder(bytes, groups[0], dcBaseName(f.name));
  if (!dcToolFail(r) && r.saved) toast('Reordered PDF saved');
}
async function dcToolCompress() {
  const eng = await dcNeedEngine(); if (!eng) return;
  const [f] = await dcPickPdfs(false); if (!f) return;
  const pick = await window.p3iAsk({ type: 'question', title: 'Compress PDF', message: 'Choose a size preset.', detail: 'Standard keeps images sharp for printing. Mobile makes a much smaller file for screens and phones.', buttons: ['Standard', 'Mobile', 'Cancel'], defaultId: 0, cancelId: 2 });
  if (pick === 2) return;
  const r = await eng.pdfCompress(await dcBytes(f), pick === 1 ? 'mobile' : 'standard', dcBaseName(f.name));
  if (!dcToolFail(r) && r.saved) toast('Compressed PDF saved');
}

// ---- Word: find, replace, links, line spacing, print ----
function dcFind() {
  const t = dcq('dcFind').value; if (!t) return;
  dcPageEl().focus();
  if (!window.find(t, false, false, true)) toast('No more matches');
}
function dcReplaceAll() {
  const f = dcq('dcFind').value, r = dcq('dcRepl').value; if (!f) { toast('Type what to find first'); return; }
  const w = document.createTreeWalker(dcPageEl(), NodeFilter.SHOW_TEXT), nodes = []; let n = 0;
  while (w.nextNode()) nodes.push(w.currentNode);
  const re = new RegExp(f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
  for (const nd of nodes) { const m = nd.nodeValue.match(re); if (m) { n += m.length; nd.nodeValue = nd.nodeValue.replace(re, () => r); } }
  toast(n ? `Replaced ${n}` : 'Nothing to replace'); dcStatus();
}
function dcLink() {
  let u = dcq('dcLinkUrl').value.trim(); if (!u) { toast('Type a web address first'); return; }
  if (!/^(https?:|mailto:)/i.test(u)) u = 'https://' + u;
  dcPageEl().focus(); document.execCommand('createLink', false, u); dcStatus();
}
function dcSpacing(v) {
  const sel = window.getSelection(), page = dcPageEl();
  if (!sel.rangeCount) { toast('Click in a paragraph first'); return; }
  let n = sel.anchorNode; n = n && n.nodeType === 3 ? n.parentNode : n;
  const blk = n && n.closest ? n.closest('p,h1,h2,h3,li,blockquote') : null;
  if (!blk || !page.contains(blk)) { toast('Click in a paragraph first'); return; }
  blk.style.lineHeight = v; dcStatus();
}
function dcSwitchRibbon(name) {
  dcq('dcWord').querySelectorAll('[data-rt]').forEach(x => x.setAttribute('aria-selected', String(x.dataset.rt === name)));
  dcq('dcWord').querySelectorAll('[data-rp]').forEach(x => { x.hidden = x.dataset.rp !== name; });
}

function dcWire2() {
  dcq('dcFindNext').addEventListener('click', dcFind);
  dcq('dcFind').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); dcFind(); } });
  dcq('dcReplAll').addEventListener('click', dcReplaceAll);
  dcq('dcPrint').addEventListener('click', () => { if (DC.view === 'word') window.print(); else toast('Switch to the Word document to print'); });
  dcq('dcLink').addEventListener('click', dcLink);
  dcq('dcLinkUrl').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); dcLink(); } });
  dcq('dcSpacing').addEventListener('change', e => { if (e.target.value) dcSpacing(e.target.value); e.target.value = ''; });
  dcq('dcPdf').querySelectorAll('.dc-mn').forEach(b => b.addEventListener('click', () => dcMenuOpen(b)));
  dcq('dcPPic').addEventListener('click', () => dcq('dcPImgIn').click());
  dcq('dcPImgIn').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) dcAddPicture(f); });
  document.addEventListener('pointerdown', e => { if (!e.target.closest || !e.target.closest('#dcDD,.dc-mn')) dcMenuClose(); });
  document.addEventListener('keydown', e => {
    if (MODE !== 'docs') return;
    if (e.key === 'Escape') dcMenuClose();
    if ((e.ctrlKey || e.metaKey) && (e.key === 'f' || e.key === 'F') && DC.view === 'word') { e.preventDefault(); dcSwitchRibbon('home'); dcq('dcFind').focus(); dcq('dcFind').select(); }
  });
}

// ---- switching between the Word and PDF sides ----
function dcView(v) {
  DC.view = v;
  dcq('dcTabWord').setAttribute('aria-selected', String(v === 'word')); dcq('dcTabPdf').setAttribute('aria-selected', String(v === 'pdf'));
  dcq('dcWord').hidden = v !== 'word'; dcq('dcPdf').hidden = v !== 'pdf';
  dcq('dcSave').textContent = v === 'pdf' ? 'Save PDF' : 'Save';
  dcq('dcExport').hidden = v === 'pdf';
  dcq('dcZoomV') && (dcq('dcZoomV').textContent = Math.round((v === 'word' ? DC.zoom : DC.pz) * 100) + '%');
  if (v === 'word') dcStatus(); else dcPdfStatus();
}
function dcSetTool(t) {
  DC.pt = t; DC.sel = null;
  dcq('dcPdf').querySelectorAll('[data-pt]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.pt === t)));
  if (DC.pdf) { for (let i = 0; i < DC.pdf.pages.length; i++) dcDrawAnn(i); }
  dcPdfStatus();
}

// ---- wiring ----
function dcInit() {
  const page = dcPageEl();
  dcNewWord(); dcView('word');
  dcq('dcTabWord').addEventListener('click', () => dcView('word'));
  dcq('dcTabPdf').addEventListener('click', () => { dcView('pdf'); });
  dcq('dcNew').addEventListener('click', () => { const go = () => { dcView('word'); dcNewWord(); }; if (DC.view === 'word' && page.innerText.trim()) { const ask = (window.parent && window.parent.p3iConfirm) ? window.parent.p3iConfirm('Start a new document? Anything not saved is lost.', 'OK', 'Cancel') : Promise.resolve(confirm('Start a new document? Anything not saved is lost.')); ask.then(ok => { if (ok) go(); }); } else go(); });
  dcq('dcOpen').addEventListener('click', () => dcq('dcIn').click());
  dcq('dcIn').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; dcOpenFile(f); });
  dcq('dcSave').addEventListener('click', dcSave);
  dcq('dcName').addEventListener('input', e => { DC.name = dcBaseName(e.target.textContent); });
  // the ribbon keeps the text selection when a button is pressed, as Word does
  dcq('dcWord').querySelector('.dc-ribbon').addEventListener('mousedown', e => { if (!e.target.closest('select,input')) e.preventDefault(); });
  dcq('dcWord').querySelectorAll('[data-rt]').forEach(b => b.addEventListener('click', () => {
    dcq('dcWord').querySelectorAll('[data-rt]').forEach(x => x.setAttribute('aria-selected', String(x === b)));
    dcq('dcWord').querySelectorAll('[data-rp]').forEach(x => { x.hidden = x.dataset.rp !== b.dataset.rt; });
  }));
  dcq('dcWord').querySelectorAll('[data-cmd]').forEach(b => b.addEventListener('click', () => {
    const c = b.dataset.cmd;
    if (c === 'copy' || c === 'cut') { dcPageEl().focus(); document.execCommand(c); return; }
    if (c === 'undo' || c === 'redo') { dcPageEl().focus(); document.execCommand(c); dcStatus(); return; }
    dcExec(c);
  }));
  dcq('dcFont').addEventListener('change', e => dcExec('fontName', e.target.value));
  dcq('dcSize').addEventListener('change', e => dcSetSize(+e.target.value));
  dcq('dcColor').addEventListener('input', e => dcExec('foreColor', e.target.value));
  dcq('dcHi').addEventListener('input', e => dcExec('backColor', e.target.value));
  dcq('dcStyle').addEventListener('change', e => dcExec('formatBlock', e.target.value));
  dcq('dcTable').addEventListener('click', () => {
    const r = Math.max(1, Math.min(20, +dcq('dcTRows').value || 2)), c = Math.max(1, Math.min(10, +dcq('dcTCols').value || 3));
    let h = '<table class="dc-tbl">'; for (let i = 0; i < r; i++) { h += '<tr>'; for (let j = 0; j < c; j++) h += '<td><br></td>'; h += '</tr>'; } h += '</table><p><br></p>';
    dcInsertHtml(h);
  });
  dcq('dcPic').addEventListener('click', () => dcq('dcPicIn').click());
  dcq('dcPicIn').addEventListener('change', e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const r = new FileReader(); r.onload = () => dcInsertHtml(`<img src="${r.result}" alt="" style="max-width:100%">`); r.readAsDataURL(f);
  });
  dcq('dcBreak').addEventListener('click', () => dcInsertHtml('<div class="dc-pb" contenteditable="false"></div><p><br></p>'));
  dcq('dcHr').addEventListener('click', () => dcExec('insertHorizontalRule'));
  dcq('dcDate').addEventListener('click', () => dcExec('insertText', new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })));
  dcq('dcPaper').addEventListener('change', e => { const [w, h] = e.target.value.split('x').map(Number); DC.paper = { w, h }; dcApplyPaper(); });
  dcq('dcOrient').addEventListener('change', e => { DC.orient = e.target.value; dcApplyPaper(); });
  dcq('dcMargin').addEventListener('change', e => { DC.margin = +e.target.value; dcApplyPaper(); });
  dcq('dcZoomIn').addEventListener('click', () => dcZoomSet(DC.zoom + 0.1));
  dcq('dcZoomOut').addEventListener('click', () => dcZoomSet(DC.zoom - 0.1));
  dcq('dcZoom100').addEventListener('click', () => dcZoomSet(1));
  dcq('dcFit').addEventListener('click', () => { const w = dcq('dcWork').clientWidth - 48, pw = +dcPageEl().style.width.replace('px', '') || 816; dcZoomSet(Math.min(1.5, w / pw)); });
  page.addEventListener('input', dcStatus);
  page.addEventListener('keyup', dcStatus);
  // PDF side
  dcq('dcPdf').querySelectorAll('[data-pt]').forEach(b => b.addEventListener('click', () => dcSetTool(b.dataset.pt)));
  dcq('dcPZi').addEventListener('click', () => dcPdfZoom(DC.pz + 0.1));
  dcq('dcPZo').addEventListener('click', () => dcPdfZoom(DC.pz - 0.1));
  dcq('dcRotL').addEventListener('click', () => dcRotatePage(-1));
  dcq('dcRotR').addEventListener('click', () => dcRotatePage(1));
  dcq('dcDelPg').addEventListener('click', dcDeletePage);
  dcq('dcPUndo').addEventListener('click', dcUndo);
  dcq('dcPDel').addEventListener('click', dcDeleteSel);
  dcq('dcPSize').addEventListener('change', () => {});
  dcq('dcPView').addEventListener('pointermove', dcPdfMove);
  dcq('dcPView').addEventListener('pointerup', dcPdfUp);
  dcq('dcPView').addEventListener('pointercancel', dcPdfUp);
  // keyboard for the PDF side: Delete removes the selected annotation, Ctrl+Z undoes
  document.addEventListener('keydown', e => {
    if (MODE !== 'docs' || DC.view !== 'pdf' || e.target.closest && e.target.closest('input,select,textarea,[contenteditable=true]')) return;
    if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z') && !e.shiftKey) { e.preventDefault(); dcUndo(); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); dcDeleteSel(); return; }
    if (e.key === 'Escape') { DC.sel = null; if (DC.pdf) for (let i = 0; i < DC.pdf.pages.length; i++) dcDrawAnn(i); }
  });
  document.addEventListener('keydown', e => { if (MODE === 'docs' && (e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) { e.preventDefault(); dcSave(); } });
  dcSetTool('select');
  dcPdfStatus();
  dcWire2();
}
if (MODE === 'docs') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', dcInit); else dcInit(); }
