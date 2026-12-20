/* ---------- Contour: cut lines for Roland VersaWorks ---------- */
// Loads a picture or PDF, traces or draws cut lines, and saves a PDF with the lines stroked in the
// spot colours VersaWorks cuts: CutContour (cut) and PerfCutContour (perforated cut).
const C = P3ICut;
const SPOT_INFO = { CutContour: 'Cut', PerfCutContour: 'Perforated cut' };
const SPOT_COL = { CutContour: '#ec008c', PerfCutContour: '#8c8c8c' };   // the VersaWorks swatch colours: magenta and gray
const CT = { file: null, name: '', kind: null, bytes: null, page: 0, pages: 1, natW: 0, natH: 0, W: 0, H: 0,
  raster: null, mask: null, maskKey: '', cache: {}, traced: [], under: null, zoom: 'fit', busy: false, seq: 0,
  layers: [], drawL: -1, selL: 0, sel: null, editing: false, node: -1, picking: false, bgCol: null, raster0: null, srcImg: null,
  artScale: null,   // { x, y, w, h } when "resize artwork only" mode is active, else null
  opt: { bgOn: false, bgTol: 40, bgMode: 'edges', bgPrint: true, bg: 'auto', tol: 24, speck: 0.02, margin: 0.25, lw: 0.25, bleedOn: false, bleed: 0.0625, showArt: true } };
const CUT_KEY = 'p3i.contour';
const newLayer = (o = {}) => ({ spot: 'CutContour', shape: 'outline', offset: 0.0625, smooth: 1, holes: false, join: 0, radius: 0.125, group: 'each', closed: true, free: [], edits: { hidden: [], custom: [], key: '' }, ...o });
(function restore() { const s = store.get(CUT_KEY); if (s && s.opt) Object.assign(CT.opt, s.opt); CT.layers = []; CT.opt.preset = ''; })();   // no cut line until the user chooses one
const cutSave = () => store.set(CUT_KEY, { opt: CT.opt, layers: CT.layers.map(l => ({ ...l, free: [], edits: { hidden: [], custom: [], key: '' } })) });   // drawings belong to one artwork: not kept
const num = (v, d) => { const n = parseFloat(v); return isFinite(n) ? n : d; };
const g3 = v => (Math.round(v * 1000) / 1000).toString();

/* ---- show / hide ---- */
function setCutMode(on) {
  document.body.classList.toggle('cutmode', on);
  $('cutB').textContent = on ? '▦ Back to layout' : '✂ Contour'; $('cutB').setAttribute('aria-pressed', on);
  if (on) requestAnimationFrame(drawCut);
}
$('cutB').addEventListener('click', () => setCutMode(!cutMode()));

/* ---- loading ---- */
function pngDpi(b) {   // pHYs chunk
  for (let i = 8; i + 12 < b.length;) { const len = (b[i] << 24 | b[i + 1] << 16 | b[i + 2] << 8 | b[i + 3]) >>> 0, t = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]);
    if (t === 'pHYs' && b[i + 16] === 1) { const ppm = (b[i + 8] << 24 | b[i + 9] << 16 | b[i + 10] << 8 | b[i + 11]) >>> 0; return ppm * 0.0254; }
    if (t === 'IDAT') break; i += 12 + len; }
  return 0;
}
function jpgDpi(b) {   // JFIF density
  if (b[2] === 0xFF && b[3] === 0xE0 && String.fromCharCode(b[6], b[7], b[8], b[9]) === 'JFIF') { const u = b[13], x = b[14] << 8 | b[15];
    if (u === 1) return x; if (u === 2) return x * 2.54; }
  return 0;
}
async function decodeImage(bytes, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type: type || '' }));
  try { return await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('this picture could not be read')); i.src = url; }); }
  finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
const RASTER_MAX = 1600;
function rasterFromImage(im, w, h) {
  const k = Math.min(1, RASTER_MAX / Math.max(w, h)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return c;
}
async function rasterFromPdf(bytes, page) {
  const doc = await pdfjsLib.getDocument({ data: bytes.slice(0), isEvalSupported: false }).promise;
  try {
    const pg = await doc.getPage(page + 1), vp1 = pg.getViewport({ scale: 1 });
    const k = Math.min(300 / 72, RASTER_MAX / Math.max(vp1.width, vp1.height)), vp = pg.getViewport({ scale: k });
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    await pg.render({ canvasContext: c.getContext('2d'), viewport: vp, background: 'rgba(0,0,0,0)' }).promise;
    return { canvas: c, w: vp1.width / 72, h: vp1.height / 72, pages: doc.numPages };
  } finally { doc.destroy(); }
}
async function cutLoad(f) {
  if (!f) return;
  CT.busy = true; paintCut(); $('cBusy').textContent = 'Reading…'; $('cBusy').classList.remove('hide');
  try {
    rememberFolder(f);
    let bytes = new Uint8Array(await f.arrayBuffer());
    const head = String.fromCharCode(...bytes.slice(0, 4)), name = f.name;
    let kind, canvas, w, h, pages = 1;
    if (head === '%PDF') kind = 'pdf';
    else if (bytes[0] === 0x89 && head.slice(1) === 'PNG') kind = 'png';
    else if (bytes[0] === 0xFF && bytes[1] === 0xD8) kind = 'jpg';
    else if (/^image\//.test(f.type) && !/tiff|heic/i.test(f.type) || /\.(gif|bmp|webp|svg|avif|ico|jfif)$/i.test(name)) {
      // other pictures become a PNG that keeps their see-through parts
      const svg = /\.svg$/i.test(name) || /svg/.test(f.type), im = await decodeImage(bytes, f.type || (svg ? 'image/svg+xml' : ''));
      const iw = im.naturalWidth || 1200, ih = im.naturalHeight || 1200, k = svg ? Math.max(1, 3000 / Math.max(iw, ih)) : 1;
      const c = document.createElement('canvas'); c.width = Math.round(iw * k); c.height = Math.round(ih * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      bytes = new Uint8Array(await (await new Promise(ok => c.toBlob(ok, 'image/png'))).arrayBuffer()); kind = 'png';
      if (svg) { CT.forceSize = [iw / 96, ih / 96]; }
    } else {
      const r = await toPdf(f, bytes);   // office files, TIFF… through the Windows app
      if (r && r.png) { bytes = r.png; kind = 'png'; } else { bytes = r; kind = 'pdf'; }
    }
    CT.srcImg = null;
    if (kind === 'pdf') { const r = await rasterFromPdf(bytes, 0); canvas = r.canvas; w = r.w; h = r.h; pages = r.pages; }
    else {
      const im = await decodeImage(bytes, kind === 'png' ? 'image/png' : 'image/jpeg'); canvas = rasterFromImage(im, im.naturalWidth, im.naturalHeight); CT.srcImg = im;
      let dpi = kind === 'png' ? pngDpi(bytes) : jpgDpi(bytes);
      if (!(dpi >= 30 && dpi <= 2400)) dpi = Math.max(im.naturalWidth, im.naturalHeight) / 300 < 1.5 ? 150 : 300;
      [w, h] = CT.forceSize || [im.naturalWidth / dpi, im.naturalHeight / dpi]; CT.forceSize = null;
    }
    Object.assign(CT, { file: f, name, kind, bytes, page: 0, pages, natW: w, natH: h, W: w, H: h, cache: {}, maskKey: '', out: null, bgCol: null, drawL: -1, artScale: null });
    for (const l of CT.layers) l.free = []; CT.sel = null; CT.editing = false; paintLayers(); paintSel();
    setRaster(canvas);
    $('cPage').max = pages; $('cPage').value = 1; $('cPageF').classList.toggle('hide', pages < 2);
    $('cW').value = g3(w); $('cH').value = g3(h);
    toast(`${name} loaded`);
  } catch (e) { console.error(e); toast(`Could not use ${f.name}: ${e.message || e}`); }
  finally { CT.busy = false; $('cBusy').classList.add('hide'); paintCut(); cutSchedule(0); }
}
function setRaster(canvas) {
  const x = canvas.getContext('2d', { willReadFrequently: true }), d = x.getImageData(0, 0, canvas.width, canvas.height);
  CT.raster0 = { canvas, rgba: d.data, w: canvas.width, h: canvas.height }; applyBg();
  if (typeof reqCue === 'function') reqCue();
}
// the background taken out of the picture (for the preview and the tracing; the print copy is made at full size when saving)
function applyBg() {
  const R0 = CT.raster0; if (!R0) { CT.raster = null; return; }
  if (!CT.opt.bgOn) { CT.raster = R0; CT.removed = 0; }
  else {
    if (!CT.bgCol) CT.bgCol = C.edgeColour(R0.rgba, R0.w, R0.h);
    const r = C.removeBg(R0.rgba, R0.w, R0.h, CT.bgCol, num(CT.opt.bgTol, 40), CT.opt.bgMode), c = document.createElement('canvas');
    c.width = R0.w; c.height = R0.h; c.getContext('2d').putImageData(new ImageData(r.rgba, R0.w, R0.h), 0, 0);
    CT.raster = { canvas: c, rgba: r.rgba, w: R0.w, h: R0.h }; CT.removed = r.removed;
  }
  CT.maskKey = ''; CT.cache = {}; paintBg();
}
async function cutSetPage(n) {
  if (CT.kind !== 'pdf') return; n = Math.max(1, Math.min(CT.pages, n | 0)) - 1; if (n === CT.page) return;
  const r = await rasterFromPdf(CT.bytes, n); CT.page = n;
  const k = CT.W / CT.natW; CT.natW = r.w; CT.natH = r.h; CT.W = r.w * k; CT.H = r.h * k; $('cW').value = g3(CT.W); $('cH').value = g3(CT.H);
  setRaster(r.canvas); cutSchedule(0);
}

/* ---- tracing ---- */
let cutTimer;
function cutSchedule(ms) { clearTimeout(cutTimer); cutTimer = setTimeout(cutRun, ms == null ? 180 : ms); }
function cutRun() {
  const R = CT.raster;
  if (!R) { CT.traced = []; CT.under = null; drawCut(); paintStats(); return; }
  const o = CT.opt, mk = [o.bg, o.tol].join('|');
  if (CT.maskKey !== mk) { CT.mask = C.maskFrom(R.rgba, R.w, R.h, { mode: o.bg, tolerance: o.tol }); CT.maskKey = mk; CT.cache = {}; }
  // artOnly: artwork is scaled within a fixed canvas; artW/artH = printed artwork size; ax/ay = offset of artwork on page
  const AS = CT.artScale;
  const artW = AS ? AS.w : CT.W, artH = AS ? AS.h : CT.H;
  const ax = AS ? (CT.W - artW) / 2 : 0, ay = AS ? (CT.H - artH) / 2 : 0;
  const ppi = R.w / artW, out = [];
  let maxOut = 0;
  const t0 = performance.now();
  // helper: offset a path by (ax, ay) to position artwork on the page
  const offset = (paths) => ax === 0 && ay === 0 ? paths : paths.map(cmds => cmds.map(c => {
    if (c[0] === 'M' || c[0] === 'L') return [c[0], c[1] + ax, c[2] + ay];
    if (c[0] === 'C') return [c[0], c[1]+ax, c[2]+ay, c[3]+ax, c[4]+ay, c[5]+ax, c[6]+ay];
    return c;
  }));
  for (const l of CT.layers) {
    const off = num(l.offset, 0); let paths;
    if (l.shape === 'outline') {
      const all = l.group === 'all', key = [ppi.toFixed(4), off, l.smooth, l.holes, l.join, o.speck, all].join('|');
      if (!CT.cache[key]) {
        const tr = j => C.trace({ mask: CT.mask, w: R.w, h: R.h, ppi, offset: off, holes: !all && !!l.holes, smooth: num(l.smooth, 1), bridge: j, minArea: num(o.speck, 0) }).paths;
        let ps = tr(num(l.join, 0));
        // one line around all the items: join them over wider and wider gaps until a single shape is left
        if (all) for (const j of [0.125, 0.25, 0.5, 1, 2, 4]) { if (ps.length <= 1) break; if (j > num(l.join, 0)) ps = tr(j); }
        CT.cache[key] = ps; }
      paths = offset(CT.cache[key]);
    } else if (l.shape === 'free') {
      paths = offset((l.free || []).map(f => C.freeCmds(f.map(([u, v]) => [u * artW, v * artH]), l.closed !== false, num(l.smooth, 1))).filter(Boolean));
    } else if (l.shape === 'ellipse') paths = [C.ellipseCmds(ax - off, ay - off, artW + 2 * off, artH + 2 * off)];
    else paths = [C.rectCmds(ax - off, ay - off, artW + 2 * off, artH + 2 * off, l.shape === 'round' ? num(l.radius, 0) : 0)];
    if (l.shape !== 'free' && (artW + 2 * off <= 0 || artH + 2 * off <= 0)) paths = [];
    // your own changes on top: lines deleted, lines whose points were moved
    const E = l.edits || (l.edits = { hidden: [], custom: [], key: '' });
    const sig = l.shape === 'outline' ? [off, l.smooth, l.holes, l.join, o.speck, l.group, CT.maskKey, CT.name, ppi.toFixed(4)].join('|') : [l.shape, off, l.radius, CT.name, artW, artH].join('|');
    if (E.key !== sig) { if (E.hidden.length || E.custom.length) toast(`Your edits to cut line ${CT.layers.indexOf(l) + 1} were reset because its settings changed`); E.hidden = []; E.custom = []; E.key = sig; }
    const items = l.shape === 'free' ? paths.map((c, i) => ({ c, src: { k: 'free', i } })) : paths.map((c, i) => ({ c, src: { k: 'auto', i } })).filter(x => !E.hidden.includes(x.src.i));
    E.custom.forEach((pts, i) => items.push({ c: C.toCmds(pts.map(([u, v]) => [ax + u * artW, ay + v * artH]), num(l.smooth, 1) > 0 ? 1 : 0), src: { k: 'custom', i } }));
    out.push({ spot: l.spot, paths: items.map(x => x.c), src: items.map(x => x.src), layer: l });
  }
  CT.traced = out;
  if (CT.sel && !selPath()) { CT.sel = null; CT.editing = false; paintSel(); }
  // the bleed reaches past the (outermost) CutContour line around the artwork
  const cutL = CT.layers.filter(l => l.spot === 'CutContour'), ref = cutL.filter(l => l.shape === 'outline').length ? cutL.filter(l => l.shape === 'outline') : cutL.length ? cutL : CT.layers;
  maxOut = Math.max(0, ...ref.map(l => num(l.offset, 0)));
  // bleed: the artwork's edge colours carried past the cut line
  CT.under = null;
  if (o.bleedOn && R) {
    const n = Math.max(1, Math.ceil((Math.max(0, maxOut) + num(o.bleed, 0)) * ppi)), key = 'bl|' + n + '|' + CT.maskKey;
    if (!CT.cache[key]) {
      const W = R.w + 2 * n, H = R.h + 2 * n, rg = new Uint8ClampedArray(W * H * 4), mk = new Uint8Array(W * H);
      for (let y = 0; y < R.h; y++) { rg.set(R.rgba.subarray(y * R.w * 4, (y + 1) * R.w * 4), ((y + n) * W + n) * 4); mk.set(CT.mask.subarray(y * R.w, (y + 1) * R.w), (y + n) * W + n); }
      const px = C.bleed(rg, mk, W, H, Math.ceil(n * 1.5)), dd = C.dist(mk, W, H, 1);   // round, not square, growth
      for (let i = 0; i < dd.length; i++) if (dd[i] > n) px[i * 4 + 3] = 0;
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      c.getContext('2d').putImageData(new ImageData(px, W, H), 0, 0); CT.cache[key] = { canvas: c, n };
    }
    const b = CT.cache[key]; CT.under = { canvas: b.canvas, x: -b.n / ppi, y: -b.n / ppi, w: b.canvas.width / ppi, h: b.canvas.height / ppi };
  }
  CT.ms = performance.now() - t0;
  drawCut(); paintStats();
}
// the finished page, same arithmetic as the PDF
function cutGeom() {
  const all = CT.traced.flatMap(t => t.paths), b = C.bounds(all) || { x0: 0, y0: 0, x1: 0, y1: 0 }, m = num(CT.opt.margin, 0.25);
  let x0 = Math.min(0, b.x0), y0 = Math.min(0, b.y0), x1 = Math.max(CT.W, b.x1), y1 = Math.max(CT.H, b.y1);
  const u = CT.under; if (u) { x0 = Math.min(x0, u.x); y0 = Math.min(y0, u.y); x1 = Math.max(x1, u.x + u.w); y1 = Math.max(y1, u.y + u.h); }
  return { pw: x1 - x0 + 2 * m, ph: y1 - y0 + 2 * m, ox: m - x0, oy: m - y0 };
}

/* ---- preview ---- */
function cutPath(ctx, cmds, s, ox, oy) {
  ctx.beginPath();
  for (const c of cmds) {
    if (c[0] === 'M') ctx.moveTo(ox + c[1] * s, oy + c[2] * s); else if (c[0] === 'L') ctx.lineTo(ox + c[1] * s, oy + c[2] * s);
    else if (c[0] === 'C') ctx.bezierCurveTo(ox + c[1] * s, oy + c[2] * s, ox + c[3] * s, oy + c[4] * s, ox + c[5] * s, oy + c[6] * s); else ctx.closePath();
  }
}
function drawCut() {
  const cv = $('cCan'), view = $('cView');
  $('cEmpty').classList.toggle('hide', !!CT.raster); cv.classList.toggle('hide', !CT.raster);
  if (!CT.raster || !cutMode()) return;
  const G = cutGeom(), dpr = devicePixelRatio || 1;
  let s;   // CSS pixels per inch
  if (CT.zoom === 'fit') s = Math.max(4, Math.min((view.clientWidth - 48) / G.pw, (view.clientHeight - 48) / G.ph));
  else s = 96 * +CT.zoom;
  s = Math.min(s, 96 * 8);
  const W = G.pw * s, H = G.ph * s; cv.style.width = W + 'px'; cv.style.height = H + 'px';
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  const ox = G.ox * s, oy = G.oy * s;
  if (CT.opt.showArt) {
    x.imageSmoothingQuality = 'high';
    if (CT.under) x.drawImage(CT.under.canvas, ox + CT.under.x * s, oy + CT.under.y * s, CT.under.w * s, CT.under.h * s);
    // artOnly: draw artwork centered within the full canvas
    const AS = CT.artScale;
    if (AS) {
      const ax = (CT.W - AS.w) / 2, ay = (CT.H - AS.h) / 2;
      x.drawImage(CT.raster.canvas, ox + ax * s, oy + ay * s, AS.w * s, AS.h * s);
    } else {
      x.drawImage(CT.raster.canvas, ox, oy, CT.W * s, CT.H * s);
    }
  } else { x.strokeStyle = '#bbb'; x.setLineDash([3, 3]); x.lineWidth = 1; x.strokeRect(ox, oy, CT.W * s, CT.H * s); x.setLineDash([]); }
  CT.traced.forEach((t, li) => {
    x.lineWidth = li === CT.selL && CT.layers.length > 1 ? 2.4 : 1.6; x.strokeStyle = SPOT_COL[t.spot] || '#ec008c'; x.setLineDash(t.spot === 'PerfCutContour' ? [7, 4] : []);
    for (const p of t.paths) { cutPath(x, p, s, ox, oy); x.stroke(); }
  });
  const sp = selPath();
  if (sp) {   // the selected line: blue, with its points when editing
    x.setLineDash([]); x.lineWidth = 3; x.strokeStyle = '#00aeef'; cutPath(x, sp.cmds, s, ox, oy); x.stroke();
    const pts = CT.editing && editPts(false);
    // edit points are in [0..1] fraction of artW/artH, offset by ax/ay
    const AS2 = CT.artScale;
    const artW2 = AS2 ? AS2.w : CT.W, artH2 = AS2 ? AS2.h : CT.H;
    const ax2 = AS2 ? (CT.W - artW2) / 2 : 0, ay2 = AS2 ? (CT.H - artH2) / 2 : 0;
    if (pts) pts.forEach(([u, v], i) => { x.beginPath(); x.rect(ox + (ax2 + u * artW2) * s - 4.5, oy + (ay2 + v * artH2) * s - 4.5, 9, 9);
      x.fillStyle = i === CT.node ? '#00aeef' : '#fff'; x.fill(); x.lineWidth = 1.5; x.strokeStyle = '#00aeef'; x.stroke(); });
  }
  x.setLineDash([]);
  CT.view = { s, ox: G.ox, oy: G.oy };
  if (CT.stroke && CT.stroke.length > 1) {   // the line being drawn right now
    x.lineWidth = 2; x.strokeStyle = SPOT_COL[CT.layers[CT.drawL] && CT.layers[CT.drawL].spot] || '#ec008c'; x.beginPath();
    CT.stroke.forEach(([u, v], i) => i ? x.lineTo(ox + u * s, oy + v * s) : x.moveTo(ox + u * s, oy + v * s)); x.stroke(); }
  $('cView').classList.toggle('drawing', CT.drawL >= 0 || CT.picking);
  $('cZSel').value = CT.zoom === 'fit' ? 'fit' : String(CT.zoom);
}
function paintStats() {
  const el = $('cStats');
  if (!CT.raster) { el.innerHTML = '<p class="mm">Load a picture or PDF to see its cut lines.</p>'; $('cSave').disabled = $('cSaveLines').disabled = $('cDownImg').disabled = $('cVectorize').disabled = true; ['cDpi', 'cHiRes', 'cVecCol'].forEach(id => { if ($(id)) $(id).disabled = true; }); return; }
  const G = cutGeom(), by = {};
  for (const t of CT.traced) { const b = by[t.spot] = by[t.spot] || { n: 0, len: 0 }; b.n += t.paths.length; b.len += C.length(t.paths); }
  const rows = Object.keys(by).map(k => `<dt><i class="cdot ${k === 'PerfCutContour' ? 'perf' : ''}"></i>${k}</dt><dd>${by[k].n} line${by[k].n === 1 ? '' : 's'} · ${by[k].len.toFixed(1)} in</dd>`).join('');
  const none = !CT.traced.some(t => t.paths.length);
  el.innerHTML = `<dl>${rows || ''}<dt>Artwork</dt><dd>${g3(CT.W)} × ${g3(CT.H)} in</dd><dt>PDF page</dt><dd>${G.pw.toFixed(2)} × ${G.ph.toFixed(2)} in</dd>${CT.under ? `<dt>Bleed</dt><dd>${g3(num(CT.opt.bleed, 0))} in past the cut</dd>` : ''}</dl>`
    + (none ? '<p class="warn" style="margin:8px 0 0;font-weight:600">No cut line found. Try another background setting or a smaller inset.</p>' : '')
    + (CT.mask && CT.mask.mode ? `<p class="mm" style="margin:8px 0 0">Edge found from the ${CT.mask.mode === 'alpha' ? 'see-through background' : 'white background'}.</p>` : '');
  $('cSave').disabled = $('cSaveLines').disabled = none;
  // Download as image and vectorize always available once art is loaded (independent of cut lines)
  if ($('cDownImg')) $('cDownImg').disabled = false;
  if ($('cVectorize')) $('cVectorize').disabled = CT.kind === 'pdf';
  ['cDpi', 'cHiRes'].forEach(id => { if ($(id)) $(id).disabled = false; }); if ($('cVecCol')) $('cVecCol').disabled = CT.kind === 'pdf';
}

/* ---- the cut-line list ---- */
const SHAPES = [['outline', 'Follow the artwork outline'], ['rect', 'Rectangle'], ['round', 'Rounded rectangle'], ['ellipse', 'Circle / oval'], ['free', 'Free cut (draw it yourself)']];
function paintLayers() {
  if (CT.selL >= CT.layers.length) CT.selL = CT.layers.length - 1;
  $('cPresetSel').value = CT.opt.preset || '';
  if (typeof pfColourOne === 'function') pfColourOne($('cPresetSel'));   // red until a cut line type is chosen (7.18.6)
  $('cPresetClear').classList.toggle('hide', !CT.layers.length);
  $('cAdd').classList.toggle('hide', !CT.layers.length);   // adding a line needs a cut line type first
  $('cLayers').innerHTML = CT.layers.map((l, i) => `
  <div class="clayer ${i === CT.selL ? 'sel' : ''}" data-i="${i}">
    <div class="clhead"><i class="cdot ${l.spot === 'PerfCutContour' ? 'perf' : ''}"></i><b>Cut line ${i + 1}</b>${i === CT.selL ? '<span class="cselt">Selected</span>' : ''}<span class="sp"></span>
      ${l.edits && (l.edits.hidden.length || l.edits.custom.length) ? `<button class="linkb cundo" data-reset="${i}" title="Undo every line you deleted or edited by hand">Undo my edits</button>` : ''}
      ${CT.layers.length > 1 ? `<button class="x" data-del="${i}" title="Remove this cut line" aria-label="Remove cut line ${i + 1}">×</button>` : ''}</div>
    <div class="seg cspot" role="group" aria-label="Cut type">
      <button data-k="spot" data-v="CutContour" aria-pressed="${l.spot === 'CutContour'}" title="Spot colour CutContour: the blade cuts along the line"><b>CutContour</b><small>Cut</small></button>
      <button data-k="spot" data-v="PerfCutContour" aria-pressed="${l.spot === 'PerfCutContour'}" title="Spot colour PerfCutContour: the blade cuts a perforated line"><b>PerfCutContour</b><small>Perforated cut</small></button>
    </div>
    <div class="grid2">
      <label class="f" style="grid-column:1/-1"><span>Shape</span><select data-k="shape" id="cShape${i}">${SHAPES.map(([v, t]) => `<option value="${v}" ${l.shape === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      ${l.shape !== 'free' ? `<label class="f"><span>Offset (in)</span><input type="number" title="How far from the artwork edge: + outside it, − inside it" data-k="offset" id="cOff${i}" step="0.0625" min="-2" max="2" value="${l.offset}"></label>` : ''}
      ${l.shape === 'outline' ? `<label class="f"><span>Items</span><select data-k="group" id="cGroup${i}"><option value="each" ${l.group !== 'all' ? 'selected' : ''}>Each item on its own</option><option value="all" ${l.group === 'all' ? 'selected' : ''}>All items as one</option></select></label>` : ''}
      ${l.shape === 'round' ? `<label class="f"><span>Corner radius (in)</span><input type="number" data-k="radius" step="0.0625" min="0" max="5" value="${l.radius}"></label>` : ''}
      ${l.shape === 'outline' || l.shape === 'free' ? `<label class="f"><span>Line</span><select data-k="smooth" id="cSmooth${i}"><option value="0" ${+l.smooth === 0 ? 'selected' : ''}>Follow every detail</option><option value="1" ${+l.smooth === 1 ? 'selected' : ''}>Smooth curves</option><option value="2" ${+l.smooth === 2 ? 'selected' : ''}>Extra smooth</option></select></label>` : ''}
      ${l.shape === 'outline' ? `<label class="f"><span>Join parts closer than (in)</span><input type="number" data-k="join" id="cJoin${i}" step="0.0625" min="0" max="2" value="${l.join}"></label>` : ''}
    </div>
    ${l.shape === 'outline' && l.group !== 'all' ? `<label class="chk"><input type="checkbox" data-k="holes" id="cHoles${i}" ${l.holes ? 'checked' : ''}><span>Also cut the holes inside the artwork</span></label>` : ''}
    ${l.shape === 'free' ? `<div class="cfree">
      <button type="button" class="btn ${CT.drawL === i ? 'on' : ''}" data-draw="${i}" aria-pressed="${CT.drawL === i}">${CT.drawL === i ? '✓ Done drawing' : '✎ Draw on the preview'}</button>
      <button type="button" class="btn" data-undo="${i}" ${l.free.length ? '' : 'disabled'}>Undo</button><button type="button" class="btn" data-clear="${i}" ${l.free.length ? '' : 'disabled'}>Clear</button>
      <small>${l.free.length ? `${l.free.length} line${l.free.length === 1 ? '' : 's'} drawn` : 'Press Draw, then drag on the preview to draw a cut line.'}</small>
    </div>
    <label class="chk"><input type="checkbox" data-k="closed" id="cClosed${i}" ${l.closed !== false ? 'checked' : ''}><span>Close each line back to where it started</span></label>` : ''}
  </div>`).join('');
}
$('cLayers').addEventListener('click', e => {
  const card = e.target.closest('.clayer'); if (card && +card.dataset.i !== CT.selL && !e.target.closest('[data-del]')) { CT.selL = +card.dataset.i; if (CT.sel && CT.sel.li !== CT.selL) selectPath(null); paintLayers(); drawCut(); }
  const rs = e.target.closest('[data-reset]'); if (rs) { const E = CT.layers[+rs.dataset.reset].edits; E.hidden = []; E.custom = []; selectPath(null); paintLayers(); cutSchedule(0); toast('Cut line back to how it was made'); return; }
  const d = e.target.closest('[data-del]'); if (d) { CT.layers.splice(+d.dataset.del, 1); CT.drawL = -1; CT.opt.preset = ''; selectPath(null); paintLayers(); cutSave(); cutSchedule(0); return; }
  const dr = e.target.closest('[data-draw]'); if (dr) { setDraw(CT.drawL === +dr.dataset.draw ? -1 : +dr.dataset.draw); return; }
  const un = e.target.closest('[data-undo]'); if (un) { CT.layers[+un.dataset.undo].free.pop(); paintLayers(); cutSchedule(0); return; }
  const cl = e.target.closest('[data-clear]'); if (cl) { p3iAskUI('Clear the lines drawn for this cut line?', 'OK', 'Cancel').then(ok => { if (ok) { CT.layers[+cl.dataset.clear].free = []; paintLayers(); cutSchedule(0); } }); return; }
  const b = e.target.closest('button[data-k]'); if (!b) return;
  const l = CT.layers[+b.closest('.clayer').dataset.i]; if (l[b.dataset.k] !== b.dataset.v) CT.opt.preset = ''; l[b.dataset.k] = b.dataset.v; paintLayers(); cutSave(); cutSchedule(0);
});
$('cLayers').addEventListener('change', e => {
  const el = e.target.closest('[data-k]'); if (!el || el.tagName === 'BUTTON') return;
  const l = CT.layers[+el.closest('.clayer').dataset.i], k = el.dataset.k;
  l[k] = el.type === 'checkbox' ? el.checked : el.tagName === 'SELECT' && k !== 'smooth' ? el.value : num(el.value, l[k]); CT.opt.preset = ''; $('cPresetSel').value = '';
  if (k === 'shape') { if (l.shape !== 'free' && CT.drawL === +el.closest('.clayer').dataset.i) CT.drawL = -1; if (l.shape === 'free' && !l.free.length && CT.raster) CT.drawL = +el.closest('.clayer').dataset.i; }
  if (k === 'shape' || k === 'group') paintLayers();
  cutSave(); cutSchedule();
});
$('cLayers').addEventListener('input', e => { const el = e.target; if (el.type === 'number') { const l = CT.layers[+el.closest('.clayer').dataset.i]; const v = parseFloat(el.value); if (isFinite(v)) { l[el.dataset.k] = v; cutSave(); cutSchedule(); } } });
$('cAdd').addEventListener('click', () => {
  if (CT.layers.length >= 6) { toast('Up to 6 cut lines'); return; }
  const outer = Math.max(0, ...CT.layers.map(l => num(l.offset, 0)));
  CT.layers.push(newLayer({ spot: 'PerfCutContour', shape: 'rect', offset: g3(outer + 0.125) * 1 })); CT.selL = CT.layers.length - 1; CT.opt.preset = ''; paintLayers(); cutSave(); cutSchedule(0);
});
// one-click starting points
const CUT_PRESETS = {
  sticker: [newLayer({ shape: 'outline', offset: 0.0625 })],
  stickerPerf: [newLayer({ shape: 'outline', offset: 0.0625 }), newLayer({ spot: 'PerfCutContour', shape: 'round', offset: 0.1875, radius: 0.125 })],
  rect: [newLayer({ shape: 'rect', offset: 0 })],
  circle: [newLayer({ shape: 'ellipse', offset: 0 })],
};
$('cPresetClear').addEventListener('click', () => { CT.layers = []; CT.opt.preset = ''; CT.selL = 0; CT.drawL = -1; selectPath(null); paintLayers(); cutSave(); cutSchedule(0); toast('Cut lines removed'); });
$('cPresetSel').addEventListener('change', e => { const p = e.target.value; if (!p) return; const opt = e.target.selectedOptions[0]; CT.layers = CUT_PRESETS[p].map(l => JSON.parse(JSON.stringify(l))); CT.opt.preset = p; CT.selL = 0; CT.drawL = -1; selectPath(null); paintLayers(); cutSave(); cutSchedule(0); toast(`${opt.textContent.split(':')[0]} cut lines set`); });

/* ---- settings ---- */
function bindOpt(id, key, kind) {
  const el = $(id);
  if (kind === 'chk') el.checked = !!CT.opt[key]; else el.value = CT.opt[key];
  el.addEventListener(kind === 'chk' || el.tagName === 'SELECT' ? 'change' : 'input', () => {
    CT.opt[key] = kind === 'chk' ? el.checked : kind === 'num' ? num(el.value, CT.opt[key]) : el.value;
    if (key === 'bleedOn') $('cBleedF').classList.toggle('hide', !CT.opt.bleedOn);
    if (key === 'showArt') { drawCut(); cutSave(); return; }
    cutSave(); cutSchedule();
  });
}
bindOpt('cBg', 'bg'); bindOpt('cTol', 'tol', 'num'); bindOpt('cSpeck', 'speck', 'num'); bindOpt('cMargin', 'margin', 'num'); bindOpt('cLw', 'lw', 'num');
CT.opt.dpi = num(CT.opt.dpi, 300); CT.opt.upscale = !!CT.opt.upscale; CT.opt.vecCol = num(CT.opt.vecCol, 6);
bindOpt('cUpscale', 'upscale', 'chk');
bindOpt('cBleedOn', 'bleedOn', 'chk'); bindOpt('cBleed', 'bleed', 'num'); bindOpt('cShowArt', 'showArt', 'chk');
$('cBleedF').classList.toggle('hide', !CT.opt.bleedOn);
function setSize(w, h, artOnly) {
  if (!(w > 0.05 && h > 0.05) || w > 200 || h > 200) return;
  if (artOnly) {
    // "resize artwork only": scale the printed image inside the fixed canvas
    // CT.W/H remain the canvas (PDF page) size; CT.artScale holds the fraction
    CT.artScale = { x: w / CT.natW, y: h / CT.natH, w, h };
  } else {
    CT.W = w; CT.H = h; CT.artScale = null;
  }
  CT.cache = {}; CT.maskKey = '';   // force full re-trace at new scale
  cutSchedule();
}
function artOnly() { return !!($('cArtOnly') && $('cArtOnly').checked); }
$('cW').addEventListener('input', () => { const w = parseFloat($('cW').value); if (!(w > 0) || !CT.natW) return; const h = w * CT.natH / CT.natW; $('cH').value = g3(h); setSize(w, h, artOnly()); });
$('cH').addEventListener('input', () => { const h = parseFloat($('cH').value); if (!(h > 0) || !CT.natH) return; const w = h * CT.natW / CT.natH; $('cW').value = g3(w); setSize(w, h, artOnly()); });
$('cReset').addEventListener('click', () => { if (!CT.natW) return; $('cW').value = g3(CT.natW); $('cH').value = g3(CT.natH); setSize(CT.natW, CT.natH, false); });
$('cArtOnly') && $('cArtOnly').addEventListener('change', () => {
  // switching modes: reset artScale and re-use current W/H as canvas
  CT.artScale = null;
  if (!CT.natW) return;
  // keep the size inputs as-is; rebuild traces
  CT.cache = {}; CT.maskKey = ''; cutSchedule(0);
});
$('cPage').addEventListener('change', () => cutSetPage(+$('cPage').value));

/* ---- files ---- */
$('cDrop').addEventListener('click', () => $('cFileIn').click());
$('cDrop').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('cFileIn').click(); } });
$('cFileIn').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; cutLoad(f); });
document.addEventListener('drop', e => { if (!cutMode()) return; const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) cutLoad(f); });
function paintCut() {
  nameTab(CT.name);
  $('cFileRow').innerHTML = CT.file ? `<li><b title="${esc(CT.name)}">${esc(CT.name)}</b><button class="x" id="cDel" title="Remove" aria-label="Remove artwork">×</button><small>${CT.kind === 'pdf' ? `PDF · page ${CT.page + 1} of ${CT.pages}` : CT.kind.toUpperCase() + ' picture'} · ${g3(CT.natW)} × ${g3(CT.natH)} in</small></li>` : '';
  const d = $('cDel'); if (d) d.addEventListener('click', cutClear);
  $('cSecArt').classList.toggle('need', !CT.file);
}
function cutClear() {
  for (const l of CT.layers) l.free = []; CT.drawL = -1; CT.picking = false; CT.sel = null; CT.editing = false;
  Object.assign(CT, { file: null, name: '', kind: null, bytes: null, raster0: null, srcImg: null, bgCol: null, raster: null, mask: null, maskKey: '', cache: {}, traced: [], under: null, natW: 0, natH: 0, W: 0, H: 0, artScale: null });
  $('cW').value = $('cH').value = ''; $('cPageF').classList.add('hide'); paintCut(); paintLayers(); paintBg(); paintSel(); cutRun();
}
$('cNew')?.addEventListener('click', () => { if (!CT.file) return cutClear(); p3iAskUI('Start a new contour job? The current artwork is removed.', 'OK', 'Cancel').then(ok => { if (ok) cutClear(); }); });

/* ---- zoom ---- */
const CZ = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8];
function cutZoom(dir) {
  const G = cutGeom(), view = $('cView'), cur = CT.zoom === 'fit' ? Math.min((view.clientWidth - 48) / G.pw, (view.clientHeight - 48) / G.ph) / 96 : +CT.zoom;
  const n = dir > 0 ? CZ.find(z => z > cur * 1.01) : [...CZ].reverse().find(z => z < cur * 0.99); if (n) { CT.zoom = n; drawCut(); }
}
$('cZIn').addEventListener('click', () => cutZoom(1)); $('cZOut').addEventListener('click', () => cutZoom(-1));
$('cZFit').addEventListener('click', () => { CT.zoom = 'fit'; drawCut(); });
$('cZSel').addEventListener('change', () => { CT.zoom = $('cZSel').value === 'fit' ? 'fit' : +$('cZSel').value; drawCut(); });
$('cView').addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); cutZoom(e.deltaY < 0 ? 1 : -1); }, { passive: false });
(() => { let d = null; const v = $('cView');   // drag to move around
  v.addEventListener('pointerdown', e => { if (e.button || CT.drawL >= 0 || CT.picking) return; d = { x: e.clientX, y: e.clientY, l: v.scrollLeft, t: v.scrollTop }; v.classList.add('drag'); });
  addEventListener('pointermove', e => { if (!d) return; v.scrollLeft = d.l - (e.clientX - d.x); v.scrollTop = d.t - (e.clientY - d.y); });
  addEventListener('pointerup', () => { d = null; v.classList.remove('drag'); }); })();
addEventListener('resize', () => { if (cutMode() && CT.zoom === 'fit') drawCut(); });
document.addEventListener('keydown', e => {
  if (!cutMode() || e.target.closest('input,select,textarea')) return;
  if (e.key === '+' || e.key === '=') { e.preventDefault(); cutZoom(1); } else if (e.key === '-') { e.preventDefault(); cutZoom(-1); } else if (e.key === '0') { CT.zoom = 'fit'; drawCut(); }
});

/* ---- save ---- */
async function cutPdf(withArt) {
  let under = null;
  if (withArt && CT.under) under = { png: new Uint8Array(await (await new Promise(ok => CT.under.canvas.toBlob(ok, 'image/png'))).arrayBuffer()), x: CT.under.x, y: CT.under.y, w: CT.under.w, h: CT.under.h };
  let art = !withArt ? null : CT.kind === 'pdf' ? { kind: 'pdf', bytes: CT.bytes, page: CT.page } : { kind: CT.kind, bytes: CT.bytes };
  if (art && CT.srcImg && (CT.kind !== 'pdf' && CT.opt.upscale || (CT.opt.bgOn && CT.opt.bgPrint))) {   // the printed picture: upscaled and/or without its background
    const c = await printPicture(CT.kind !== 'pdf' && CT.opt.upscale ? num(CT.opt.dpi, 300) : 0);
    art = { kind: 'png', bytes: new Uint8Array(await (await new Promise(ok => c.toBlob(ok, 'image/png'))).arrayBuffer()) };
  }
  // artOnly: tell buildPdf to draw the artwork at the scaled size, centered within the full canvas page
  const AS = CT.artScale;
  const artW = AS ? AS.w : CT.W, artH = AS ? AS.h : CT.H;
  const artOffX = AS ? (CT.W - artW) / 2 : 0, artOffY = AS ? (CT.H - artH) / 2 : 0;
  const r = await C.buildPdf(PDFLib, { art, artW, artH, pageW: CT.W, pageH: CT.H, artOffX, artOffY, under, layers: CT.traced.map(t => ({ spot: t.spot, paths: t.paths })), margin: num(CT.opt.margin, 0.25), lineWidth: num(CT.opt.lw, 0.25), title: CT.name });
  return r.bytes;
}
async function cutSaveAs(withArt) {
  if (!CT.raster) return;
  try { const b = await cutPdf(withArt), base = CT.name.replace(/\.[^.]+$/, '') || 'artwork';
    saveFile(`${base}_${withArt ? 'contour' : 'cut-lines-only'}-imposed.pdf`, b); }
  catch (e) { console.error(e); toast('Could not make the PDF: ' + (e.message || e)); }
}
$('cSave').addEventListener('click', () => cutSaveAs(true));
$('cSaveLines').addEventListener('click', () => cutSaveAs(false));

/* ---- print quality: upscaling, high-quality image, image download ---- */
const MAX_PX = 7000;   // longest side of any picture this makes
function artInches() { const AS = CT.artScale; return AS ? { w: AS.w, h: AS.h } : { w: CT.W, h: CT.H }; }
// Lanczos-3 resampling of RGBA pixels (premultiplied, so transparent edges do not pick up colour)
function lanczosRGBA(src, sw, sh, dw, dh) {
  const a = 3;
  const L = x => { x = Math.abs(x); if (x < 1e-9) return 1; if (x >= a) return 0; const p = Math.PI * x; return a * Math.sin(p) * Math.sin(p / a) / (p * p); };
  const weights = (inLen, outLen) => {
    const sc = outLen / inLen, fs = Math.min(1, sc), sup = a / fs, out = new Array(outLen);
    for (let o = 0; o < outLen; o++) {
      const c = (o + 0.5) / sc, lo = Math.max(0, Math.floor(c - sup)), hi = Math.min(inLen - 1, Math.ceil(c + sup));
      const ws = new Float32Array(hi - lo + 1); let tot = 0;
      for (let i = lo; i <= hi; i++) { const w = L((i + 0.5 - c) * fs); ws[i - lo] = w; tot += w; }
      for (let k = 0; k < ws.length; k++) ws[k] /= tot || 1;
      out[o] = { lo, ws };
    }
    return out;
  };
  const wx = weights(sw, dw), wy = weights(sh, dh);
  const P = new Float32Array(sw * sh * 4);
  for (let i = 0; i < sw * sh; i++) { const p = i * 4, al = src[p + 3] / 255; P[p] = src[p] * al; P[p + 1] = src[p + 1] * al; P[p + 2] = src[p + 2] * al; P[p + 3] = src[p + 3]; }
  const T = new Float32Array(dw * sh * 4);
  for (let y = 0; y < sh; y++) for (let x = 0; x < dw; x++) {
    const { lo, ws } = wx[x], t = (y * dw + x) * 4;
    for (let k = 0; k < ws.length; k++) { const s = (y * sw + lo + k) * 4, w = ws[k]; T[t] += P[s] * w; T[t + 1] += P[s + 1] * w; T[t + 2] += P[s + 2] * w; T[t + 3] += P[s + 3] * w; }
  }
  const O = new Uint8ClampedArray(dw * dh * 4);
  for (let y = 0; y < dh; y++) {
    const { lo, ws } = wy[y];
    for (let x = 0; x < dw; x++) {
      let r = 0, g = 0, b = 0, al = 0;
      for (let k = 0; k < ws.length; k++) { const s = ((lo + k) * dw + x) * 4, w = ws[k]; r += T[s] * w; g += T[s + 1] * w; b += T[s + 2] * w; al += T[s + 3] * w; }
      al = Math.max(0, Math.min(255, al)); const f = al > 0 ? 255 / al : 0, o = (y * dw + x) * 4;
      O[o] = r * f; O[o + 1] = g * f; O[o + 2] = b * f; O[o + 3] = al;
    }
  }
  return O;
}
// the picture at print size (dpi 0 = its own size), background taken out when that is chosen for print
async function printPicture(dpi) {
  if (!CT.srcImg) throw new Error('no picture to work from');
  const im = CT.srcImg, nw = im.naturalWidth, nh = im.naturalHeight, A = artInches();
  let tw = dpi ? A.w * dpi : nw, th = dpi ? A.h * dpi : nh;
  const k = Math.min(1, MAX_PX / Math.max(tw, th)); tw = Math.max(1, Math.round(tw * k)); th = Math.max(1, Math.round(th * k));
  const sc = document.createElement('canvas'); sc.width = nw; sc.height = nh; const sx = sc.getContext('2d'); sx.drawImage(im, 0, 0);
  const sd = sx.getImageData(0, 0, nw, nh).data;
  const c = document.createElement('canvas'); c.width = tw; c.height = th; const x = c.getContext('2d');
  x.putImageData(new ImageData(tw === nw && th === nh ? sd : lanczosRGBA(sd, nw, nh, tw, th), tw, th), 0, 0);
  if (CT.opt.bgOn && CT.opt.bgPrint) {
    const d = x.getImageData(0, 0, tw, th), r = C.removeBg(d.data, tw, th, CT.bgCol, num(CT.opt.bgTol, 40), CT.opt.bgMode);
    x.putImageData(new ImageData(r.rgba, tw, th), 0, 0);
  }
  return c;
}
// one page of a PDF (the artwork, or the imposed sheet) drawn at a print resolution on white
async function pdfPageCanvas(bytes, page, dpi) {
  const doc = await pdfjsLib.getDocument({ data: bytes.slice(0), isEvalSupported: false }).promise;
  try {
    const pg = await doc.getPage(page + 1), vp1 = pg.getViewport({ scale: 1 });
    const k = Math.min(dpi / 72, MAX_PX / Math.max(vp1.width, vp1.height)), vp = pg.getViewport({ scale: k });
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: x, viewport: vp }).promise;
    return c;
  } finally { doc.destroy(); }
}
const canvasPng = c => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('the picture is too large to save')), 'image/png'));
function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name;
  a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
}
const baseName = () => CT.name.replace(/\.[^.]+$/, '') || 'artwork';

/* ---- download as image: the saved imposed PDF, rendered at the chosen resolution ---- */
if ($('cDownImg')) $('cDownImg').addEventListener('click', async () => {
  if (!CT.raster || CT.busy) return;
  const btn = $('cDownImg'); CT.busy = true; btn.disabled = true;
  try {
    const dpi = num(CT.opt.dpi, 300), bytes = await cutPdf(true), c = await pdfPageCanvas(bytes, 0, dpi);
    saveBlob(await canvasPng(c), `${baseName()}_imposed_${dpi}dpi.png`);
  } catch (e) { console.error(e); toast('Could not make the image: ' + (e.message || e)); }
  finally { CT.busy = false; btn.disabled = false; }
});

/* ---- high-quality image: the artwork alone at print resolution ---- */
if ($('cHiRes')) $('cHiRes').addEventListener('click', async () => {
  if (!CT.raster || CT.busy) return;
  const btn = $('cHiRes'), label = btn.textContent; CT.busy = true; btn.disabled = true; btn.textContent = 'Making…';
  try {
    const dpi = num(CT.opt.dpi, 300), c = CT.kind === 'pdf' ? await pdfPageCanvas(CT.bytes, CT.page, dpi) : await printPicture(dpi);
    saveBlob(await canvasPng(c), `${baseName()}_print-${dpi}dpi.png`);
    toast(`Saved at ${dpi} dpi: ${c.width} × ${c.height} px.`);
  } catch (e) { console.error(e); toast('Could not make the image: ' + (e.message || e)); }
  finally { CT.busy = false; btn.disabled = false; btn.textContent = label; }
});

/* ---- vectorize: colours split into flat areas, each area a filled shape ---- */
// k-means over a sample of the picture's colours, then every opaque pixel goes to its nearest colour
function splitColours(rgba, w, h, K) {
  const n = w * h, stride = Math.max(1, Math.floor(n / 40000)), S = [];
  for (let i = 0; i < n; i += stride) if (rgba[i * 4 + 3] >= 128) S.push(i);
  const colOf = i => [rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]];
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const labels = new Int16Array(n).fill(-1);
  if (!S.length) return { labels, cols: [] };
  // start from spread-out colours (farthest point), then refine
  let cen = [colOf(S[0])], dist = S.map(i => d2(colOf(i), cen[0]));
  while (cen.length < K) {
    let bi = 0; for (let j = 1; j < dist.length; j++) if (dist[j] > dist[bi]) bi = j;
    if (dist[bi] === 0) break;
    const c = colOf(S[bi]); cen.push(c);
    for (let j = 0; j < S.length; j++) dist[j] = Math.min(dist[j], d2(colOf(S[j]), c));
  }
  const nearest = p => { let b = 0, bd = Infinity; for (let k = 0; k < cen.length; k++) { const dd = d2(p, cen[k]); if (dd < bd) { bd = dd; b = k; } } return b; };
  for (let it = 0; it < 8; it++) {
    const acc = cen.map(() => [0, 0, 0, 0]);
    for (const i of S) { const p = colOf(i), b = nearest(p); acc[b][0] += p[0]; acc[b][1] += p[1]; acc[b][2] += p[2]; acc[b][3]++; }
    cen = cen.map((c, k) => acc[k][3] ? [acc[k][0] / acc[k][3], acc[k][1] / acc[k][3], acc[k][2] / acc[k][3]] : c);
  }
  const acc = cen.map(() => [0, 0, 0, 0]);
  for (let i = 0; i < n; i++) {
    if (rgba[i * 4 + 3] < 128) continue;
    const p = colOf(i), b = nearest(p); labels[i] = b; acc[b][0] += p[0]; acc[b][1] += p[1]; acc[b][2] += p[2]; acc[b][3]++;
  }
  return { labels, cols: acc.map(a => ({ rgb: a[3] ? [a[0] / a[3], a[1] / a[3], a[2] / a[3]] : [0, 0, 0], n: a[3] })) };
}
const svgHex = rgb => '#' + rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
function svgPathD(cmds, s) {
  const f = (x, y) => `${(x * s).toFixed(2)} ${(y * s).toFixed(2)}`;
  return cmds.map(c => c[0] === 'M' || c[0] === 'L' ? `${c[0]}${f(c[1], c[2])}`
    : c[0] === 'C' ? `C${f(c[1], c[2])} ${f(c[3], c[4])} ${f(c[5], c[6])}` : c[0] === 'Z' ? 'Z' : '').join(' ');
}
function vectorArt() {
  const R = CT.raster, A = artInches(), K = num(CT.opt.vecCol, 6), n = R.w * R.h;
  const parts = splitColours(R.rgba, R.w, R.h, K);
  // white is the paper, so it is not printed as a colour
  const order = parts.cols.map((c, k) => k).filter(k => parts.cols[k].n > 0 && Math.min(...parts.cols[k].rgb) < 240)
    .sort((a, b) => parts.cols[b].n - parts.cols[a].n);
  const s = 72, W = A.w * s, H = A.h * s, shapes = [];
  for (const k of order) {
    const mask = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (parts.labels[i] === k) mask[i] = 1;
    const res = C.trace({ mask, w: R.w, h: R.h, ppi: R.w / A.w, offset: 0, holes: true, smooth: 1, bridge: 0, minArea: 0 });
    const d = (res.paths || []).map(cmds => svgPathD(cmds, s)).filter(Boolean).join(' ');
    if (d) shapes.push(`  <path fill="${svgHex(parts.cols[k].rgb)}" fill-rule="evenodd" d="${d}"/>`);
  }
  if (!shapes.length) return null;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${A.w}in" height="${A.h}in" viewBox="0 0 ${W.toFixed(2)} ${H.toFixed(2)}">
  <title>${esc(baseName())}</title>
${shapes.join('\n')}
</svg>`;
}
if ($('cVectorize')) $('cVectorize').addEventListener('click', () => {
  if (!CT.raster || CT.kind === 'pdf' || CT.busy) return;
  const btn = $('cVectorize'); CT.busy = true; btn.disabled = true; btn.textContent = 'Vectorizing…';
  try {
    const svg = vectorArt();
    if (!svg) { toast('No shape found to vectorize. Try adjusting the background settings.'); return; }
    saveBlob(new Blob([svg], { type: 'image/svg+xml' }), `${baseName()}-vector.svg`);
    toast('SVG saved: flat colour shapes you can edit in Illustrator or Inkscape.');
  } catch (e) { console.error(e); toast('Vectorize failed: ' + (e.message || e)); }
  finally { CT.busy = false; btn.disabled = CT.kind === 'pdf'; btn.textContent = 'Vectorize'; }
});


/* ---- help ---- */
Object.assign(HELP, {
  cBg: ['Background', 'How the edge of the artwork is found. Automatic uses the see-through background of PNG pictures and transparent PDFs, otherwise everything that is not white.'],
  cTol: ['White tolerance', 'With a white background: how far from pure white a colour must be to count as artwork. Raise it if light paper texture or shadows are being traced.'],
  cSpeck: ['Ignore specks', 'Bits of artwork smaller than this area (square inches) get no cut line of their own: dust, stray dots, anti-aliasing.'],
  cMargin: ['Page margin', 'Empty space around the cut lines on the PDF page. VersaWorks adds its own crop marks for print & cut outside the page content.'],
  cLw: ['Line width', 'How thick the cut lines are drawn (points). VersaWorks cuts the centre of the line, so keep it thin: 0.25 pt is the usual choice.'],
  cBleedOn: ['Bleed past the cut', 'Carries the colours at the edge of the artwork outward past the cut line, so a slightly off cut does not show a white edge.'],
  cShowArt: ['Show artwork', 'Hide the artwork to check the cut lines on their own.'],
  cUpscale: ['Upscale for print', 'Enlarges the picture to the print resolution chosen next to the toolbar buttons, so the saved PDF stays sharp when it is printed large.'],
  cDpi: ['Print resolution', 'Pixels per inch used for the high-quality image, the image download and upscaling.'],
  cVecCol: ['Vectorize colours', 'How many flat colours the picture is split into. Each colour becomes one filled shape in the SVG.'],
  cHiRes: ['High-quality image', 'Saves the artwork alone as a PNG at the chosen print resolution.'],
  cW: ['Artwork width', 'Finished width of the artwork in inches. The height follows to keep the proportions; the cut lines follow the new size.'],
  cBgOn: ['Remove the background', 'Takes a solid or near-solid background colour out of the picture, so every item on it becomes its own shape with its own cut line (or one line around all of them). The colour is found from the picture edge, or pick it on the preview.'],
  cBgTol: ['Tolerance', 'How different from the background colour a pixel can be and still be removed. Raise it for shadows or uneven backdrops; lower it if parts of the items disappear.'],
  cBgMode: ['What to remove', 'Background around the items removes only the colour connected to the picture edge. That colour everywhere also removes it inside the items (holes, gaps between letters).'],
  cAdd: ['Add a cut line', 'Add another cut line, for example a perforated rectangle around a sticker so the backing tears off.'],
});
wireHelp($('cutApp'));

/* ---- background removal ---- */
function paintBg() {
  const on = !!CT.opt.bgOn; $('cBgBox').classList.toggle('hide', !on);
  const c = CT.bgCol; $('cBgSw').style.background = c ? `rgb(${c.join(',')})` : 'transparent'; $('cBgHex').textContent = c ? '#' + c.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase() : 'automatic';
  $('cBgPrint').disabled = CT.kind === 'pdf'; $('cBgPdf').classList.toggle('hide', CT.kind !== 'pdf');
  $('cBgPick').setAttribute('aria-pressed', CT.picking); $('cBgPick').textContent = CT.picking ? 'Click the background…' : '⌖ Pick from preview';
  $('cBgNote').textContent = on && CT.raster0 ? `${Math.round((CT.removed || 0) * 100)}% of the picture removed` : '';
}
for (const [id, key, kind] of [['cBgOn', 'bgOn', 'chk'], ['cBgTol', 'bgTol', 'num'], ['cBgMode', 'bgMode'], ['cBgPrint', 'bgPrint', 'chk']]) {
  const el = $(id); if (kind === 'chk') el.checked = !!CT.opt[key]; else el.value = CT.opt[key];
  el.addEventListener(kind === 'num' ? 'input' : 'change', () => { CT.opt[key] = kind === 'chk' ? el.checked : kind === 'num' ? num(el.value, CT.opt[key]) : el.value; cutSave();
    if (key === 'bgPrint') return paintBg(); clearTimeout(CT.bgT); CT.bgT = setTimeout(() => { applyBg(); cutSchedule(0); }, kind === 'num' ? 200 : 0); });
}
$('cBgAuto').addEventListener('click', () => { CT.bgCol = null; applyBg(); cutSchedule(0); });
$('cBgPick').addEventListener('click', () => { CT.picking = !CT.picking; if (CT.picking) setDraw(-1, true); paintBg(); drawCut(); });
// free-hand drawing and colour picking on the preview
function setDraw(i, quiet) {
  CT.drawL = i; if (i >= 0 && CT.sel) { CT.sel = null; CT.editing = false; } paintSel();
  if (i >= 0) { CT.picking = false; paintBg(); if (!quiet) toast('Drag on the preview to draw a cut line. Press Esc or Done drawing when finished.'); }
  paintLayers(); drawCut();
}
function viewPt(e) { const r = $('cCan').getBoundingClientRect(), V = CT.view; return [(e.clientX - r.left) / V.s - V.ox, (e.clientY - r.top) / V.s - V.oy]; }
$('cCan').addEventListener('pointerdown', e => {
  if (e.button || !CT.raster || !CT.view) return;
  if (CT.picking) { const [u, v] = viewPt(e), R = CT.raster0, px = Math.floor(u / CT.W * R.w), py = Math.floor(v / CT.H * R.h);
    if (px >= 0 && py >= 0 && px < R.w && py < R.h) { const p = (py * R.w + px) * 4; CT.bgCol = [R.rgba[p], R.rgba[p + 1], R.rgba[p + 2]]; }
    CT.picking = false; applyBg(); cutSchedule(0); return; }
  if (CT.drawL < 0) {   // edit points, or pick a line
    const pts = CT.editing && editPts(false);
    if (pts) { const k = nearNode(e, pts); if (k >= 0) { e.stopPropagation(); e.preventDefault(); CT.node = k; CT.dragNode = true; $('cCan').setPointerCapture(e.pointerId); drawCut(); return; } }
    const h = hitPath(e); if (h) { e.stopPropagation(); if (!CT.sel || h.li !== CT.sel.li || h.k !== CT.sel.k || h.i !== CT.sel.i) selectPath(h); else drawCut(); }
    else if (CT.sel && !CT.editing) selectPath(null);
    return;
  }
  e.preventDefault(); $('cCan').setPointerCapture(e.pointerId); CT.stroke = [viewPt(e)];
});
$('cCan').addEventListener('pointermove', e => {
  if (CT.dragNode) { const pts = editPts(false), [u, v] = viewPt(e); if (pts && pts[CT.node]) { pts[CT.node] = [u / CT.W, v / CT.H]; cutRun(); } return; }
  if (!CT.stroke) return; const p = viewPt(e), q = CT.stroke[CT.stroke.length - 1];
  if (Math.hypot(p[0] - q[0], p[1] - q[1]) * CT.view.s >= 2) { CT.stroke.push(p); drawCut(); }
});
$('cCan').addEventListener('pointerup', () => {
  if (CT.dragNode) { CT.dragNode = false; return; }
  const st = CT.stroke; CT.stroke = null; if (!st) return;
  const l = CT.layers[CT.drawL];
  if (l && st.length >= 3) { l.free.push(st.map(([u, v]) => [u / CT.W, v / CT.H])); paintLayers(); cutSchedule(0); } else drawCut();
});
document.addEventListener('keydown', e => {
  if (!cutMode() || e.target.closest('input,select,textarea')) return;
  if (e.key === 'Escape' && (CT.drawL >= 0 || CT.picking)) { CT.picking = false; paintBg(); setDraw(-1, true); return; }
  if (e.key === 'Escape' && CT.sel) { selectPath(null); return; }
  if ((e.key === 'Delete' || e.key === 'Backspace') && CT.sel) { e.preventDefault(); if (CT.editing && CT.node >= 0) delNode(); else delSel(); }
});
/* ---- picking, deleting and editing single cut lines ---- */
const flat = new WeakMap();
function flatten(cmds) {   // a path as points (inches)
  if (flat.has(cmds)) return flat.get(cmds);
  const out = []; let cx = 0, cy = 0, sx = 0, sy = 0;
  for (const c of cmds) {
    if (c[0] === 'M') { cx = sx = c[1]; cy = sy = c[2]; out.push([cx, cy]); }
    else if (c[0] === 'L') { cx = c[1]; cy = c[2]; out.push([cx, cy]); }
    else if (c[0] === 'C') { for (let i = 1; i <= 8; i++) { const t = i / 8, u = 1 - t; out.push([u * u * u * cx + 3 * u * u * t * c[1] + 3 * u * t * t * c[3] + t * t * t * c[5], u * u * u * cy + 3 * u * u * t * c[2] + 3 * u * t * t * c[4] + t * t * t * c[6]]); } cx = c[5]; cy = c[6]; }
    else if (c[0] === 'Z') { out.push([sx, sy]); out.closed = true; }
  }
  flat.set(cmds, out); return out;
}
const segD = (px, py, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / L)) : 0; return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy); };
function hitPath(e) {
  const [u, v] = viewPt(e), tol = 7 / CT.view.s; let best = null;
  CT.traced.forEach((t, li) => t.paths.forEach((p, pi) => { const f = flatten(p);
    for (let i = 1; i < f.length; i++) { const d = segD(u, v, f[i - 1], f[i]); if (d < tol && (!best || d < best.d)) best = { d, li, pi, ...t.src[pi] }; } }));
  return best;
}
function selPath() {
  const S = CT.sel; if (!S) return null; const t = CT.traced[S.li]; if (!t) return null;
  const pi = t.src.findIndex(x => x.k === S.k && x.i === S.i); return pi < 0 ? null : { cmds: t.paths[pi], pi };
}
function selectPath(h) {
  CT.sel = h ? { li: h.li, k: h.k, i: h.i } : null; CT.editing = false; CT.node = -1;
  if (h && h.li !== CT.selL) { CT.selL = h.li; paintLayers(); const c = $('cLayers').querySelector('.clayer.sel'); if (c) c.scrollIntoView({ block: 'nearest' }); }
  paintSel(); drawCut();
}
// the points of the selected line, turning a traced or drawn shape into editable points the first time
function editPts(make) {
  const S = CT.sel; if (!S) return null; const l = CT.layers[S.li]; if (!l) return null;
  if (S.k === 'free') return l.free[S.i] || null;
  if (S.k === 'custom') return l.edits.custom[S.i] || null;
  if (!make) return null;
  const sp = selPath(); if (!sp) return null;
  let f = flatten(sp.cmds).slice(); if (f.length > 2 && Math.hypot(f[0][0] - f[f.length - 1][0], f[0][1] - f[f.length - 1][1]) < 1e-6) f.pop();
  const pts = C.simplifyClosed(f, 0.012).map(([x, y]) => [x / CT.W, y / CT.H]);
  l.edits.hidden.push(S.i); l.edits.custom.push(pts); CT.sel = { li: S.li, k: 'custom', i: l.edits.custom.length - 1 };
  return pts;
}
function nearNode(e, pts) { const [u, v] = viewPt(e), tol = 8 / CT.view.s; let k = -1, bd = tol;
  pts.forEach(([a, b], i) => { const d = Math.hypot(a * CT.W - u, b * CT.H - v); if (d < bd) { bd = d; k = i; } }); return k; }
function delSel() {
  const S = CT.sel; if (!S) return; const l = CT.layers[S.li];
  if (S.k === 'auto') l.edits.hidden.push(S.i); else if (S.k === 'custom') l.edits.custom.splice(S.i, 1); else l.free.splice(S.i, 1);
  CT.sel = null; CT.editing = false; paintSel(); paintLayers(); cutRun(); toast('Cut line deleted · Undo my edits on the cut line brings it back');
}
function delNode() { const pts = editPts(false); if (!pts || pts.length <= 3) { toast('A line needs at least 3 points'); return; } pts.splice(CT.node, 1); CT.node = -1; cutRun(); }
function paintSel() {
  const S = CT.sel; $('cSelBar').classList.toggle('hide', !S); $('cHint').classList.toggle('hide', !!S || !CT.raster || CT.drawL >= 0);
  if (!S) return;
  $('cSelLab').textContent = `Cut line ${S.li + 1} · ${CT.layers[S.li].spot}`;
  $('cSelEdit').textContent = CT.editing ? '✓ Done editing' : '✎ Edit points'; $('cSelEdit').setAttribute('aria-pressed', CT.editing);
  $('cSelTip').textContent = CT.editing ? 'Drag a point to move it · double-click the line to add one · Delete removes the chosen point' : '';
}
$('cSelEdit').addEventListener('click', () => { if (CT.editing) { CT.editing = false; CT.node = -1; } else { if (!editPts(true)) return; CT.editing = true; cutRun(); paintLayers(); } paintSel(); drawCut(); });
$('cSelDel').addEventListener('click', delSel);
$('cSelX').addEventListener('click', () => selectPath(null));
$('cCan').addEventListener('dblclick', e => {   // add a point where you double-click the line
  const pts = CT.editing && editPts(false); if (!pts) return; const [u, v] = viewPt(e), P = pts.map(([a, b]) => [a * CT.W, b * CT.H]);
  let bi = -1, bd = 10 / CT.view.s; for (let i = 0; i < P.length; i++) { const d = segD(u, v, P[i], P[(i + 1) % P.length]); if (d < bd) { bd = d; bi = i; } }
  if (bi >= 0) { pts.splice(bi + 1, 0, [u / CT.W, v / CT.H]); CT.node = bi + 1; cutRun(); }
});

/* ---- start ---- */
paintLayers(); paintCut(); paintStats(); paintBg(); paintSel(); drawCut();
if (MODE === 'contour') setCutMode(true);
window.__cut = { CT, editPts };   // for the automated tests
