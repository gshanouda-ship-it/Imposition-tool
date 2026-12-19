/* ---- Image Studio Layers: stacked pictures and PDF pages (phase 1) plus drawn objects (phase 2): rectangles,
   ellipses, lines, pen paths with curves and text. Positions are in inches. Exports: PNG, JPEG, PDF (vector
   where drawn) and SVG. ---- */
const CP = { on: false, doc: { w: 8.5, h: 11, dpi: 300 }, layers: [], sel: null, item: null, cvs: {}, zoom: 1, panX: 0, panY: 0,
  undo: [], redo: [], nextId: 1, drag: null, space: false, gesture: false, cv: null, ctx: null, dpr: 1, S: 1, ox: 0, oy: 0,
  tool: 'select', pen: null, ghost: null, style: { fill: '#ffd166', stroke: '#1b1a1a', sw: 1, size: 24 }, mctx: null, rc: {}, area: null, marq: null, adj: null, maskEdit: false, brush: { size: 24, color: '#1b1a1a' } };
const TXT_ASC = 0.8, TXT_LH = 1.2;   // text: ascent and line height, in em
// text fonts: name, CSS family, and the PDF standard family used in the PDF export
const COMP_FONTS = { sans: ['Sans (Helvetica)', 'Helvetica, Arial, sans-serif', 'Helvetica'], serif: ['Serif (Times)', "Georgia, 'Times New Roman', serif", 'Times'], mono: ['Mono (Courier)', "'Courier New', Courier, monospace", 'Courier'], display: ['Display (Impact)', "Impact, 'Arial Black', sans-serif", 'Helvetica'] };
const compLead = it => it.lead || TXT_LH;
const compFontStr = (it, px) => `${it.italic ? 'italic ' : ''}${it.bold || it.font === 'display' ? 'bold ' : ''}${px}px ${(COMP_FONTS[it.font] || COMP_FONTS.sans)[1]}`;
function compPdfFontName(it) {
  const fam = (COMP_FONTS[it.font] || COMP_FONTS.sans)[2], b = !!(it.bold || it.font === 'display'), i = !!it.italic;
  if (fam === 'Times') return b && i ? 'TimesRomanBoldItalic' : b ? 'TimesRomanBold' : i ? 'TimesRomanItalic' : 'TimesRoman';
  if (fam === 'Courier') return b && i ? 'CourierBoldOblique' : b ? 'CourierBold' : i ? 'CourierOblique' : 'Courier';
  return b && i ? 'HelveticaBoldOblique' : b ? 'HelveticaBold' : i ? 'HelveticaOblique' : 'Helvetica';
}
const compPdfFont = (() => { const cache = new WeakMap(); return async (pdf, n) => { let m = cache.get(pdf); if (!m) cache.set(pdf, m = {}); return m[n] || (m[n] = await pdf.embedFont(PDFLib.StandardFonts[n])); }; })();

const compEl = id => document.getElementById(id);
const compSel = () => CP.layers.find(l => l.id === CP.sel) || null;
const compRot = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
const compEsc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const compClone = o => JSON.parse(JSON.stringify(o));
const compNewId = () => CP.nextId++;
const compItem = (l, id) => (l && l.items ? l.items.find(i => i.id === id) : null) || null;
function compFindItem(id) { for (const l of CP.layers) if (l.kind === 'vec') { const it = compItem(l, id); if (it) return { l, it }; } return null; }
const compSelItem = () => { const s = compSel(); return s && s.kind === 'vec' && CP.item ? compItem(s, CP.item) : null; };

// ---- undo and redo: the layer list and the page size are saved as text; picture pixels never change ----
function compSnapshot() { return JSON.stringify({ layers: CP.layers, sel: CP.sel, item: CP.item, doc: CP.doc }); }
// an undo step is the structure plus, for any picture or mask it changes, a copy of its pixels as they were
function compCapture(keys) { const px = {}; for (const k of keys) { const cv = CP.cvs[k]; px[k] = cv ? compCloneCv(cv) : null; } return px; }
function compPush(keys) { CP.undo.push({ s: compSnapshot(), px: keys && keys.length ? compCapture(keys) : null }); compTrim(); CP.redo = []; }
function compApply(e) {
  const o = JSON.parse(e.s); CP.layers = o.layers; CP.sel = o.sel; CP.item = o.item; CP.doc = o.doc;
  for (const k of Object.keys(e.px || {})) { if (e.px[k]) CP.cvs[k] = e.px[k]; else delete CP.cvs[k]; }
  CP.rc = {}; compRefresh();
}
function compUndo() {
  if (CP.adj) adjFinish();
  if (!CP.undo.length) return;
  const e = CP.undo.pop(); CP.redo.push({ s: compSnapshot(), px: compCapture(Object.keys(e.px || {})) }); compApply(e);
}
function compRedo() {
  if (CP.adj) adjFinish();
  if (!CP.redo.length) return;
  const e = CP.redo.pop(); CP.undo.push({ s: compSnapshot(), px: compCapture(Object.keys(e.px || {})) }); compApply(e);
}

// ---- the page on screen: CP.S screen pixels per inch, page origin at CP.ox, CP.oy ----
function compView() {
  const cw = CP.cv.clientWidth, ch = CP.cv.clientHeight;
  const fit = Math.max(0.01, Math.min((cw - 60) / CP.doc.w, (ch - 60) / CP.doc.h));
  CP.S = fit * CP.zoom;
  CP.ox = (cw - CP.doc.w * CP.S) / 2 + CP.panX; CP.oy = (ch - CP.doc.h * CP.S) / 2 + CP.panY;
}
function compPoint(e) { const r = CP.cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
function compInch(px, py) { compView(); return [(px - CP.ox) / CP.S, (py - CP.oy) / CP.S]; }

// ---- text: measured in inches so the same numbers serve the screen, the PDF and the SVG ----
function compTextSize(it) {
  if (!CP.mctx) CP.mctx = document.createElement('canvas').getContext('2d');
  const lines = String(it.text || '').split('\n'), em = it.size / 72, c = CP.mctx;
  c.font = compFontStr(it, 100);
  let w = 0; for (const ln of lines) w = Math.max(w, c.measureText(ln).width / 100 * em);
  return { w: Math.max(0.05, w), h: lines.length * em * compLead(it), lh: em * compLead(it) };
}
// the bounding box of an object in inches
function compItemBox(it) {
  if (it.t === 'rect' || it.t === 'ellipse') return { x0: it.x, y0: it.y, x1: it.x + it.w, y1: it.y + it.h };
  if (it.t === 'line') return { x0: Math.min(it.pts[0], it.pts[2]), y0: Math.min(it.pts[1], it.pts[3]), x1: Math.max(it.pts[0], it.pts[2]), y1: Math.max(it.pts[1], it.pts[3]) };
  if (it.t === 'text') { const m = compTextSize(it); return { x0: it.x, y0: it.y, x1: it.x + m.w, y1: it.y + m.h }; }
  const xs = [], ys = [];
  for (const a of it.anc) for (const p of [[a.x, a.y], [a.ix, a.iy], [a.ox, a.oy]]) { xs.push(p[0]); ys.push(p[1]); }
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}
// move an object by (dx, dy) inches
function compShiftItem(it, dx, dy) {
  if (it.t === 'rect' || it.t === 'ellipse' || it.t === 'text') { it.x += dx; it.y += dy; }
  else if (it.t === 'line') { it.pts = [it.pts[0] + dx, it.pts[1] + dy, it.pts[2] + dx, it.pts[3] + dy]; }
  else for (const a of it.anc) { a.x += dx; a.y += dy; a.ix += dx; a.iy += dy; a.ox += dx; a.oy += dy; }
}
// stretch an object from its old box to a new box
function compScaleItem(it, ob, nb) {
  const sx = ob.x1 - ob.x0 > 1e-6 ? (nb.x1 - nb.x0) / (ob.x1 - ob.x0) : 1, sy = ob.y1 - ob.y0 > 1e-6 ? (nb.y1 - nb.y0) / (ob.y1 - ob.y0) : 1;
  const mx = x => nb.x0 + (x - ob.x0) * sx, my = y => nb.y0 + (y - ob.y0) * sy;
  if (it.t === 'rect' || it.t === 'ellipse') { it.x = mx(it.x); it.y = my(it.y); it.w = Math.max(0.02, it.w * sx); it.h = Math.max(0.02, it.h * sy); }
  else if (it.t === 'line') it.pts = [mx(it.pts[0]), my(it.pts[1]), mx(it.pts[2]), my(it.pts[3])];
  else if (it.t === 'text') { it.x = mx(it.x); it.y = my(it.y); it.size = Math.max(1, it.size * sy); }
  else for (const a of it.anc) { a.x = mx(a.x); a.y = my(a.y); a.ix = mx(a.ix); a.iy = my(a.iy); a.ox = mx(a.ox); a.oy = my(a.oy); }
}

// ---- painting: one routine draws the page on screen, into PNG and JPEG files; k = pixels per inch ----
function compAnchorsCtx(ctx, anc, closed, X, Y) {
  if (!anc.length) return;
  ctx.moveTo(X(anc[0].x), Y(anc[0].y));
  for (let i = 1; i < anc.length; i++) { const p = anc[i - 1], c = anc[i]; ctx.bezierCurveTo(X(p.ox), Y(p.oy), X(c.ix), Y(c.iy), X(c.x), Y(c.y)); }
  if (closed && anc.length > 1) { const p = anc[anc.length - 1], c = anc[0]; ctx.bezierCurveTo(X(p.ox), Y(p.oy), X(c.ix), Y(c.iy), X(c.x), Y(c.y)); ctx.closePath(); }
}
function compPaintItem(ctx, it, k, tx, ty) {
  const X = v => tx + v * k, Y = v => ty + v * k, lw = (it.sw || 0) / 72 * k;
  ctx.save(); ctx.globalAlpha = ctx.globalAlpha * (it.op == null ? 1 : it.op);
  if (it.t === 'text') {
    ctx.fillStyle = it.fill || '#000000'; ctx.textBaseline = 'alphabetic'; ctx.font = compFontStr(it, it.size / 72 * k);
    const lines = String(it.text || '').split('\n'), lh = it.size / 72 * compLead(it) * k, base = Y(it.y) + TXT_ASC * it.size / 72 * k;
    const bw = Math.max(0, ...lines.map(ln => ctx.measureText(ln).width));
    lines.forEach((ln, i) => { const lw = ctx.measureText(ln).width, off = it.align === 'center' ? (bw - lw) / 2 : it.align === 'right' ? bw - lw : 0; ctx.fillText(ln, X(it.x) + off, base + i * lh); });
    ctx.restore(); return;
  }
  ctx.beginPath();
  if (it.t === 'rect') ctx.rect(X(it.x), Y(it.y), it.w * k, it.h * k);
  else if (it.t === 'ellipse') ctx.ellipse(X(it.x + it.w / 2), Y(it.y + it.h / 2), it.w * k / 2, it.h * k / 2, 0, 0, Math.PI * 2);
  else if (it.t === 'line') { ctx.moveTo(X(it.pts[0]), Y(it.pts[1])); ctx.lineTo(X(it.pts[2]), Y(it.pts[3])); }
  else if (it.t === 'path') compAnchorsCtx(ctx, it.anc, it.closed, X, Y);
  if (it.fill && it.t !== 'line') { ctx.fillStyle = it.fill; ctx.fill(); }
  if (it.stroke && lw > 0) { ctx.strokeStyle = it.stroke; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.stroke(); }
  ctx.restore();
}
function compPaintLayers(ctx, k, tx, ty) {
  for (const l of CP.layers) {
    if (!l.vis) continue;
    ctx.save(); ctx.globalAlpha = l.op; ctx.globalCompositeOperation = l.blend || 'source-over';
    if (l.kind === 'vec') { for (const it of l.items) compPaintItem(ctx, it, k, tx, ty); }
    else {
      const img = compLayerCanvas(l);
      if (img) { ctx.translate(tx + l.cx * k, ty + l.cy * k); ctx.rotate(l.rot * Math.PI / 180); ctx.drawImage(img, -l.w * k / 2, -l.h * k / 2, l.w * k, l.h * k); }
    }
    ctx.restore();
  }
}

// ---- handles: a picture turns and scales; a drawn object scales from its box ----
function compBox(l) {
  const S = CP.S, cx = CP.ox + l.cx * S, cy = CP.oy + l.cy * S, a = l.rot * Math.PI / 180, hw = l.w * S / 2, hh = l.h * S / 2;
  const P = (x, y) => { const r = compRot(x, y, a); return [cx + r[0], cy + r[1]]; };
  const hs = [];
  for (const sx of [-1, 0, 1]) for (const sy of [-1, 0, 1]) if (sx || sy) hs.push({ sx, sy, p: P(sx * hw, sy * hh) });
  return { hs, rot: P(0, -hh - 26), P, hw, hh };
}
function compHandles(l) {
  const ctx = CP.ctx, b = compBox(l), corners = [b.P(-b.hw, -b.hh), b.P(b.hw, -b.hh), b.P(b.hw, b.hh), b.P(-b.hw, b.hh)];
  ctx.save(); ctx.strokeStyle = '#1b63e0'; ctx.fillStyle = '#fff'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(corners[0][0], corners[0][1]); corners.slice(1).forEach(p => ctx.lineTo(p[0], p[1])); ctx.closePath(); ctx.stroke();
  ctx.beginPath(); const top = b.P(0, -b.hh); ctx.moveTo(top[0], top[1]); ctx.lineTo(b.rot[0], b.rot[1]); ctx.stroke();
  for (const h of b.hs) { ctx.fillRect(h.p[0] - 4, h.p[1] - 4, 8, 8); ctx.strokeRect(h.p[0] - 4, h.p[1] - 4, 8, 8); }
  ctx.beginPath(); ctx.arc(b.rot[0], b.rot[1], 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.restore();
}
function compItemHandlePts(b) {
  const S = CP.S, xs = [b.x0, (b.x0 + b.x1) / 2, b.x1], ys = [b.y0, (b.y0 + b.y1) / 2, b.y1], out = [];
  for (const sx of [-1, 0, 1]) for (const sy of [-1, 0, 1]) if (sx || sy) out.push({ sx, sy, p: [CP.ox + xs[sx + 1] * S, CP.oy + ys[sy + 1] * S] });
  return out;
}
function compItemHandles(it) {
  const ctx = CP.ctx, b = compItemBox(it), S = CP.S;
  const x0 = CP.ox + b.x0 * S, x1 = CP.ox + b.x1 * S, y0 = CP.oy + b.y0 * S, y1 = CP.oy + b.y1 * S;
  ctx.save(); ctx.strokeStyle = '#1b63e0'; ctx.lineWidth = 1; ctx.setLineDash([4, 3]); ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
  ctx.setLineDash([]); ctx.fillStyle = '#fff'; ctx.lineWidth = 1.5;
  for (const h of compItemHandlePts(b)) { ctx.fillRect(h.p[0] - 4, h.p[1] - 4, 8, 8); ctx.strokeRect(h.p[0] - 4, h.p[1] - 4, 8, 8); }
  ctx.restore();
}
function compDraw() {
  if (!CP.on || !CP.ctx) return;
  const ctx = CP.ctx, cw = CP.cv.clientWidth, ch = CP.cv.clientHeight;
  ctx.setTransform(CP.dpr, 0, 0, CP.dpr, 0, 0); ctx.clearRect(0, 0, cw, ch);
  compView();
  const pw = CP.doc.w * CP.S, ph = CP.doc.h * CP.S;
  ctx.fillStyle = '#fff'; ctx.fillRect(CP.ox, CP.oy, pw, ph);
  ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1; ctx.strokeRect(CP.ox + .5, CP.oy + .5, pw - 1, ph - 1);
  compPaintLayers(ctx, CP.S, CP.ox, CP.oy);
  if (CP.guides) { ctx.save(); ctx.strokeStyle = '#e0107a'; ctx.lineWidth = 1; ctx.setLineDash([5, 3]); ctx.beginPath(); const g = CP.guides; if (g.x !== null) { const X = CP.ox + g.x * CP.S; ctx.moveTo(X, CP.oy); ctx.lineTo(X, CP.oy + ph); } if (g.y !== null) { const Y = CP.oy + g.y * CP.S; ctx.moveTo(CP.ox, Y); ctx.lineTo(CP.ox + pw, Y); } ctx.stroke(); ctx.restore(); }
  compDrawArea(ctx);
  compDrawBrushRing(ctx);
  if (CP.ghost) { ctx.save(); ctx.globalAlpha = 0.7; compPaintItem(ctx, CP.ghost, CP.S, CP.ox, CP.oy); ctx.restore(); }
  if (CP.pen && CP.pen.anc.length) {
    const anc = CP.pen.hover ? CP.pen.anc.concat([{ x: CP.pen.hover[0], y: CP.pen.hover[1], ix: CP.pen.hover[0], iy: CP.pen.hover[1], ox: CP.pen.hover[0], oy: CP.pen.hover[1] }]) : CP.pen.anc;
    ctx.save(); ctx.beginPath(); compAnchorsCtx(ctx, anc, false, v => CP.ox + v * CP.S, v => CP.oy + v * CP.S);
    ctx.strokeStyle = '#1b63e0'; ctx.lineWidth = 1.2; ctx.setLineDash([5, 3]); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#1b63e0';
    CP.pen.anc.forEach((a, i) => { const x = CP.ox + a.x * CP.S, y = CP.oy + a.y * CP.S; ctx.fillRect(x - 3.5, y - 3.5, 7, 7); ctx.strokeRect(x - 3.5, y - 3.5, 7, 7); if (i === 0) { ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.stroke(); } });
    ctx.restore();
  }
  const s = compSel();
  if (s && s.kind === 'img' && CP.tool !== 'crop') compHandles(s);
  if (CP.tool === 'crop') cropDraw(ctx);
  const it = compSelItem(); if (it) compItemHandles(it);
}

// ---- hit testing: the topmost object under the pointer, with its handles first ----
function compItemHit(it, ix, iy, tol) {
  const b = compItemBox(it), lw = (it.sw || 0) / 72 / 2;
  if (it.t === 'ellipse') { const rx = it.w / 2 + tol, ry = it.h / 2 + tol, cx = it.x + it.w / 2, cy = it.y + it.h / 2; return ((ix - cx) / rx) ** 2 + ((iy - cy) / ry) ** 2 <= 1; }
  if (it.t === 'line') {
    const [x1, y1, x2, y2] = it.pts, dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy || 1e-9;
    const t = Math.max(0, Math.min(1, ((ix - x1) * dx + (iy - y1) * dy) / L));
    return Math.hypot(ix - (x1 + t * dx), iy - (y1 + t * dy)) <= tol + lw;
  }
  return ix >= b.x0 - tol && ix <= b.x1 + tol && iy >= b.y0 - tol && iy <= b.y1 + tol;
}
function compHit(px, py) {
  const l = compSel(), it = compSelItem();
  if (l && l.kind === 'img') {
    const b = compBox(l);
    for (const h of b.hs) if (Math.hypot(px - h.p[0], py - h.p[1]) <= 7) return { type: 'scale', sx: h.sx, sy: h.sy };
    if (Math.hypot(px - b.rot[0], py - b.rot[1]) <= 8) return { type: 'rot' };
  }
  if (it) {
    for (const h of compItemHandlePts(compItemBox(it))) if (Math.hypot(px - h.p[0], py - h.p[1]) <= 7) return { type: 'iscale', sx: h.sx, sy: h.sy };
  }
  const [ix, iy] = compInch(px, py), tol = 5 / CP.S;
  for (let i = CP.layers.length - 1; i >= 0; i--) {
    const q = CP.layers[i]; if (!q.vis) continue;
    if (q.kind === 'vec') {
      for (let j = q.items.length - 1; j >= 0; j--) if (compItemHit(q.items[j], ix, iy, tol)) return { type: 'item', lid: q.id, id: q.items[j].id };
    } else if (CP.cvs[q.id]) {
      const d = compRot(ix - q.cx, iy - q.cy, -q.rot * Math.PI / 180);
      if (Math.abs(d[0]) <= q.w / 2 && Math.abs(d[1]) <= q.h / 2) return { type: 'layer', id: q.id };
    }
  }
  return null;
}

// ---- pointer: select and move, handles, drawing tools, pen paths and panning ----
function compDown(e) {
  if (!CP.on) return;
  CP.gesture = false;
  if (document.activeElement && document.activeElement !== document.body && document.activeElement.blur) document.activeElement.blur();
  const [px, py] = compPoint(e);
  if (e.button === 1 || CP.space) { CP.drag = { type: 'pan', x: px, y: py, px0: CP.panX, py0: CP.panY }; CP.cv.setPointerCapture(e.pointerId); return; }
  const ip = compInch(px, py);
  if (CP.tool === 'brush' || CP.tool === 'erase') {
    const l = compSel();
    if (!l || l.kind !== 'img' || !CP.cvs[l.id]) { toast('Select a picture layer first'); return; }
    if (CP.maskEdit && !CP.cvs['m' + l.id]) { toast('Add a mask to this picture first'); return; }
    if (CP.adj) adjFinish();
    const key = CP.maskEdit ? 'm' + l.id : l.id;
    compPush([key]);
    CP.drag = { type: 'paint', lid: l.id, key, last: ip };
    CP.cv.setPointerCapture(e.pointerId); compPaintSeg(l, key, ip, ip); compDraw(); return;
  }
  if (CP.tool === 'marq' || CP.tool === 'marqe') { CP.drag = { type: 'marq', shape: CP.tool, ip }; CP.cv.setPointerCapture(e.pointerId); return; }
  if (CP.tool === 'lasso') { CP.drag = { type: 'lasso', pts: [ip] }; CP.lassoPts = CP.drag.pts; CP.cv.setPointerCapture(e.pointerId); return; }
  if (CP.tool === 'crop') {
    if (!CP.crop) { toast('Select a picture layer first'); return; }
    const h = cropHit(px, py); if (!h) return;
    CP.drag = { type: 'crop', mode: h, ip, orig: Object.assign({}, CP.crop) }; CP.cv.setPointerCapture(e.pointerId); return;
  }
  if (CP.tool === 'pen') {
    const pen = CP.pen || (CP.pen = { anc: [], hover: null, drag: null });
    if (pen.anc.length >= 2 && Math.hypot(px - (CP.ox + pen.anc[0].x * CP.S), py - (CP.oy + pen.anc[0].y * CP.S)) <= 8) { compPenFinish(true); return; }
    pen.anc.push({ x: ip[0], y: ip[1], ix: ip[0], iy: ip[1], ox: ip[0], oy: ip[1] }); pen.drag = pen.anc.length - 1;
    CP.cv.setPointerCapture(e.pointerId); compDraw(); return;
  }
  if (CP.tool === 'marker' || CP.tool === 'sign') { CP.drag = { type: 'free', tool: CP.tool, pts: [ip] }; CP.cv.setPointerCapture(e.pointerId); return; }
  if (CP.tool === 'text') {
    compPush();
    const lay = compTarget(), it = compNewItem('text', { x: ip[0], y: ip[1], text: 'Text', size: CP.style.size, fill: '#1b1a1a', stroke: null, sw: 0 });
    lay.items.push(it); CP.sel = lay.id; CP.item = it.id; compSetTool('select'); compRefresh();
    compEl('compText').focus(); compEl('compText').select();
    return;
  }
  if (CP.tool !== 'select') { CP.drag = { type: 'create', x: px, y: py, ip }; CP.cv.setPointerCapture(e.pointerId); return; }
  const h = compHit(px, py);
  if (!h) { CP.sel = null; CP.item = null; compRefresh(); return; }
  if (h.type === 'item') { CP.sel = h.lid; CP.item = h.id; }
  else if (h.type === 'layer') { CP.sel = h.id; CP.item = null; }
  const l = compSel(); if (!l) return;
  if (h.type === 'iscale') {
    const it = compSelItem(); if (!it) return;
    CP.drag = { type: 'iscale', sx: h.sx, sy: h.sy, lid: l.id, id: it.id, orig: compClone(it), ob: compItemBox(it), ip, x: px, y: py, snapped: false };
  } else if (h.type === 'item' && l.grp) {
    CP.drag = { type: 'gmove', lid: l.id, orig: l.items.map(compClone), ip, x: px, y: py, snapped: false };
  } else if (h.type === 'item') {
    const it = compSelItem(); CP.drag = { type: 'imove', lid: l.id, id: it.id, orig: compClone(it), ip, x: px, y: py, snapped: false };
  } else {
    const s = { cx: l.cx, cy: l.cy, w: l.w, h: l.h, rot: l.rot };
    const type = h.type === 'layer' ? 'move' : h.type;
    CP.drag = { type, sx: h.sx, sy: h.sy, id: l.id, start: s, ip, x: px, y: py, snapped: false, a0: Math.atan2(ip[1] - s.cy, ip[0] - s.cx) };
  }
  CP.cv.setPointerCapture(e.pointerId); compRefresh();
}
// snapping: a moved object lines up with the page edges and centre, and with the edges and centres of other objects
function compSnapItem(it, id) {
  const th = 6 / CP.S, b = compItemBox(it), W = CP.doc.w, H = CP.doc.h, tx = [0, W / 2, W], ty = [0, H / 2, H];
  CP.layers.forEach(l => { if (l.kind === 'vec') l.items.forEach(o => { if (o.id === id) return; const q = compItemBox(o); tx.push(q.x0, (q.x0 + q.x1) / 2, q.x1); ty.push(q.y0, (q.y0 + q.y1) / 2, q.y1); }); });
  const best = (vals, tg) => { let bd = null; for (const v of vals) for (const t of tg) { const d = t - v; if (Math.abs(d) <= th && (!bd || Math.abs(d) < Math.abs(bd.d))) bd = { d, t }; } return bd; };
  const bx = best([b.x0, (b.x0 + b.x1) / 2, b.x1], tx), by = best([b.y0, (b.y0 + b.y1) / 2, b.y1], ty);
  return { dx: bx ? bx.d : 0, dy: by ? by.d : 0, g: { x: bx ? bx.t : null, y: by ? by.t : null } };
}
function compMove(e) {
  const [px, py] = compPoint(e);
  if (CP.pen && CP.tool === 'pen') {
    const pen = CP.pen, ip = compInch(px, py);
    if (pen.drag !== null) {
      const a = pen.anc[pen.drag];
      a.ox = ip[0]; a.oy = ip[1]; a.ix = 2 * a.x - ip[0]; a.iy = 2 * a.y - ip[1];
    } else pen.hover = ip;
    compDraw(); return;
  }
  if (!CP.drag && (CP.tool === 'brush' || CP.tool === 'erase')) { CP.hover = [px, py]; compDraw(); return; }
  const d = CP.drag; if (!d) return;
  if (d.type === 'paint') { const l = CP.layers.find(q => q.id === d.lid), ip = compInch(px, py); if (l) compPaintSeg(l, d.key, d.last, ip); d.last = ip; compDraw(); return; }
  if (d.type === 'marq') { CP.marq = { shape: d.shape, a: d.ip, b: compInch(px, py) }; compDraw(); return; }
  if (d.type === 'lasso') { const q = compInch(px, py), last = d.pts[d.pts.length - 1]; if (Math.hypot(q[0] - last[0], q[1] - last[1]) > 0.01) d.pts.push(q); compDraw(); return; }
  if (d.type === 'crop') { cropDrag(d, compInch(px, py)); compDraw(); compPanel(); return; }
  if (d.type === 'pan') { CP.panX = d.px0 + (px - d.x); CP.panY = d.py0 + (py - d.y); compDraw(); return; }
  if (d.type === 'create') {
    const ip = compInch(px, py);
    CP.ghost = compShapeFrom(d.ip, ip, CP.tool);
    compDraw(); return;
  }
  if (d.type === 'free') { const q = compInch(px, py), last = d.pts[d.pts.length - 1]; if (Math.hypot(q[0] - last[0], q[1] - last[1]) > 0.01) d.pts.push(q); CP.ghost = compFreeItem(d.tool, d.pts); compDraw(); return; }
  if (!d.snapped) { if (Math.hypot(px - d.x, py - d.y) < 3) return; compPush(); d.snapped = true; }
  const ip = compInch(px, py);
  if (d.type === 'gmove') {
    const l = CP.layers.find(q => q.id === d.lid); if (!l) return;
    const dx = ip[0] - d.ip[0], dy = ip[1] - d.ip[1];
    l.items.forEach((it, i) => { const c = compClone(d.orig[i]); compShiftItem(c, dx, dy); Object.keys(it).forEach(k => delete it[k]); Object.assign(it, c); });
    compDraw(); compPanel(); compInfo(); return;
  }
  if (d.type === 'imove' || d.type === 'iscale') {
    const f = compFindItem(d.id); if (!f) return;
    const it = compClone(d.orig);
    if (d.type === 'imove') { compShiftItem(it, ip[0] - d.ip[0], ip[1] - d.ip[1]); if (!e.altKey) { const sn = compSnapItem(it, d.id); compShiftItem(it, sn.dx, sn.dy); CP.guides = sn.g; } else CP.guides = null; }
    else {
      const ob = d.ob, nb = { x0: ob.x0, x1: ob.x1, y0: ob.y0, y1: ob.y1 };
      if (d.sx < 0) nb.x0 = Math.min(ip[0], ob.x1 - 0.02); if (d.sx > 0) nb.x1 = Math.max(ip[0], ob.x0 + 0.02);
      if (d.sy < 0) nb.y0 = Math.min(ip[1], ob.y1 - 0.02); if (d.sy > 0) nb.y1 = Math.max(ip[1], ob.y0 + 0.02);
      compScaleItem(it, ob, nb);
    }
    Object.keys(f.it).forEach(k => delete f.it[k]); Object.assign(f.it, it);
    compDraw(); compPanel(); compInfo(); return;
  }
  const l = CP.layers.find(q => q.id === d.id); if (!l) return;
  if (d.type === 'move') { l.cx = d.start.cx + (ip[0] - d.ip[0]); l.cy = d.start.cy + (ip[1] - d.ip[1]); }
  else if (d.type === 'rot') {
    let deg = d.start.rot + (Math.atan2(ip[1] - d.start.cy, ip[0] - d.start.cx) - d.a0) * 180 / Math.PI;
    if (e.shiftKey) deg = Math.round(deg / 15) * 15;
    l.rot = deg;
  } else if (d.type === 'scale') {
    const s = d.start, W0 = s.w, H0 = s.h, a = s.rot * Math.PI / 180, sx = d.sx, sy = d.sy;
    const aL = compRot(-sx * W0 / 2, -sy * H0 / 2, a), anc = [s.cx + aL[0], s.cy + aL[1]];
    const q = compRot(ip[0] - anc[0], ip[1] - anc[1], -a);
    let Wn = W0, Hn = H0;
    if (sx && sy && e.shiftKey) { const k = Math.max(0.01, (sx * q[0] / W0 + sy * q[1] / H0) / 2); Wn = W0 * k; Hn = H0 * k; }
    else { if (sx) Wn = Math.max(0.02, sx * q[0]); if (sy) Hn = Math.max(0.02, sy * q[1]); }   // corners are free; Shift keeps the proportions
    const c = compRot(sx * Wn / 2, sy * Hn / 2, a);
    l.cx = anc[0] + c[0]; l.cy = anc[1] + c[1]; l.w = Wn; l.h = Hn;
  }
  compDraw(); compPanel(); compInfo();
}
function compUp(e) {
  const d = CP.drag; CP.guides = null;
  if (d && d.type === 'lasso') { CP.area = d.pts.length >= 3 ? d.pts.map(q => [q[0], q[1]]) : null; CP.lassoPts = null; CP.drag = null; CP.rc = {}; compRefresh(); try { CP.cv.releasePointerCapture(e.pointerId); } catch (x) {} return; }
  if (d && d.type === 'crop') { CP.drag = null; compDraw(); compPanel(); try { CP.cv.releasePointerCapture(e.pointerId); } catch (x) {} return; }
  if (d && (d.type === 'marq' || d.type === 'paint')) {
    if (d.type === 'marq') { const p = CP.marq; CP.marq = null; CP.area = p ? compAreaPts(p.shape, p.a, p.b) : null; }
    CP.drag = null; CP.rc = {}; compRefresh();
    try { CP.cv.releasePointerCapture(e.pointerId); } catch (x) {}
    return;
  }
  if (d && d.type === 'free') {
    CP.ghost = null; CP.drag = null;
    if (d.pts.length >= 2) { compPush(); const lay = compTarget(), it = compFreeItem(d.tool, d.pts); lay.items.push(it); CP.sel = lay.id; CP.item = it.id; compSetTool('select'); compRefresh(); }
    else compDraw();
    try { CP.cv.releasePointerCapture(e.pointerId); } catch (x) {}
    return;
  }
  if (d && d.type === 'create') {
    const [px, py] = compPoint(e), ip = compInch(px, py);
    CP.ghost = null; CP.drag = null;
    const it = compShapeFrom(d.ip, ip, CP.tool);
    if (it && (CP.tool === 'note' || CP.tool === 'table')) { compPush(); const lay = compGroupFrom(CP.tool, it); CP.sel = lay.id; CP.item = null; compSetTool('select'); compRefresh(); }
    else if (it) {
      compPush(); const lay = compTarget(); lay.items.push(it); CP.sel = lay.id; CP.item = it.id; compSetTool('select'); compRefresh();
    } else compDraw();
  }
  if (CP.pen && CP.pen.drag !== null) CP.pen.drag = null;
  if (CP.drag && CP.drag.type === 'pan') CP.drag = null;
  else if (d && d.type !== 'create') { CP.drag = null; compRefresh(); }
  CP.drag = null;
  try { CP.cv.releasePointerCapture(e.pointerId); } catch (x) {}
}
// a new rectangle, ellipse or line from a drag; a click makes a 1-inch shape
function compShapeFrom(a, b, tool) {
  const st = CP.style;
  if (tool === 'line') {
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.02) return null;
    return compNewItem('line', { pts: [a[0], a[1], b[0], b[1]], fill: null, stroke: st.stroke, sw: st.sw });
  }
  if (!['rect', 'ellipse', 'note', 'table'].includes(tool)) return null;
  let x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]), w = Math.abs(b[0] - a[0]), h = Math.abs(b[1] - a[1]);
  if (w < 0.05 && h < 0.05) { w = 1; h = 1; }
  w = Math.max(0.05, w); h = Math.max(0.05, h);
  if (tool === 'note') return compNewItem('rect', { x, y, w, h, fill: '#ffe066', stroke: null, sw: 0 });
  if (tool === 'table') return compNewItem('rect', { x, y, w, h, fill: null, stroke: '#1b1a1a', sw: 1 });
  return compNewItem(tool, { x, y, w, h, fill: st.fill, stroke: st.stroke, sw: st.sw });
}
// a sticky note or table: its parts go in one drawing layer that moves as one
function compGroupFrom(tool, box) {
  const items = [box];
  if (tool === 'note') items.push(compNewItem('text', { x: box.x + 0.12, y: box.y + 0.12, text: 'Note', size: 14, fill: '#1b1a1a', stroke: null, sw: 0 }));
  else {
    const R = 3, C = 3, col = box.stroke, sw = box.sw || 1;
    for (let r = 1; r < R; r++) { const y = box.y + box.h * r / R; items.push(compNewItem('line', { pts: [box.x, y, box.x + box.w, y], fill: null, stroke: col, sw })); }
    for (let c = 1; c < C; c++) { const x = box.x + box.w * c / C; items.push(compNewItem('line', { pts: [x, box.y, x, box.y + box.h], fill: null, stroke: col, sw })); }
  }
  const lay = { id: compNewId(), kind: 'vec', name: tool === 'note' ? 'Sticky note' : 'Table', items, op: 1, vis: true, grp: true };
  CP.layers.push(lay); return lay;
}
function compWheel(e) {
  if (!CP.on) return;
  e.preventDefault();
  CP.zoom = Math.min(8, Math.max(0.2, CP.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
  compDraw();
}
function compNewItem(t, props) { return Object.assign({ id: compNewId(), t, op: 1, fill: null, stroke: null, sw: 1 }, props); }
// the layer that drawings go into: the selected drawing layer, or a new one on top
function compTarget() {
  const s = compSel(); if (s && s.kind === 'vec') return s;
  const n = CP.layers.filter(l => l.kind === 'vec').length + 1;
  const v = { id: compNewId(), kind: 'vec', name: 'Drawing ' + n, items: [], op: 1, vis: true };
  CP.layers.push(v); CP.sel = v.id; CP.item = null; return v;
}
function compPenFinish(closed) {
  const pen = CP.pen; CP.pen = null;
  if (!pen || pen.anc.length < 2) { compDraw(); return; }
  compPush();
  const lay = compTarget(), st = CP.style;
  const it = compNewItem('path', { anc: pen.anc, closed: !!closed, fill: closed ? st.fill : null, stroke: st.stroke, sw: st.sw });
  lay.items.push(it); CP.sel = lay.id; CP.item = it.id; compRefresh();
}
function compSetTool(t) {
  if (CP.adj) adjFinish();
  CP.tool = t; CP.ghost = null; CP.lassoPts = null;
  if (t === 'crop') cropStart(); else CP.crop = null;
  const cr = compEl('compCropRow'); if (cr) cr.hidden = t !== 'crop';
  if (t !== 'pen') CP.pen = null;
  document.querySelectorAll('#imgRoot .comp-tpop [data-tool]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tool === t)));
  const cur = document.querySelector('#imgRoot .comp-tpop [data-tool="' + t + '"]');
  if (cur) ['compT', 'compFT'].forEach(pre => { if (compEl(pre + 'rigIco')) { compEl(pre + 'rigIco').innerHTML = cur.querySelector('svg').outerHTML; compEl(pre + 'rigIco').dataset.t = t; compEl(pre + 'rigLab').textContent = cur.querySelector('span').textContent; } });
  if (CP.cv) CP.cv.style.cursor = t === 'select' ? 'default' : 'crosshair';
  const hint = compEl('compToolHint');
  if (hint) hint.textContent = { crop: 'Drag the edges or corners of the box to crop the selected picture, or drag inside it to move the box. Press Enter or Apply crop to finish; Escape cancels.', lasso: 'Drag around the part of the picture to select it freehand. Then paint, erase or Cut out selection.', select: 'Click a picture or object to select it. Drag to move it, or drag a handle to resize it.',
    rect: 'Drag on the page to draw a rectangle.', ellipse: 'Drag on the page to draw an ellipse.', line: 'Drag on the page to draw a line.',
    pen: 'Click to add points and drag to make curves. Click the first point or press Enter to finish; Escape cancels.',
    text: 'Click on the page to add text, then type it under Shape.', marker: 'Drag on the page to draw a highlighter stroke. It is yellow and see-through.', sign: 'Drag on the page to write a signature. Release the mouse to finish.', note: 'Drag on the page to size a sticky note. Click its Note text to change the words.', table: 'Drag on the page to size a table. It has a 3 by 3 grid; add text on top of it.', brush: 'Drag on the selected picture to paint. Tick Paint the mask under Mask to paint the mask instead.', erase: 'Drag on the selected picture to erase it to transparent. In mask mode, black hides the picture.', marq: 'Drag to select a rectangle. Brushes, adjustments and masks then change only the selected area.', marqe: 'Drag to select an ellipse. Brushes, adjustments and masks then change only the selected area.' }[t];
  compDraw();
}

// ---- the layer list, the panels and the page settings ----
const COMP_EYE = on => '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>' + (on ? '' : '<path d="M3 3l18 18"/>') + '</svg>';
const COMP_SHAPE = { rect: 'Rectangle', ellipse: 'Ellipse', line: 'Line', path: 'Pen path', text: 'Text' };
// a freehand highlighter or signature stroke, drawn as a path item
function compFreeItem(tool, pts) {
  const hl = tool === 'marker';
  const anc = pts.map(p => ({ x: p[0], y: p[1], ix: p[0], iy: p[1], ox: p[0], oy: p[1] }));
  return compNewItem('path', { anc, closed: false, fill: null, stroke: hl ? '#ffd43b' : '#1b2a6b', sw: hl ? 14 : 1.6, op: hl ? 0.5 : 1, label: hl ? 'Highlight' : 'Signature' });
}
function compList() {
  compListInto(compEl('compList')); compListInto(compEl('compFList'));
}
function compListInto(ul) {
  if (!ul) return;
  ul.innerHTML = '';
  if (!CP.layers.length) { ul.innerHTML = '<li class="empty">No layers yet. Add a picture, a PDF page, a blank layer or a drawing layer.</li>'; return; }
  for (const l of CP.layers.slice().reverse()) {
    const li = document.createElement('li'); li.dataset.id = l.id; if (l.id === CP.sel && CP.item == null) li.classList.add('on');
    li.innerHTML = `<button type="button" data-a="eye" class="eye" aria-label="${l.vis ? 'Hide' : 'Show'} ${compEsc(l.name)}" title="${l.vis ? 'Hide' : 'Show'} layer">${COMP_EYE(l.vis)}</button><span class="nm">${compEsc(l.name)}</span>${l.kind === 'img' && l.mask ? ' <small style="color:var(--mute);font-size:11px">mask</small>' : ''}${l.blend && l.blend !== 'source-over' ? ` <small style="color:var(--mute);font-size:11px">${compEsc(l.blend)}</small>` : ''}`;
    ul.appendChild(li);
    if (l.kind === 'vec') for (const it of l.items.slice().reverse()) {
      const sub = document.createElement('li'); sub.dataset.id = l.id; sub.dataset.item = it.id; sub.className = 'sub' + (it.id === CP.item ? ' on' : '');
      const label = it.t === 'text' ? '“' + String(it.text).split('\n')[0].slice(0, 24) + '”' : (it.label || COMP_SHAPE[it.t]);
      sub.innerHTML = `<span class="nm">${compEsc(label)}</span>`;
      ul.appendChild(sub);
    }
  }
}
function compSetVal(id, v) { const el = compEl(id); if (el && document.activeElement !== el) el.value = v; }
function compSetChk(id, v) { const el = compEl(id); if (el) el.checked = !!v; }
function compPanel() {
  const l = compSel(), it = compSelItem();
  compEl('compLayer').hidden = !l;
  compEl('compSel').hidden = !(l && l.kind === 'img');
  compEl('compItem').hidden = !it;
  compEl('compNone').hidden = !!l;
  compEl('compPhoto').hidden = !(l && l.kind === 'img');
  if (l) compSetVal('compBlend', l.blend || 'source-over');
  photoPanel(l);
  if (l) {
    compSetVal('compOp', Math.round(l.op * 100)); compEl('compOpV').textContent = Math.round(l.op * 100);
    compEl('compUp').disabled = CP.layers.indexOf(l) >= CP.layers.length - 1; compEl('compDown').disabled = CP.layers.indexOf(l) <= 0;
  }
  if (l && l.kind === 'img') {
    compSetVal('compX', l.cx.toFixed(3)); compSetVal('compY', l.cy.toFixed(3)); compSetVal('compW', l.w.toFixed(3)); compSetVal('compH', l.h.toFixed(3)); compSetVal('compR', Math.round(l.rot));
  }
  if (it) {
    compEl('compItemKind').textContent = (it.label || COMP_SHAPE[it.t]) + (it.t === 'text' ? '' : '');
    compSetChk('compNoFill', !it.fill || it.t === 'line'); compSetVal('compFill', it.fill || CP.style.fill);
    compSetChk('compNoStroke', !it.stroke); compSetVal('compStroke', it.stroke || CP.style.stroke);
    compSetVal('compSw', it.sw || 0);
    compSetVal('compIOp', Math.round((it.op == null ? 1 : it.op) * 100)); compEl('compIOpV').textContent = Math.round((it.op == null ? 1 : it.op) * 100);
    const b = compItemBox(it);
    compSetVal('compIX', b.x0.toFixed(3)); compSetVal('compIY', b.y0.toFixed(3)); compSetVal('compIW', (b.x1 - b.x0).toFixed(3)); compSetVal('compIH', (b.y1 - b.y0).toFixed(3));
    compEl('compIW').disabled = it.t === 'text'; compEl('compIH').disabled = it.t === 'text';
    compEl('compNoFill').parentElement.hidden = it.t === 'line' || it.t === 'text';
    compEl('compFill').parentElement.hidden = it.t === 'line';
    compEl('compTextF').hidden = it.t !== 'text';
    if (it.t === 'text') { compSetVal('compText', it.text); compSetVal('compSize', it.size); }
    compEl('compFill').previousElementSibling && (compEl('compFill').parentElement.querySelector('span').textContent = it.t === 'text' ? 'Colour' : 'Fill');
  }
  compSetVal('compDocW', CP.doc.w.toFixed(2)); compSetVal('compDocH', CP.doc.h.toFixed(2));
  compEl('compDpi').value = String(CP.doc.dpi);
}
function compInfo() {
  const l = compSel(), it = compSelItem();
  let s = `Page ${CP.doc.w.toFixed(2)} × ${CP.doc.h.toFixed(2)} in · ${CP.layers.length} layer${CP.layers.length === 1 ? '' : 's'}`;
  if (it) { const b = compItemBox(it); s += ` · ${COMP_SHAPE[it.t]}: ${(b.x1 - b.x0).toFixed(2)} × ${(b.y1 - b.y0).toFixed(2)} in`; }
  else if (l) s += ` · ${l.name}` + (l.kind === 'img' ? `: ${l.w.toFixed(2)} × ${l.h.toFixed(2)} in` : '');
  compEl('imgInfo').textContent = s;
}
function compRefresh() { if (CP.adj && CP.adj.lid !== CP.sel) adjFinish(); compDraw(); compList(); compPanel(); compInfo(); compFullSync(); }

// ---- layer and object actions ----
// the design screen: the same canvas, moved into a full-window page with its own tools
function compSetFull(on) {
  if (!CP.cv || on === !!CP.full) return;
  if (on && !CP.on) compSetOn(true);
  CP.full = on;
  compEl('compFull').hidden = !on;
  (on ? compEl('compFullHost') : compEl('imgView')).appendChild(CP.cv);
  compSize(); compRefresh();
}
// the words field of the design screen follows the selected text object
// text properties: font, bold, italic, alignment and line spacing of the selected text object
function compTextSet(key, val) { const it = compSelItem(); if (!it || it.t !== 'text') return; compPush(); it[key] = val; compRefresh(); }
function compTextSync() {
  const it = compSelItem(), ok = !!(it && it.t === 'text');
  document.querySelectorAll('[data-tx]').forEach(el => {
    const k = el.dataset.tx; el.disabled = !ok;
    if (el.tagName === 'SELECT') { if (ok && document.activeElement !== el) el.value = it.font || 'sans'; }
    else if (el.tagName === 'INPUT') { if (document.activeElement !== el) el.value = ok ? compLead(it) : ''; }
    else el.setAttribute('aria-pressed', String(ok && (k === 'bold' ? !!it.bold : k === 'italic' ? !!it.italic : (it.align || 'left') === el.dataset.v)));
  });
}
function compFullSync() {
  compTextSync();
  const f = compEl('compFText'); if (!f) return;
  const it = compSelItem(), ok = !!(it && it.t === 'text');
  f.disabled = !ok;
  f.placeholder = ok ? 'Words of the selected text (Enter for a new line)' : 'Select a text object to edit its words';
  if (document.activeElement !== f) f.value = ok ? it.text : '';
}
function compAddLayer(name, cv, w, h) {
  compPush();
  const id = compNewId(); CP.cvs[id] = cv;
  CP.layers.push({ id, kind: 'img', name, cx: CP.doc.w / 2, cy: CP.doc.h / 2, w, h, rot: 0, op: 1, vis: true });
  CP.sel = id; CP.item = null; compRefresh();
}
async function compLoad(f) {
  if (!f) return;
  try {
    const bytes = new Uint8Array(await f.arrayBuffer()), head = String.fromCharCode(...bytes.slice(0, 4));
    let cv, inW, inH;
    if (head === '%PDF') { cv = await pdfPageCanvas(bytes, 0, 300); inW = cv.width / 300; inH = cv.height / 300; }
    else {
      const mime = bytes[0] === 0x89 && head.slice(1) === 'PNG' ? 'image/png' : bytes[0] === 0xFF && bytes[1] === 0xD8 ? 'image/jpeg' : head === 'RIFF' ? 'image/webp' : f.type || '';
      const im = await decodeImage(bytes, mime);
      cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight; cv.getContext('2d').drawImage(im, 0, 0);
      const dpi = mime === 'image/png' ? (pngDpi(bytes) || 300) : 300;
      inW = im.naturalWidth / dpi; inH = im.naturalHeight / dpi;
    }
    const k = Math.min(1, MAX_PX / Math.max(cv.width, cv.height));
    if (k < 1) { const c2 = document.createElement('canvas'); c2.width = Math.max(1, Math.round(cv.width * k)); c2.height = Math.max(1, Math.round(cv.height * k)); c2.getContext('2d').drawImage(cv, 0, 0, c2.width, c2.height); cv = c2; }
    const fit = Math.min(1, CP.doc.w * 0.9 / inW, CP.doc.h * 0.9 / inH);
    compAddLayer(f.name.replace(/\.[^.]+$/, '') || 'Layer', cv, inW * fit, inH * fit);
  } catch (e) { console.error(e); toast('Could not add that file: ' + (e.message || e)); }
}
function compBlank() {
  const px = Math.max(1, Math.min(MAX_PX, Math.round(CP.doc.w * 200))), py = Math.max(1, Math.min(MAX_PX, Math.round(px * CP.doc.h / CP.doc.w)));
  const cv = document.createElement('canvas'); cv.width = px; cv.height = py;
  compAddLayer('Blank layer ' + (CP.layers.length + 1), cv, CP.doc.w, CP.doc.h);
}
function compNewDrawing() {
  compPush(); const lay = compTarget(); CP.item = null; compRefresh();
}
// ---- starter designs: a page size plus a background and text, as one editable drawing layer ----
// the tools menus (Layers and design screen): one button that opens a list of every tool
// prefix 'compT' is the Layers menu, 'compFT' is the design screen menu
function compTPop(on, pre = 'compT') {
  const p = compEl(pre + 'Pop'), t = compEl(pre + 'rig'); if (!p || !t) return;
  p.hidden = !on; t.setAttribute('aria-expanded', String(on));
}
// a new design from the size typed in: clears the page and sets the new size (undoable)
function compNewDesign() {
  const f = { in: 1, cm: 1 / 2.54, mm: 1 / 25.4 }[compEl('compNewU').value] || 1;
  const W = (+compEl('compNewW').value) * f, H = (+compEl('compNewH').value) * f;
  if (!(W >= 0.5 && H >= 0.5 && W <= 120 && H <= 120)) { toast('Enter a width and height between 0.5 and 120 inches.'); return; }
  compPush();
  CP.layers.splice(0);
  CP.doc.w = Math.round(W * 1000) / 1000; CP.doc.h = Math.round(H * 1000) / 1000;
  CP.sel = null; CP.item = null;
  CP.zoom = 1; CP.panX = 0; CP.panY = 0;
  compRefresh();
  toast('New design ' + CP.doc.w.toFixed(2) + ' x ' + CP.doc.h.toFixed(2) + ' in. Undo brings the last design back.');
}
function compDup() {
  const it = compSelItem();
  if (it) {
    const lay = compSel(); compPush();
    const copy = compClone(it); copy.id = compNewId(); compShiftItem(copy, 0.25, 0.25);
    lay.items.splice(lay.items.indexOf(it) + 1, 0, copy); CP.item = copy.id; compRefresh(); return;
  }
  const l = compSel(); if (!l) return;
  compPush();
  const id = compNewId(); if (l.kind === 'img') { CP.cvs[id] = compCloneCv(CP.cvs[l.id]); if (CP.cvs['m' + l.id]) CP.cvs['m' + id] = compCloneCv(CP.cvs['m' + l.id]); }
  const copy = compClone(l); copy.id = id; copy.name = l.name + ' copy';
  if (l.kind === 'img') { copy.cx = l.cx + 0.25; copy.cy = l.cy + 0.25; }
  else copy.items = l.items.map(i => { const c = compClone(i); c.id = compNewId(); return c; });
  CP.layers.splice(CP.layers.indexOf(l) + 1, 0, copy); CP.sel = id; CP.item = null; compRefresh();
}
function compDel() {
  const it = compSelItem(), l = compSel();
  if (it) { compPush(); l.items.splice(l.items.indexOf(it), 1); CP.item = null; compRefresh(); return; }
  if (!l) return;
  compPush(); CP.layers.splice(CP.layers.indexOf(l), 1); CP.sel = null; CP.item = null; compRefresh();
}
function compMoveLayer(dir) {
  const l = compSel(); if (!l) return;
  const i = CP.layers.indexOf(l), j = i + dir; if (j < 0 || j >= CP.layers.length) return;
  compPush(); CP.layers.splice(i, 1); CP.layers.splice(j, 0, l); compRefresh();
}
// bring an object forward or send it back inside its layer
function compMoveItem(dir) {
  const it = compSelItem(), l = compSel(); if (!it) return;
  const i = l.items.indexOf(it), j = i + dir; if (j < 0 || j >= l.items.length) return;
  compPush(); l.items.splice(i, 1); l.items.splice(j, 0, it); compRefresh();
}
function compNudge(dx, dy) {
  const it = compSelItem(), l = compSel();
  if (!it && !l) return;
  if (!CP.gesture) { compPush(); CP.gesture = true; }
  if (it) compShiftItem(it, dx, dy); else { l.cx += dx; l.cy += dy; }
  compRefresh();
}
// a field in the panel: one undo step per change (or per slider drag)
function compBind(id, ev, fn) {
  const el = compEl(id);
  el.addEventListener(ev, () => { if (!CP.gesture || CP.gestureId !== id) { compPush(); CP.gesture = true; CP.gestureId = id; } fn(el); compRefresh(); });
  el.addEventListener('change', () => { CP.gesture = false; });
  el.addEventListener('blur', () => { CP.gesture = false; });
}
const compNum = el => { const v = parseFloat(el.value); return Number.isFinite(v) ? v : null; };

// ---- export ----
function compPageSize(dpi) {
  let tw = Math.max(1, Math.round(CP.doc.w * dpi)), th = Math.max(1, Math.round(CP.doc.h * dpi));
  const k = Math.min(1, MAX_PX / Math.max(tw, th));
  return { tw: Math.max(1, Math.round(tw * k)), th: Math.max(1, Math.round(th * k)) };
}
const compHexRgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
// a PDF with the picture layers as images and the drawn objects as real vector shapes and text
async function compPdfBytes() {
  if (CP.layers.some(l => l.vis && l.blend && l.blend !== 'source-over')) return compFlatPdf();
  const bl = Math.max(0, +(compEl('compBleed') ? compEl('compBleed').value : 0) || 0), marks = !!(compEl('compMarks') && compEl('compMarks').checked);
  const pad = bl + (marks ? 0.375 : 0);                          // room for the bleed and for the crop marks outside it
  const pdf = await PDFLib.PDFDocument.create(), W = (CP.doc.w + 2 * pad) * 72, H = (CP.doc.h + 2 * pad) * 72, page = pdf.addPage([W, H]);
  const font = await pdf.embedFont(PDFLib.StandardFonts.Helvetica);
  const P = (x, y) => [(x + pad) * 72, H - (y + pad) * 72];        // inches from the trim (y down) to points (y up)
  const col = hex => { const [r, g, b] = compHexRgb(hex); return PDFLib.rgb(r, g, b); };
  for (const l of CP.layers) {
    if (!l.vis) continue;
    if (l.kind === 'img') {
      const cv = compLayerCanvas(l); if (!cv) continue;
      const png = await pdf.embedPng(new Uint8Array(await (await canvasPng(cv)).arrayBuffer()));
      const w = l.w * 72, h = l.h * 72, a = -l.rot * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
      const [cx, cy] = P(l.cx, l.cy);
      const e = cx - (ca * w / 2 - sa * h / 2), f = cy - (sa * w / 2 + ca * h / 2);
      page.pushOperators(PDFLib.pushGraphicsState(), PDFLib.concatTransformationMatrix(ca, sa, -sa, ca, e, f));
      page.drawImage(png, { x: 0, y: 0, width: w, height: h, opacity: l.op });
      page.pushOperators(PDFLib.popGraphicsState());
      continue;
    }
    for (const it of l.items) {
      const op = l.op * (it.op == null ? 1 : it.op);
      const fill = it.fill && it.t !== 'line' ? col(it.fill) : undefined, stroke = it.stroke ? col(it.stroke) : undefined, sw = (it.sw || 0);
      if (it.t === 'text') {
        const em = it.size, lh = em * compLead(it) / 72, pf = await compPdfFont(pdf, compPdfFontName(it));
        const lines = String(it.text || '').split('\n'), bw = Math.max(0, ...lines.map(ln => pf.widthOfTextAtSize(ln, em)));
        lines.forEach((ln, i) => {
          const lw = pf.widthOfTextAtSize(ln, em), off = it.align === 'center' ? (bw - lw) / 2 : it.align === 'right' ? bw - lw : 0;
          const [x, y] = P(it.x + off / 72, it.y + TXT_ASC * it.size / 72 + i * lh);
          page.drawText(ln, { x, y, size: em, font: pf, color: col(it.fill || '#000000'), opacity: op });
        });
      } else if (it.t === 'rect') {
        // a background that touches the trim edge runs out into the bleed
        const x0 = it.x - (it.x <= 1e-6 ? bl : 0), y0 = it.y - (it.y <= 1e-6 ? bl : 0), x1 = it.x + it.w + (it.x + it.w >= CP.doc.w - 1e-6 ? bl : 0), y1 = it.y + it.h + (it.y + it.h >= CP.doc.h - 1e-6 ? bl : 0);
        const [x, y] = P(x0, y1);
        page.drawRectangle({ x, y, width: (x1 - x0) * 72, height: (y1 - y0) * 72, color: fill, borderColor: stroke, borderWidth: stroke ? sw : 0, opacity: op, borderOpacity: op });
      } else if (it.t === 'ellipse') {
        const [x, y] = P(it.x + it.w / 2, it.y + it.h / 2);
        page.drawEllipse({ x, y, xScale: it.w * 36, yScale: it.h * 36, color: fill, borderColor: stroke, borderWidth: stroke ? sw : 0, opacity: op, borderOpacity: op });
      } else if (it.t === 'line') {
        if (!stroke) continue;
        const [x1, y1] = P(it.pts[0], it.pts[1]), [x2, y2] = P(it.pts[2], it.pts[3]);
        page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: sw, color: stroke, opacity: op });
      } else if (it.t === 'path') {
        const d = compPathD(it.anc, it.closed, v => v);
        page.drawSvgPath(d, { x: 0, y: H, scale: 72, color: fill, borderColor: stroke, borderWidth: stroke ? sw / 72 : 0, opacity: op, borderOpacity: op });
      }
    }
  }
  if (marks) {   // crop marks at the four trim corners, outside the bleed
    const off = bl + 0.0625, len = 0.25, black = PDFLib.rgb(0, 0, 0);
    [[0, 0, -1, 1], [CP.doc.w, 0, 1, 1], [0, CP.doc.h, -1, -1], [CP.doc.w, CP.doc.h, 1, -1]].forEach(([cx, cy, sx, sy]) => {
      const [ax, ay] = P(cx, cy);
      page.drawLine({ start: { x: ax + sx * off * 72, y: ay }, end: { x: ax + sx * (off + len) * 72, y: ay }, thickness: 0.25, color: black });
      page.drawLine({ start: { x: ax, y: ay + sy * off * 72 }, end: { x: ax, y: ay + sy * (off + len) * 72 }, thickness: 0.25, color: black });
    });
  }
  return pdf.save();
}
// SVG path data for an anchor list (inches, y down)
function compPathD(anc, closed, f) {
  if (!anc.length) return '';
  const n = v => +f(v).toFixed(5);
  let d = `M${n(anc[0].x)} ${n(anc[0].y)}`;
  for (let i = 1; i < anc.length; i++) { const p = anc[i - 1], c = anc[i]; d += ` C${n(p.ox)} ${n(p.oy)} ${n(c.ix)} ${n(c.iy)} ${n(c.x)} ${n(c.y)}`; }
  if (closed && anc.length > 1) { const p = anc[anc.length - 1], c = anc[0]; d += ` C${n(p.ox)} ${n(p.oy)} ${n(c.ix)} ${n(c.iy)} ${n(c.x)} ${n(c.y)} Z`; }
  return d;
}
const compXml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function compSvgItem(it) {
  const f = v => +v.toFixed(5), op = it.op == null || it.op >= 1 ? '' : ` opacity="${f(it.op)}"`;
  const fill = it.fill && it.t !== 'line' ? compXml(it.fill) : 'none', stroke = it.stroke ? compXml(it.stroke) : 'none', sw = f((it.sw || 0) / 72);
  const st = `fill="${fill}" stroke="${stroke}" stroke-width="${sw}"`;
  if (it.t === 'rect') return `<rect x="${f(it.x)}" y="${f(it.y)}" width="${f(it.w)}" height="${f(it.h)}" ${st}${op}/>`;
  if (it.t === 'ellipse') return `<ellipse cx="${f(it.x + it.w / 2)}" cy="${f(it.y + it.h / 2)}" rx="${f(it.w / 2)}" ry="${f(it.h / 2)}" ${st}${op}/>`;
  if (it.t === 'line') return `<line x1="${f(it.pts[0])}" y1="${f(it.pts[1])}" x2="${f(it.pts[2])}" y2="${f(it.pts[3])}" fill="none" stroke="${stroke}" stroke-width="${sw}"${op}/>`;
  if (it.t === 'path') return `<path d="${compPathD(it.anc, it.closed, v => v)}" ${st}${op}/>`;
  if (it.t === 'text') {
    const lh = it.size / 72 * compLead(it), base = it.y + TXT_ASC * it.size / 72, W = compTextSize(it).w;
    const anc = it.align === 'center' ? ' text-anchor="middle"' : it.align === 'right' ? ' text-anchor="end"' : '';
    const ax = it.align === 'center' ? it.x + W / 2 : it.align === 'right' ? it.x + W : it.x;
    const lines = String(it.text || '').split('\n').map((ln, i) => `<tspan x="${f(ax)}" y="${f(base + i * lh)}">${compXml(ln)}</tspan>`).join('');
    return `<text font-family="${compXml((COMP_FONTS[it.font] || COMP_FONTS.sans)[1])}" font-size="${f(it.size / 72)}" font-weight="${it.bold || it.font === 'display' ? 'bold' : 'normal'}" font-style="${it.italic ? 'italic' : 'normal'}"${anc} fill="${compXml(it.fill || '#000000')}"${op}>${lines}</text>`;
  }
  return '';
}
function compSvgText() {
  const W = CP.doc.w, H = CP.doc.h, f = v => +v.toFixed(5), parts = [];
  for (const l of CP.layers) {
    if (!l.vis) continue;
    if (l.kind === 'img') {
      const cv = compLayerCanvas(l); if (!cv) continue;
      parts.push(`<image href="${cv.toDataURL('image/png')}" x="${f(-l.w / 2)}" y="${f(-l.h / 2)}" width="${f(l.w)}" height="${f(l.h)}" preserveAspectRatio="none" transform="translate(${f(l.cx)} ${f(l.cy)}) rotate(${f(l.rot)})" opacity="${f(l.op)}"${compBlendCss(l)}/>`);
    } else parts.push(`<g opacity="${f(l.op)}"${compBlendCss(l)}>${l.items.map(compSvgItem).join('')}</g>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${f(W)}in" height="${f(H)}in" viewBox="0 0 ${f(W)} ${f(H)}">\n${parts.join('\n')}\n</svg>\n`;
}
async function compExport() {
  if (CP.adj) adjFinish();
  if (!CP.layers.length) { toast('Add a layer first'); return; }
  const btn = compEl('compExp'), label = btn.textContent; btn.disabled = true; btn.textContent = 'Making…';
  try {
    const fmt = compEl('compFmt').value, dpi = CP.doc.dpi, base = 'composition_' + dpi + 'dpi';
    if (fmt === 'pdf') {
      await saveFile(base + '.pdf', await compPdfBytes(), 'application/pdf');
    } else if (fmt === 'svg') {
      await saveFile(base + '.svg', new TextEncoder().encode(compSvgText()), 'image/svg+xml');
    } else {
      const { tw, th } = compPageSize(dpi), c = document.createElement('canvas'); c.width = tw; c.height = th; const x = c.getContext('2d');
      if (fmt === 'jpg') { x.fillStyle = '#fff'; x.fillRect(0, 0, tw, th); }
      compPaintLayers(x, tw / CP.doc.w, 0, 0);
      if (fmt === 'png') await saveFile(base + '.png', new Uint8Array(await (await canvasPng(c)).arrayBuffer()), 'image/png');
      else {
        const blob = await new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('the picture is too large to save')), 'image/jpeg', 0.92));
        await saveFile(base + '.jpg', new Uint8Array(await blob.arrayBuffer()), 'image/jpeg');
      }
    }
  } catch (e) { console.error(e); toast('Could not make the file: ' + (e.message || e)); }
  finally { btn.disabled = false; btn.textContent = label; }
}

// ---- switching between the adjust picture and the layers page ----
function compSize() {
  if (!CP.cv) return;
  CP.dpr = window.devicePixelRatio || 1;
  CP.cv.width = Math.max(1, Math.round(CP.cv.clientWidth * CP.dpr)); CP.cv.height = Math.max(1, Math.round(CP.cv.clientHeight * CP.dpr));
  compDraw();
}
function compSetOn(on) {
  if (on === CP.on) return;
  if (!on && CP.full) compSetFull(false);
  if (!on && CP.adj) adjFinish();
  CP.on = on;
  compEl('imgCan').hidden = on || !IG.prev;
  compEl('imgEmpty').hidden = on || !!IG.prev;
  CP.cv.hidden = !on;
  if (on) { compSize(); compRefresh(); } else igUpdate();
}

function compInit() {
  CP.cv = document.createElement('canvas'); CP.cv.id = 'compCan'; CP.cv.hidden = true;
  compEl('imgView').appendChild(CP.cv); CP.ctx = CP.cv.getContext('2d');
  CP.cv.addEventListener('pointerdown', compDown);
  CP.cv.addEventListener('pointermove', compMove);
  CP.cv.addEventListener('pointerup', compUp);
  CP.cv.addEventListener('pointercancel', compUp);
  CP.cv.addEventListener('wheel', compWheel, { passive: false });
  CP.cv.addEventListener('pointerleave', () => { if (CP.hover) { CP.hover = null; compDraw(); } });
  CP.cv.addEventListener('contextmenu', e => { if (CP.on) e.preventDefault(); });
  if (window.ResizeObserver) new ResizeObserver(() => { if (CP.on) compSize(); }).observe(compEl('imgView'));
  // the rail: Layers shows the layers page; any other tool goes back to the adjust picture
  for (const b of document.querySelectorAll('#imgRoot .ig-rb[data-p]')) b.addEventListener('click', () => compSetOn(b.dataset.p === 'layers'));
  compEl('compAdd').addEventListener('click', () => compEl('compIn').click());
  compEl('compIn').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; compLoad(f); });
  compEl('compBlank').addEventListener('click', compBlank);
  compEl('compVec').addEventListener('click', compNewDrawing);
  document.querySelectorAll('#imgRoot .comp-tpop [data-tool]').forEach(b => b.addEventListener('click', () => { compSetTool(b.dataset.tool); compTPop(false, 'compT'); compTPop(false, 'compFT'); }));
  ['compT', 'compFT'].forEach(pre => {
    compEl(pre + 'rig').addEventListener('click', e => { e.stopPropagation(); const open = compEl(pre + 'Pop').hidden; compTPop(false, 'compT'); compTPop(false, 'compFT'); compTPop(open, pre); });
    compEl(pre + 'Close').addEventListener('click', () => compTPop(false, pre));
  });
  document.addEventListener('click', e => ['compT', 'compFT'].forEach(pre => { const p = compEl(pre + 'Pop'); if (p && !p.hidden && !p.parentElement.contains(e.target)) compTPop(false, pre); }));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && (!compEl('compTPop').hidden || !compEl('compFTPop').hidden)) { compTPop(false, 'compT'); compTPop(false, 'compFT'); e.stopPropagation(); } });
  compEl('compNewGo').addEventListener('click', compNewDesign);
  compEl('compUp').addEventListener('click', () => compMoveLayer(1));
  compEl('compDown').addEventListener('click', () => compMoveLayer(-1));
  compEl('compDup').addEventListener('click', compDup);
  compEl('compDel').addEventListener('click', compDel);
  compBind('compOp', 'input', el => { const l = compSel(); if (l) l.op = Math.max(0, Math.min(100, +el.value)) / 100; });
  compBind('compX', 'change', el => { const l = compSel(); const v = compNum(el); if (l && v !== null) l.cx = v; });
  compBind('compY', 'change', el => { const l = compSel(); const v = compNum(el); if (l && v !== null) l.cy = v; });
  compBind('compW', 'change', el => { const l = compSel(); const v = compNum(el); if (l && v !== null) l.w = Math.max(0.02, v); });
  compBind('compH', 'change', el => { const l = compSel(); const v = compNum(el); if (l && v !== null) l.h = Math.max(0.02, v); });
  compBind('compR', 'change', el => { const l = compSel(); const v = compNum(el); if (l && v !== null) l.rot = v; });
  compBind('compDocW', 'change', el => { const v = compNum(el); if (v !== null) CP.doc.w = Math.max(0.5, v); });
  compBind('compDocH', 'change', el => { const v = compNum(el); if (v !== null) CP.doc.h = Math.max(0.5, v); });
  // the selected object: colour, stroke, opacity, position and size, text
  const setItem = fn => { const it = compSelItem(); if (it) fn(it); };
  compBind('compFill', 'input', el => { setItem(it => { it.fill = el.value; }); CP.style.fill = el.value; });
  compBind('compNoFill', 'change', el => { setItem(it => { it.fill = el.checked ? null : (CP.style.fill || '#ffd166'); }); });
  compBind('compStroke', 'input', el => { setItem(it => { it.stroke = el.value; }); CP.style.stroke = el.value; });
  compBind('compNoStroke', 'change', el => { setItem(it => { it.stroke = el.checked ? null : (CP.style.stroke || '#1b1a1a'); }); });
  compBind('compSw', 'change', el => { const v = compNum(el); setItem(it => { if (v !== null) it.sw = Math.max(0, v); }); if (v !== null) CP.style.sw = Math.max(0, v); });
  compBind('compIOp', 'input', el => { setItem(it => { it.op = Math.max(0, Math.min(100, +el.value)) / 100; }); });
  const boxSet = (fn) => el => { const it = compSelItem(); const v = compNum(el); if (!it || v === null) return; const ob = compItemBox(it), nb = Object.assign({}, ob); fn(nb, v); compScaleItem(it, ob, nb); };
  compBind('compIX', 'change', boxSet((nb, v) => { const w = nb.x1 - nb.x0; nb.x0 = v; nb.x1 = v + w; }));
  compBind('compIY', 'change', boxSet((nb, v) => { const h = nb.y1 - nb.y0; nb.y0 = v; nb.y1 = v + h; }));
  compBind('compIW', 'change', boxSet((nb, v) => { nb.x1 = nb.x0 + Math.max(0.02, v); }));
  compBind('compIH', 'change', boxSet((nb, v) => { nb.y1 = nb.y0 + Math.max(0.02, v); }));
  compBind('compText', 'input', el => { setItem(it => { it.text = el.value; }); });
  compBind('compSize', 'change', el => { const v = compNum(el); setItem(it => { if (it.t === 'text' && v !== null) it.size = Math.max(1, v); }); });
  compEl('compZUp').addEventListener('click', () => compMoveItem(1));
  compEl('compZDown').addEventListener('click', () => compMoveItem(-1));
  compEl('compIDup').addEventListener('click', compDup);
  compEl('compIDel').addEventListener('click', compDel);
  compEl('compDpi').addEventListener('change', e => { compPush(); CP.doc.dpi = +e.target.value || 300; compRefresh(); });
  compEl('compFit').addEventListener('click', () => { CP.zoom = 1; CP.panX = 0; CP.panY = 0; compDraw(); });
  compEl('compFullB').addEventListener('click', () => compSetFull(true));
  compEl('compFClose').addEventListener('click', () => compSetFull(false));
  compEl('compFUndo').addEventListener('click', compUndo);
  compEl('compFRedo').addEventListener('click', compRedo);
  compEl('compFFit').addEventListener('click', () => { CP.zoom = 1; CP.panX = 0; CP.panY = 0; compDraw(); });
  compEl('compFExp').addEventListener('click', () => compEl('compExp').click());
  compEl('compFText').addEventListener('focus', () => compPush());
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('button[data-tx]'); if (!b || b.disabled) return;
    const it = compSelItem(); if (!it || it.t !== 'text') return;
    if (b.dataset.tx === 'bold') compTextSet('bold', !it.bold); else if (b.dataset.tx === 'italic') compTextSet('italic', !it.italic); else if (b.dataset.tx === 'align') compTextSet('align', b.dataset.v);
  });
  document.addEventListener('change', e => {
    const el = e.target; if (!el.dataset || !el.dataset.tx) return;
    if (el.dataset.tx === 'font') compTextSet('font', el.value);
    if (el.dataset.tx === 'lead') { const v = parseFloat(String(el.value).replace(',', '.')); if (Number.isFinite(v) && v >= 0.8 && v <= 3) compTextSet('lead', v); else compTextSync(); }
  });
  compEl('compFText').addEventListener('input', e => { const it = compSelItem(); if (it && it.t === 'text') { it.text = e.target.value; compDraw(); compInfo(); compList(); } });
  if (window.ResizeObserver) new ResizeObserver(() => { if (CP.on) compSize(); }).observe(compEl('compFullHost'));
  compEl('compZi').addEventListener('click', () => { CP.zoom = Math.min(8, CP.zoom * 1.25); compDraw(); });
  compEl('compZo').addEventListener('click', () => { CP.zoom = Math.max(0.2, CP.zoom / 1.25); compDraw(); });
  compEl('compExp').addEventListener('click', compExport);
  // the list: eye toggles a layer, a row selects a layer, an indented row selects an object
  const compListClick = e => {
    const li = e.target.closest('li[data-id]'); if (!li) return;
    const id = +li.dataset.id, l = CP.layers.find(q => q.id === id); if (!l) return;
    if (e.target.closest('button[data-a=eye]')) { compPush(); l.vis = !l.vis; compRefresh(); return; }
    if (li.dataset.item) { CP.sel = id; CP.item = +li.dataset.item; }
    else { CP.sel = id; CP.item = null; }
    compRefresh();
  };
  compEl('compList').addEventListener('click', compListClick);
  compEl('compFList').addEventListener('click', compListClick);
  // keyboard: Delete removes, arrows nudge, Ctrl+Z and Ctrl+Y or Ctrl+Shift+Z undo and redo, Space pans,
  // V R E L P T pick a tool, Enter finishes a pen path, Escape cancels it or clears the selection
  document.addEventListener('keydown', e => {
    if (!CP.on || MODE !== 'image') return;
    if (e.target.closest && e.target.closest('input, textarea, select')) return;
    const mod = e.ctrlKey || e.metaKey, k = e.key;
    if (mod && (k === 'z' || k === 'Z') && !e.shiftKey) { e.preventDefault(); compUndo(); return; }
    if (mod && (k === 'y' || k === 'Y' || ((k === 'z' || k === 'Z') && e.shiftKey))) { e.preventDefault(); compRedo(); return; }
    if (mod && (k === 'd' || k === 'D')) { e.preventDefault(); compDup(); return; }
    if (mod && (k === 'a' || k === 'A')) { e.preventDefault(); if (e.shiftKey) photoDeselect(); else photoSelectAll(); return; }
    if (k === ' ') { CP.space = true; e.preventDefault(); return; }
    if (k === 'Enter' && CP.pen) { e.preventDefault(); compPenFinish(false); return; }
    if (k === 'Enter' && CP.tool === 'crop') { e.preventDefault(); cropApply(); return; }
    if (k === 'Escape') {
      if (CP.adj) { adjCancel(); return; }
      if (CP.area) { CP.area = null; compDraw(); return; }
      if (CP.pen) { CP.pen = null; compDraw(); return; }
      if (CP.tool !== 'select') { compSetTool('select'); return; }
      if (CP.item != null) CP.item = null; else CP.sel = null;
      compRefresh(); return;
    }
    if (!mod && /^[vrelptbxmocf]$/i.test(k)) { compSetTool({ v: 'select', r: 'rect', e: 'ellipse', l: 'line', p: 'pen', t: 'text', b: 'brush', x: 'erase', m: 'marq', o: 'marqe', c: 'crop', f: 'lasso' }[k.toLowerCase()]); return; }
    if (k === 'Delete' || k === 'Backspace') { if (compSelItem() || compSel()) { e.preventDefault(); compDel(); } return; }
    const step = e.shiftKey ? 0.1 : 0.01;
    if (k === 'ArrowLeft') { e.preventDefault(); compNudge(-step, 0); }
    else if (k === 'ArrowRight') { e.preventDefault(); compNudge(step, 0); }
    else if (k === 'ArrowUp') { e.preventDefault(); compNudge(0, -step); }
    else if (k === 'ArrowDown') { e.preventDefault(); compNudge(0, step); }
  });
  document.addEventListener('keyup', e => { if (e.key === ' ') CP.space = false; if (CP.gesture && /Arrow/.test(e.key)) CP.gesture = false; });
  compSetTool('select');
  compList(); compPanel();   // the info line belongs to the adjust picture until the layers page opens
}
if (MODE === 'image') compInit();
