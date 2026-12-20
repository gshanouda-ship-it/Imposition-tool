/* ---- Image Studio Layers, phase 3: photo editing. A brush and an eraser paint on the selected picture (or on its
   mask). A marquee selection keeps the work inside it. A layer mask hides parts of a picture. Adjustments (levels,
   curves, brightness and contrast, hue, saturation and lightness, blur, greyscale, invert) preview live and apply
   as one undo step. Every layer has a blend mode. ---- */
const ADJ_XS = [0, 64, 128, 192, 255];   // curve points sit at these input levels

function compCanvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; }
function compCloneCv(cv) { if (!cv) return null; const c = compCanvas(cv.width, cv.height); c.getContext('2d').drawImage(cv, 0, 0); return c; }
const compBlendCss = l => (l.blend && l.blend !== 'source-over' ? ` style="mix-blend-mode:${l.blend}"` : '');

// the undo stack holds pixel copies too, so keep its pixel memory to about 700 MB by dropping the oldest steps
function compTrim() {
  const bytes = e => (e.px ? Object.values(e.px).reduce((a, c) => a + (c ? c.width * c.height * 4 : 0), 0) : 0);
  if (CP.undo.length > 80) CP.undo.shift();
  let total = CP.undo.reduce((a, e) => a + bytes(e), 0);
  while (total > 700e6 && CP.undo.length) { total -= bytes(CP.undo[0]); CP.undo.shift(); }
}

// a picture's own pixels as drawn: a mask cuts it, the result is cached until the pixels or the mask change
function compLayerCanvas(l) {
  const cv = CP.cvs[l.id]; if (!cv) return null;
  if (!l.mask || !CP.cvs['m' + l.id]) return cv;
  if (CP.rc[l.id]) return CP.rc[l.id];
  // the mask's brightness becomes the picture's transparency: white keeps it, black hides it
  const c = compCloneCv(cv), x = c.getContext('2d'), img = x.getImageData(0, 0, c.width, c.height), d = img.data;
  const md = CP.cvs['m' + l.id].getContext('2d').getImageData(0, 0, c.width, c.height).data;
  for (let i = 0; i < d.length; i += 4) d[i + 3] = d[i + 3] * md[i] / 255;
  x.putImageData(img, 0, 0);
  CP.rc[l.id] = c; return c;
}

// inches on the page to the picture's own pixels: the picture is turned back by its rotation, then scaled
function compLocalPx(l, cv, ix, iy) {
  const d = compRot(ix - l.cx, iy - l.cy, -l.rot * Math.PI / 180);
  return [(d[0] + l.w / 2) * cv.width / l.w, (d[1] + l.h / 2) * cv.height / l.h];
}
function compLayerPts(l) {
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => { const r = compRot(sx * l.w / 2, sy * l.h / 2, l.rot * Math.PI / 180); return [l.cx + r[0], l.cy + r[1]]; });
}
// the outline of a marquee, in inches; a tiny drag makes no selection
function compAreaPts(shape, a, b) {
  const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
  if (x1 - x0 < 0.02 || y1 - y0 < 0.02) return null;
  if (shape === 'marqe') {
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) / 2, ry = (y1 - y0) / 2, out = [];
    for (let i = 0; i < 128; i++) { const t = i / 128 * Math.PI * 2; out.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]); }
    return out;
  }
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}
function compAreaPath(ctx, l, cv) {
  ctx.beginPath();
  CP.area.forEach((p, i) => { const q = compLocalPx(l, cv, p[0], p[1]); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
  ctx.closePath();
}
// the selection as a picture-sized mask: white inside, black outside; null when nothing is selected
function compAreaMask(l, cv) {
  if (!CP.area) return null;
  const m = compCanvas(cv.width, cv.height), x = m.getContext('2d');
  x.fillStyle = '#fff'; compAreaPath(x, l, cv); x.fill();
  return m;
}
// the marching ants round the selection and the marquee being dragged
function compDrawArea(ctx) {
  const shapes = [];
  if (CP.area) shapes.push(CP.area);
  if (CP.marq) { const p = compAreaPts(CP.marq.shape, CP.marq.a, CP.marq.b); if (p) shapes.push(p); }
  if (CP.lassoPts && CP.lassoPts.length > 1) shapes.push(CP.lassoPts);
  for (const pts of shapes) {
    ctx.save(); ctx.beginPath();
    pts.forEach((p, i) => { const x = CP.ox + p[0] * CP.S, y = CP.oy + p[1] * CP.S; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    ctx.closePath(); ctx.lineWidth = 1; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.setLineDash([4, 3]); ctx.strokeStyle = '#1b1a1a'; ctx.stroke(); ctx.restore();
  }
}

// the brush outline under the pointer, drawn at the size the brush will paint
function compDrawBrushRing(ctx) {
  if (!CP.hover || !(CP.tool === 'brush' || CP.tool === 'erase') || CP.drag) return;
  const r = Math.max(1, CP.brush.size / 72 * CP.S / 2);
  ctx.save(); ctx.beginPath(); ctx.arc(CP.hover[0], CP.hover[1], r, 0, Math.PI * 2);
  ctx.lineWidth = 1; ctx.strokeStyle = '#fff'; ctx.stroke();
  ctx.setLineDash([3, 3]); ctx.strokeStyle = '#1b1a1a'; ctx.stroke(); ctx.restore();
}

// ---- brush and eraser: one line segment at a time, clipped to the selection ----
function compPaintSeg(l, key, p0, p1) {
  const cv = CP.cvs[key]; if (!cv) return;
  const x = cv.getContext('2d'), a = compLocalPx(l, cv, p0[0], p0[1]);
  let b = compLocalPx(l, cv, p1[0], p1[1]);
  if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-6) b = [a[0] + 0.01, a[1]];   // a click still leaves a dab
  const erase = CP.tool === 'erase', sc = (cv.width / l.w + cv.height / l.h) / 2;   // pixels per inch
  x.save();
  if (CP.area) { compAreaPath(x, l, cv); x.clip(); }
  x.lineCap = 'round'; x.lineJoin = 'round'; x.lineWidth = Math.max(0.5, CP.brush.size / 72 * sc);
  if (CP.maskEdit) { x.globalCompositeOperation = 'source-over'; x.strokeStyle = erase ? '#000' : '#fff'; }
  else { x.globalCompositeOperation = erase ? 'destination-out' : 'source-over'; x.strokeStyle = CP.brush.color; }
  x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke();
  x.restore(); CP.rc = {};
}

// ---- selections ----
function photoSelectAll() {
  const l = compSel();
  CP.area = l && l.kind === 'img' ? compLayerPts(l) : [[0, 0], [CP.doc.w, 0], [CP.doc.w, CP.doc.h], [0, CP.doc.h]];
  compDraw();
}
function photoDeselect() { CP.area = null; compDraw(); }

// ---- layer masks: a grey-scale picture the size of the layer; white shows, black hides ----
function photoMaskAdd() {
  const l = compSel(); if (!l || l.kind !== 'img' || !CP.cvs[l.id]) return;
  if (CP.adj) adjFinish();
  const cv = CP.cvs[l.id];
  compPush(['m' + l.id]);
  const m = compCanvas(cv.width, cv.height), x = m.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, m.width, m.height);
  CP.cvs['m' + l.id] = m; l.mask = true; CP.maskEdit = true; CP.rc = {};
  compRefresh();
}
function photoMaskDel() {
  const l = compSel(); if (!l || !l.mask) return;
  if (CP.adj) adjFinish();
  compPush(['m' + l.id]);
  delete CP.cvs['m' + l.id]; l.mask = false; CP.maskEdit = false; CP.rc = {};
  compRefresh();
}
// the panel shows the photo controls for a picture and keeps the mask buttons in step with it
function photoPanel(l) {
  const img = !!(l && l.kind === 'img'), hasMask = img && !!l.mask && !!CP.cvs['m' + l.id];
  compEl('compMaskAdd').hidden = !img || hasMask;
  compEl('compMaskDel').hidden = !hasMask;
  compEl('compMaskEditF').hidden = !hasMask;
  if (!hasMask) CP.maskEdit = false;
  compSetChk('compMaskEdit', CP.maskEdit);
  compSetVal('compBrSize', CP.brush.size); compSetVal('compBrColor', CP.brush.color);
}

// ---- adjustments: the picture is kept as it was, the result is worked out from that copy each time ----
function adjDefaults(kind) {
  return { levels: { b: 0, w: 255, g: 1 }, curves: { ys: [0, 64, 128, 192, 255] }, bc: { b: 0, c: 0 },
    hs: { h: 0, s: 0, l: 0 }, blur: { r: 2 }, grey: {}, invert: {} }[kind];
}
function adjCurveAt(ys, v) {
  let i = 0; while (i < 3 && v > ADJ_XS[i + 1]) i++;
  const t = (v - ADJ_XS[i]) / (ADJ_XS[i + 1] - ADJ_XS[i]);
  return ys[i] + (ys[i + 1] - ys[i]) * Math.min(1, Math.max(0, t));
}
function adjLut(A) {
  const lut = new Uint8ClampedArray(256), k = A.kind, P = A.P;
  for (let v = 0; v < 256; v++) {
    let y = v;
    if (k === 'levels') { const lo = P.b, hi = Math.max(P.b + 1, P.w), t = Math.min(1, Math.max(0, (v - lo) / (hi - lo))); y = 255 * Math.pow(t, 1 / P.g); }
    else if (k === 'curves') y = adjCurveAt(P.ys, v);
    else if (k === 'bc') { const c = P.c, f = 259 * (c + 255) / (255 * (259 - c)); y = f * (v - 128) + 128 + P.b * 2.55; }
    else if (k === 'invert') y = 255 - v;
    lut[v] = Math.min(255, Math.max(0, Math.round(y)));
  }
  return lut;
}
function adjRgbHsl(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h;
  if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (mx === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}
function adjHslRgb(h, s, l) {
  if (s === 0) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q, hk = h / 360;
  const f = t => { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; };
  return [f(hk + 1 / 3), f(hk), f(hk - 1 / 3)];
}
function adjPixels(A, img) {
  const d = img.data, k = A.kind, P = A.P;
  if (k === 'levels' || k === 'curves' || k === 'bc' || k === 'invert') {
    const L = adjLut(A);
    for (let i = 0; i < d.length; i += 4) { d[i] = L[d[i]]; d[i + 1] = L[d[i + 1]]; d[i + 2] = L[d[i + 2]]; }
  } else if (k === 'grey') {
    for (let i = 0; i < d.length; i += 4) { const g = Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]); d[i] = d[i + 1] = d[i + 2] = g; }
  } else if (k === 'hs') {
    const S = P.s / 100, L = P.l / 100;
    for (let i = 0; i < d.length; i += 4) {
      const hsl = adjRgbHsl(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255);
      const h = (hsl[0] + P.h + 360) % 360;
      let s = hsl[1], l = hsl[2];
      s = S >= 0 ? s + (1 - s) * S : s * (1 + S);
      l = L >= 0 ? l + (1 - l) * L : l * (1 + L);
      const o = adjHslRgb(h, Math.min(1, Math.max(0, s)), Math.min(1, Math.max(0, l)));
      d[i] = o[0] * 255; d[i + 1] = o[1] * 255; d[i + 2] = o[2] * 255;
    }
  }
}
// recompute the picture from its saved copy with the current settings, inside the selection only
function adjRun() {
  const A = CP.adj; if (!A) return;
  const l = CP.layers.find(q => q.id === A.lid), cv = CP.cvs[A.lid]; if (!l || !cv) return;
  const w = cv.width, h = cv.height, src = A.base.getContext('2d').getImageData(0, 0, w, h);
  let R;
  if (A.kind === 'blur') {
    const t = compCanvas(w, h), tx = t.getContext('2d');
    tx.filter = `blur(${A.P.r}px)`; tx.drawImage(A.base, 0, 0); tx.filter = 'none';
    R = tx.getImageData(0, 0, w, h);
  } else { R = new ImageData(new Uint8ClampedArray(src.data), w, h); adjPixels(A, R); }
  const m = compAreaMask(l, cv);
  if (m) {
    const md = m.getContext('2d').getImageData(0, 0, w, h).data, d = R.data, s = src.data;
    for (let i = 0; i < d.length; i += 4) {
      const a = md[i] / 255;
      if (a < 1) { d[i] = s[i] + (d[i] - s[i]) * a; d[i + 1] = s[i + 1] + (d[i + 1] - s[i + 1]) * a; d[i + 2] = s[i + 2] + (d[i + 2] - s[i + 2]) * a; }
    }
  }
  cv.getContext('2d').putImageData(R, 0, 0);
  CP.rc = {}; compDraw();
}
// slider drags are coalesced into one redraw per frame
function adjSchedule() { if (CP.adjRaf) return; CP.adjRaf = requestAnimationFrame(() => { CP.adjRaf = null; adjRun(); }); }
function adjEnd() {
  CP.adj = null; CP.rc = {};
  compEl('compAdjKind').value = ''; compEl('compAdjBody').innerHTML = ''; compEl('compAdjBtns').hidden = true;
}
// keep the change as one undo step: the snapshot and the saved copy are from before the adjustment
function adjApply() {
  const A = CP.adj; if (!A) return;
  CP.undo.push({ s: A.snap, px: { [A.lid]: A.base } }); compTrim(); CP.redo = [];
  adjEnd(); compRefresh();
}
function adjCancel() {
  const A = CP.adj; if (!A) return;
  const cv = CP.cvs[A.lid];
  if (cv) { const x = cv.getContext('2d'); x.clearRect(0, 0, cv.width, cv.height); x.drawImage(A.base, 0, 0); }
  adjEnd(); compRefresh();
}
// leave the adjustment for another layer, tool or page: keep it if its layer still exists, else drop it
function adjFinish() {
  if (!CP.adj) return;
  if (CP.layers.some(q => q.id === CP.adj.lid)) adjApply(); else adjCancel();
}
function adjChoose(kind) {
  if (!kind) return;
  if (!CP.adj) {
    const l = compSel();
    if (!l || l.kind !== 'img' || !CP.cvs[l.id]) { toast('Select a picture layer first'); compEl('compAdjKind').value = ''; return; }
    CP.adj = { lid: l.id, kind, P: adjDefaults(kind), base: compCloneCv(CP.cvs[l.id]), snap: compSnapshot() };
  } else { CP.adj.kind = kind; CP.adj.P = adjDefaults(kind); }
  compEl('compAdjBtns').hidden = false;
  adjBody(); adjRun();
}
function adjBody() {
  const A = CP.adj, body = compEl('compAdjBody'); if (!A) { body.innerHTML = ''; return; }
  const P = A.P, sl = (k, label, min, max, step, v, div) => `<label class="f" style="margin-top:10px"><span>${label} <b>${div > 1 ? (v / div).toFixed(2) : v}</b></span><input type="number" data-k="${k}"${div > 1 ? ` data-div="${div}"` : ''} min="${min}" max="${max}" step="${step}" value="${div > 1 ? Math.round(v * div) : v}"></label>`;
  body.innerHTML = {
    levels: sl('b', 'Black point', 0, 250, 1, P.b) + sl('w', 'White point', 5, 255, 1, P.w) + sl('g', 'Midtones (gamma)', 10, 300, 1, P.g, 100),
    curves: '<p class="ig-note">Drag a point up or down to change the tones at that level.</p><canvas id="adjCurve" width="200" height="200"></canvas>',
    bc: sl('b', 'Brightness', -100, 100, 1, P.b) + sl('c', 'Contrast', -100, 100, 1, P.c),
    hs: sl('h', 'Hue shift', -180, 180, 1, P.h) + sl('s', 'Saturation', -100, 100, 1, P.s) + sl('l', 'Lightness', -100, 100, 1, P.l),
    blur: sl('r', 'Blur radius (px)', 0, 20, 1, P.r),
    grey: '<p class="ig-note">Turns the picture, or the selected part of it, into greyscale.</p>',
    invert: '<p class="ig-note">Inverts every colour in the picture, or the selected part of it.</p>'
  }[A.kind];
  if (A.kind === 'curves') adjCurveSetup();
}
function adjCurveDraw(cv, ys) {
  const x = cv.getContext('2d'); x.clearRect(0, 0, 200, 200);
  x.strokeStyle = 'rgba(0,0,0,.12)'; x.lineWidth = 1;
  for (let i = 1; i < 4; i++) { x.beginPath(); x.moveTo(i * 50, 0); x.lineTo(i * 50, 200); x.moveTo(0, i * 50); x.lineTo(200, i * 50); x.stroke(); }
  x.strokeStyle = '#1b1a1a'; x.lineWidth = 1.5; x.beginPath();
  for (let v = 0; v <= 255; v += 5) { const px = v / 255 * 200, py = 200 - adjCurveAt(ys, v) / 255 * 200; if (v) x.lineTo(px, py); else x.moveTo(px, py); }
  x.stroke();
  x.fillStyle = '#fff';
  ys.forEach((y, i) => { x.beginPath(); x.arc(ADJ_XS[i] / 255 * 200, 200 - y / 255 * 200, 5, 0, Math.PI * 2); x.fill(); x.stroke(); });
}
function adjCurveSetup() {
  const cv = compEl('adjCurve'); if (!cv || !CP.adj) return;
  const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * 200 / r.width, (e.clientY - r.top) * 200 / r.height]; };
  let drag = -1;
  cv.addEventListener('pointerdown', e => {
    if (!CP.adj) return;
    const [x, y] = pos(e); let best = -1, bd = 1e9;
    CP.adj.P.ys.forEach((v, i) => { const d = Math.hypot(ADJ_XS[i] / 255 * 200 - x, 200 - v / 255 * 200 - y); if (d < bd) { bd = d; best = i; } });
    if (bd <= 18) { drag = best; cv.setPointerCapture(e.pointerId); }
  });
  cv.addEventListener('pointermove', e => {
    if (drag < 0 || !CP.adj) return;
    const [, y] = pos(e); CP.adj.P.ys[drag] = Math.max(0, Math.min(255, 255 - y / 200 * 255));
    adjCurveDraw(cv, CP.adj.P.ys); adjSchedule();
  });
  const end = () => { drag = -1; };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  adjCurveDraw(cv, CP.adj.P.ys);
}

// ---- export helpers ----
// a PDF with blend modes cannot be drawn as separate pictures, so the whole page is saved as one picture
async function compFlatPdf() {
  toast('Layers with blend modes are saved as one picture in the PDF');
  const { tw, th } = compPageSize(CP.doc.dpi), c = compCanvas(tw, th), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, tw, th); compPaintLayers(x, tw / CP.doc.w, 0, 0);
  const pdf = await PDFLib.PDFDocument.create(), W = CP.doc.w * 72, H = CP.doc.h * 72, page = pdf.addPage([W, H]);
  const png = await pdf.embedPng(new Uint8Array(await (await canvasPng(c)).arrayBuffer()));
  page.drawImage(png, { x: 0, y: 0, width: W, height: H });
  return pdf.save();
}

// ---- wiring ----
function photoInit() {
  compEl('compBrSize').addEventListener('change', e => { const v = +e.target.value; if (v > 0) CP.brush.size = Math.max(0.5, v); });
  compEl('compBrColor').addEventListener('input', e => { CP.brush.color = e.target.value; });
  compEl('compSelAll').addEventListener('click', photoSelectAll);
  compEl('compSelNone').addEventListener('click', photoDeselect);
  compEl('compMaskAdd').addEventListener('click', photoMaskAdd);
  compEl('compMaskDel').addEventListener('click', photoMaskDel);
  compEl('compMaskEdit').addEventListener('change', e => { CP.maskEdit = e.target.checked; compDraw(); });
  compEl('compFlipH').addEventListener('click', () => photoFlip('h'));
  compEl('compFlipV').addEventListener('click', () => photoFlip('v'));
  compEl('compCutSel').addEventListener('click', photoCutArea);
  compEl('compCropApply').addEventListener('click', cropApply);
  compEl('compCropCancel').addEventListener('click', () => compSetTool('select'));
  compBind('compBlend', 'change', el => { const l = compSel(); if (l) l.blend = el.value; });
  compEl('compAdjKind').addEventListener('change', e => adjChoose(e.target.value));
  compEl('compAdjOk').addEventListener('click', adjApply);
  compEl('compAdjCancel').addEventListener('click', adjCancel);
  compEl('compAdjBody').addEventListener('input', e => {
    const A = CP.adj, k = e.target.dataset && e.target.dataset.k; if (!A || !k) return;
    const dv = +(e.target.dataset.div || 1), v = +e.target.value / dv;
    A.P[k] = v;
    const b = e.target.parentElement.querySelector('b'); if (b) b.textContent = dv > 1 ? v.toFixed(2) : String(v);
    adjSchedule();
  });
}
if (MODE === 'image') photoInit();

// ---- crop: a box over the picture, in the picture's own frame so it turns with the picture ----
function cropStart() {
  const l = compSel();
  if (!l || l.kind !== 'img' || !CP.cvs[l.id]) { CP.crop = null; return; }
  CP.crop = { lid: l.id, u0: -l.w / 2, v0: -l.h / 2, u1: l.w / 2, v1: l.h / 2 };
}
// a point in the picture's frame, in inches from its centre, to the screen
function cropScreen(l, u, v) {
  const r = compRot(u, v, l.rot * Math.PI / 180);
  return [CP.ox + (l.cx + r[0]) * CP.S, CP.oy + (l.cy + r[1]) * CP.S];
}
// the same point in the page's inches, from a screen point
function cropLocal(l, ip) {
  const r = compRot(ip[0] - l.cx, ip[1] - l.cy, -l.rot * Math.PI / 180);
  return [r[0], r[1]];
}
function cropHandles(c) {
  const mu = (c.u0 + c.u1) / 2, mv = (c.v0 + c.v1) / 2;
  return [['nw', c.u0, c.v0], ['n', mu, c.v0], ['ne', c.u1, c.v0], ['e', c.u1, mv], ['se', c.u1, c.v1], ['s', mu, c.v1], ['sw', c.u0, c.v1], ['w', c.u0, mv]];
}
// which part of the crop box is under the screen point: a handle, the inside (to move), or nothing
function cropHit(px, py) {
  const c = CP.crop, l = c && CP.layers.find(q => q.id === c.lid); if (!l) return null;
  for (const [m, u, v] of cropHandles(c)) { const s = cropScreen(l, u, v); if (Math.abs(s[0] - px) <= 7 && Math.abs(s[1] - py) <= 7) return m; }
  const ip = compInch(px, py), L = cropLocal(l, ip);
  if (L[0] >= c.u0 && L[0] <= c.u1 && L[1] >= c.v0 && L[1] <= c.v1) return 'move';
  return null;
}
// drag a handle to move its edges, or drag inside to move the whole box; the box stays on the picture
function cropDrag(d, ip) {
  const l = CP.layers.find(q => q.id === CP.crop.lid); if (!l) return;
  const c = CP.crop, o = d.orig, hw = l.w / 2, hh = l.h / 2, L = cropLocal(l, ip), D = cropLocal(l, d.ip);
  if (d.mode === 'move') {
    const du = Math.min(Math.max(L[0] - D[0], -hw - o.u0), hw - o.u1), dv = Math.min(Math.max(L[1] - D[1], -hh - o.v0), hh - o.v1);
    c.u0 = o.u0 + du; c.u1 = o.u1 + du; c.v0 = o.v0 + dv; c.v1 = o.v1 + dv; return;
  }
  const u = Math.min(Math.max(L[0], -hw), hw), v = Math.min(Math.max(L[1], -hh), hh), min = 0.05;
  c.u0 = o.u0; c.u1 = o.u1; c.v0 = o.v0; c.v1 = o.v1;
  if (d.mode.includes('w')) c.u0 = Math.min(u, o.u1 - min);
  if (d.mode.includes('e')) c.u1 = Math.max(u, o.u0 + min);
  if (d.mode.includes('n')) c.v0 = Math.min(v, o.v1 - min);
  if (d.mode.includes('s')) c.v1 = Math.max(v, o.v0 + min);
}
// the picture outside the box is dimmed; the box has a dashed edge and eight handles
function cropDraw(ctx) {
  const c = CP.crop, l = c && CP.layers.find(q => q.id === c.lid); if (!l) return;
  const pic = [[-l.w / 2, -l.h / 2], [l.w / 2, -l.h / 2], [l.w / 2, l.h / 2], [-l.w / 2, l.h / 2]];
  const box = [[c.u0, c.v0], [c.u1, c.v0], [c.u1, c.v1], [c.u0, c.v1]];
  const path = pts => { ctx.beginPath(); pts.forEach(([u, v], i) => { const s = cropScreen(l, u, v); if (i) ctx.lineTo(s[0], s[1]); else ctx.moveTo(s[0], s[1]); }); ctx.closePath(); };
  ctx.save();
  path(pic); path(box); ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fill('evenodd');
  path(box); ctx.lineWidth = 1; ctx.strokeStyle = '#fff'; ctx.setLineDash([5, 3]); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#1b63e0'; ctx.lineWidth = 1.5;
  for (const [, u, v] of cropHandles(c)) { const s = cropScreen(l, u, v); ctx.fillRect(s[0] - 4, s[1] - 4, 8, 8); ctx.strokeRect(s[0] - 4, s[1] - 4, 8, 8); }
  ctx.restore();
}
// crop the picture to the box: its pixels, and its mask if it has one, are cut to the box as one undo step
function cropApply() {
  const c = CP.crop, l = c && CP.layers.find(q => q.id === c.lid);
  if (!l || !CP.cvs[l.id]) { toast('Select a picture layer first'); return; }
  const cv = CP.cvs[l.id], sx = cv.width / l.w, sy = cv.height / l.h;
  const x0 = Math.max(0, Math.round((c.u0 + l.w / 2) * sx)), y0 = Math.max(0, Math.round((c.v0 + l.h / 2) * sy));
  const x1 = Math.min(cv.width, Math.round((c.u1 + l.w / 2) * sx)), y1 = Math.min(cv.height, Math.round((c.v1 + l.h / 2) * sy));
  if (x1 - x0 < 2 || y1 - y0 < 2) { toast('Make the crop bigger first'); return; }
  if (CP.adj) adjFinish();
  const keys = [l.id]; if (CP.cvs['m' + l.id]) keys.push('m' + l.id);
  compPush(keys);
  const cut = src => { const n = compCanvas(x1 - x0, y1 - y0); n.getContext('2d').drawImage(src, x0, y0, x1 - x0, y1 - y0, 0, 0, x1 - x0, y1 - y0); return n; };
  const mask = CP.cvs['m' + l.id];
  CP.cvs[l.id] = cut(cv); if (mask) CP.cvs['m' + l.id] = cut(mask);
  // the new centre: the middle of the kept part, turned back into the page's inches
  const oldW = l.w, oldH = l.h, uc = (x0 + x1) / 2 / sx - oldW / 2, vc = (y0 + y1) / 2 / sy - oldH / 2;
  const r = compRot(uc, vc, l.rot * Math.PI / 180);
  l.cx += r[0]; l.cy += r[1]; l.w = (x1 - x0) / sx; l.h = (y1 - y0) / sy;
  CP.rc = {}; compSetTool('select'); compRefresh();
}
// flip the picture left-right or top-bottom; a mask flips with it
function photoFlip(axis) {
  const l = compSel();
  if (!l || l.kind !== 'img' || !CP.cvs[l.id]) { toast('Select a picture layer first'); return; }
  if (CP.adj) adjFinish();
  const keys = [l.id]; if (CP.cvs['m' + l.id]) keys.push('m' + l.id);
  compPush(keys);
  for (const k of keys) {
    const src = CP.cvs[k], n = compCanvas(src.width, src.height), x = n.getContext('2d');
    x.translate(axis === 'h' ? src.width : 0, axis === 'v' ? src.height : 0); x.scale(axis === 'h' ? -1 : 1, axis === 'v' ? -1 : 1);
    x.drawImage(src, 0, 0); CP.cvs[k] = n;
  }
  CP.rc = {}; compRefresh();
}
// cut out the selected part of the picture: its pixels inside the selection are made transparent
function photoCutArea() {
  const l = compSel();
  if (!l || l.kind !== 'img' || !CP.cvs[l.id]) { toast('Select a picture layer first'); return; }
  if (!CP.area) { toast('Select part of the picture first with a selection tool'); return; }
  if (CP.adj) adjFinish();
  compPush([l.id]);
  const cv = CP.cvs[l.id], x = cv.getContext('2d');
  x.save(); compAreaPath(x, l, cv); x.clip(); x.globalCompositeOperation = 'destination-out'; x.fillStyle = '#000'; x.fillRect(0, 0, cv.width, cv.height); x.restore();
  CP.rc = {}; compRefresh();
}
