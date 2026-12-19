/* Imposition Tool — Contour (cut lines for Roland VersaWorks)
   Traces artwork into cut paths and writes a PDF whose cut lines are stroked in the
   spot colours VersaWorks reads as cut lines: "CutContour" and "PerfCutContour". */
(function (root) {
'use strict';
const INF = 1e20;

/* ---------- masks ---------- */
// which pixels are artwork: see-through pictures by their alpha, others by "not white"
function maskFrom(rgba, w, h, o) {
  o = o || {}; const n = w * h, m = new Uint8Array(n);
  let mode = o.mode || 'auto';
  if (mode === 'auto') { let clear = 0; for (let i = 3; i < rgba.length; i += 4) if (rgba[i] < 250) clear++; mode = clear > n * 0.005 ? 'alpha' : 'white'; }
  const tol = Math.max(1, Math.min(250, o.tolerance == null ? 24 : o.tolerance));
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const a = rgba[p + 3];
    if (mode === 'alpha') m[i] = a >= 128 ? 1 : 0;
    else { if (a < 128) { m[i] = 0; continue; }   // white-mode: see-through also counts as background
      const lo = Math.min(rgba[p], rgba[p + 1], rgba[p + 2]); m[i] = 255 - lo > tol ? 1 : 0; }
  }
  m.mode = mode; return m;
}
// fill everything the outside cannot reach (holes inside letters, rings…)
function fillHoles(m, w, h) {
  const out = new Uint8Array(w * h), q = new Int32Array(w * h); let qh = 0, qt = 0;
  const push = i => { if (!m[i] && !out[i]) { out[i] = 1; q[qt++] = i; } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (qh < qt) { const i = q[qh++], x = i % w, y = (i / w) | 0;
    if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (y > 0) push(i - w); if (y < h - 1) push(i + w); }
  const r = new Uint8Array(w * h); for (let i = 0; i < r.length; i++) r[i] = out[i] ? 0 : 1; return r;
}
// drop specks of artwork smaller than minPx pixels (dust, stray anti-aliasing)
function removeSpecks(m, w, h, minPx) {
  if (!(minPx > 1)) return m;
  const r = m.slice(), lab = new Int32Array(w * h), q = new Int32Array(w * h);
  let id = 0;
  for (let s = 0; s < r.length; s++) {
    if (!r[s] || lab[s]) continue; id++; let qh = 0, qt = 0; q[qt++] = s; lab[s] = id;
    while (qh < qt) { const i = q[qh++], x = i % w, y = (i / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const k = Y * w + X; if (r[k] && !lab[k]) { lab[k] = id; q[qt++] = k; } } }
    if (qt < minPx) for (let j = 0; j < qt; j++) r[q[j]] = 0;
  }
  return r;
}
// put a mask in a bigger frame of background
function pad(m, w, h, p) {
  const W = w + 2 * p, H = h + 2 * p, r = new Uint8Array(W * H);
  for (let y = 0; y < h; y++) r.set(m.subarray(y * w, y * w + w), (y + p) * W + p);
  return { m: r, w: W, h: H };
}

/* ---------- exact Euclidean distance transform (Felzenszwalb & Huttenlocher) ---------- */
function edt1(f, n, d, v, z) {
  let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = s; z[k + 1] = INF;
  }
  k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const dq = q - v[k]; d[q] = dq * dq + f[v[k]]; }
}
// distance (in pixels) from every pixel to the nearest pixel where target(m[i]) is true
function dist(m, w, h, want) {
  const g = new Float64Array(w * h); for (let i = 0; i < g.length; i++) g[i] = (m[i] ? 1 : 0) === want ? 0 : INF;
  const N = Math.max(w, h), f = new Float64Array(N), d = new Float64Array(N), v = new Int32Array(N), z = new Float64Array(N + 1);
  for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = g[y * w + x]; edt1(f, h, d, v, z); for (let y = 0; y < h; y++) g[y * w + x] = d[y]; }
  for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = g[y * w + x]; edt1(f, w, d, v, z); for (let x = 0; x < w; x++) g[y * w + x] = Math.sqrt(d[x]); }
  return g;
}
// close gaps: grow by r, shrink back by r (letters a short way apart become one shape)
function bridge(m, w, h, r) {
  if (!(r > 0.5)) return m;
  const dOut = dist(m, w, h, 1), grown = new Uint8Array(w * h); for (let i = 0; i < grown.length; i++) grown[i] = dOut[i] <= r ? 1 : 0;
  const dIn = dist(grown, w, h, 0), r2 = new Uint8Array(w * h); for (let i = 0; i < r2.length; i++) r2[i] = dIn[i] > r ? 1 : 0;
  for (let i = 0; i < r2.length; i++) r2[i] |= m[i];
  return r2;
}
// signed field: > 0 inside the shape grown by r pixels (negative r shrinks it)
function field(m, w, h, r) {
  const dOut = dist(m, w, h, 1), dIn = dist(m, w, h, 0), g = new Float64Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = (m[i] ? dIn[i] - 0.5 : -(dOut[i] - 0.5)) + r;
  return g;
}

/* ---------- marching squares: the 0-level of a field as closed loops ---------- */
function march(g, w, h) {
  // corner values sit at pixel centres; cells sit between them
  const W = w - 1, H = h - 1; if (W < 1 || H < 1) return [];
  const nE = 2 * w * h, link = new Int32Array(nE * 2).fill(-1), px = new Float64Array(nE), py = new Float64Array(nE);
  const hk = (x, y) => y * w + x, vk = (x, y) => w * h + y * w + x;   // edge (x,y)-(x+1,y) and (x,y)-(x,y+1)
  const pt = (k, x0, y0, x1, y1, a, b) => { const t = a / (a - b); px[k] = x0 + (x1 - x0) * t + 0.5; py[k] = y0 + (y1 - y0) * t + 0.5; };
  const seg = (k1, k2) => { link[2 * k1 + (link[2 * k1] < 0 ? 0 : 1)] = k2; link[2 * k2 + (link[2 * k2] < 0 ? 0 : 1)] = k1; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const a = g[y * w + x], b = g[y * w + x + 1], c = g[(y + 1) * w + x + 1], d = g[(y + 1) * w + x];
    const ca = (a > 0 ? 8 : 0) | (b > 0 ? 4 : 0) | (c > 0 ? 2 : 0) | (d > 0 ? 1 : 0);
    if (ca === 0 || ca === 15) continue;
    const T = hk(x, y), B = hk(x, y + 1), L = vk(x, y), R = vk(x + 1, y);
    if ((a > 0) !== (b > 0)) pt(T, x, y, x + 1, y, a, b);
    if ((d > 0) !== (c > 0)) pt(B, x, y + 1, x + 1, y + 1, d, c);
    if ((a > 0) !== (d > 0)) pt(L, x, y, x, y + 1, a, d);
    if ((b > 0) !== (c > 0)) pt(R, x + 1, y, x + 1, y + 1, b, c);
    switch (ca) {
      case 1: case 14: seg(L, B); break;
      case 2: case 13: seg(B, R); break;
      case 3: case 12: seg(L, R); break;
      case 4: case 11: seg(T, R); break;
      case 6: case 9: seg(T, B); break;
      case 7: case 8: seg(L, T); break;
      case 5: case 10: { const ctr = (a + b + c + d) / 4 > 0;
        // a,c inside (10) or b,d inside (5): the centre decides whether the two corners join
        if (ca === 10) { if (ctr) { seg(L, B); seg(T, R); } else { seg(L, T); seg(B, R); } }
        else { if (ctr) { seg(L, T); seg(B, R); } else { seg(L, B); seg(T, R); } } break; }
    }
  }
  const seen = new Uint8Array(nE), loops = [];
  for (let s = 0; s < nE; s++) {
    if (seen[s] || link[2 * s] < 0) continue;
    const loop = []; let prev = -1, k = s;
    while (k >= 0 && !seen[k]) { seen[k] = 1; loop.push([px[k], py[k]]); const n0 = link[2 * k], n1 = link[2 * k + 1]; const nx = n0 !== prev ? n0 : n1; prev = k; k = nx; }
    if (loop.length >= 3) loops.push(loop);
  }
  return loops;
}

/* ---------- path tidy-up ---------- */
function area(p) { let s = 0; for (let i = 0, n = p.length; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; }
function dp(pts, tol) {   // Douglas–Peucker on an open run
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1; const st = [[0, pts.length - 1]], t2 = tol * tol;
  while (st.length) { const [i, j] = st.pop(); const [ax, ay] = pts[i], [bx, by] = pts[j], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    let best = -1, bi = -1;
    for (let k = i + 1; k < j; k++) { const [x, y] = pts[k]; let d;
      if (L === 0) d = (x - ax) ** 2 + (y - ay) ** 2; else { const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)); d = (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2; }
      if (d > best) { best = d; bi = k; } }
    if (best > t2) { keep[bi] = 1; st.push([i, bi], [bi, j]); } }
  return pts.filter((_, k) => keep[k]);
}
function simplifyClosed(p, tol) {
  if (p.length < 8) return p.slice();
  let far = 0, fd = -1; for (let i = 1; i < p.length; i++) { const d = (p[i][0] - p[0][0]) ** 2 + (p[i][1] - p[0][1]) ** 2; if (d > fd) { fd = d; far = i; } }
  const a = dp(p.slice(0, far + 1), tol), b = dp(p.slice(far).concat([p[0]]), tol);
  const r = a.concat(b.slice(1, -1)); return r.length >= 3 ? r : p.slice();
}
// closed polygon → path commands; smooth > 0 rounds it with Catmull-Rom curves
function toCmds(p, smooth) {
  const n = p.length, c = [['M', p[0][0], p[0][1]]];
  if (!(smooth > 0)) { for (let i = 1; i < n; i++) c.push(['L', p[i][0], p[i][1]]); c.push(['Z']); return c; }
  // tangent at each point along its neighbours; handles a third of the segment, so curves never overshoot. Sharp turns stay corners.
  const tan = p.map((q, i) => { const a = p[(i - 1 + n) % n], b = p[(i + 1) % n];
    const ux = q[0] - a[0], uy = q[1] - a[1], vx = b[0] - q[0], vy = b[1] - q[1], lu = Math.hypot(ux, uy) || 1, lv = Math.hypot(vx, vy) || 1;
    const cos = (ux * vx + uy * vy) / lu / lv; if (cos < 0.6) return null;   // turn sharper than ~53°: a corner
    const tx = ux / lu + vx / lv, ty = uy / lu + vy / lv, l = Math.hypot(tx, ty) || 1; return [tx / l, ty / l]; });
  const k = Math.min(1, smooth) / 3;
  for (let i = 0; i < n; i++) {
    const p0 = p[(i - 1 + n) % n], p1 = p[i], p2 = p[(i + 1) % n], p3 = p[(i + 2) % n], t1 = tan[i], t2 = tan[(i + 1) % n];
    const s1 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), d1 = Math.min(s1, Math.hypot(p1[0] - p0[0], p1[1] - p0[1])) * k, d2 = Math.min(s1, Math.hypot(p3[0] - p2[0], p3[1] - p2[1])) * k;
    const c1 = t1 ? [p1[0] + t1[0] * d1, p1[1] + t1[1] * d1] : p1, c2 = t2 ? [p2[0] - t2[0] * d2, p2[1] - t2[1] * d2] : p2;
    if (!t1 && !t2) c.push(['L', p2[0], p2[1]]); else c.push(['C', c1[0], c1[1], c2[0], c2[1], p2[0], p2[1]]);
  }
  c.push(['Z']); return c;
}

/* ---------- trace: raster → cut paths (inches, origin top-left of the artwork) ---------- */
// o: { mask (Uint8Array w*h), w, h, ppi, offset (in, + outside), holes, smooth (0-1), bridge (in), minArea (sq in) }
function trace(o) {
  const ppi = o.ppi, r = (o.offset || 0) * ppi, br = Math.max(0, (o.bridge || 0) * ppi);
  const p = Math.ceil(Math.max(0, r) + br) + 3;
  let m = o.mask;
  if (o.minArea > 0) m = removeSpecks(m, o.w, o.h, o.minArea * ppi * ppi);
  let P = pad(m, o.w, o.h, p);
  if (br > 0.5) P.m = bridge(P.m, P.w, P.h, br);
  if (!o.holes) P.m = fillHoles(P.m, P.w, P.h);
  const g = field(P.m, P.w, P.h, r);
  let loops = march(g, P.w, P.h);
  const tol = 0.45 + (o.smooth || 0) * 1.2, minA = Math.max(4, (o.minArea || 0) * ppi * ppi * 0.5);
  const res = [];
  for (const l of loops) {
    const a = area(l); if (Math.abs(a) < minA) continue;
    let s = simplifyClosed(l, tol).map(([x, y]) => [(x - p) / ppi, (y - p) / ppi]);
    if (s.length < 3) continue;
    res.push({ cmds: toCmds(s, o.smooth > 0 ? 1 : 0), area: Math.abs(a) / ppi / ppi });
  }
  return { paths: res.map(x => x.cmds), pad: p, field: g, fw: P.w, fh: P.h };
}

/* ---------- simple shapes (inches) ---------- */
function rectCmds(x, y, w, h, r) {
  r = Math.max(0, Math.min(r || 0, w / 2, h / 2));
  if (!r) return [['M', x, y], ['L', x + w, y], ['L', x + w, y + h], ['L', x, y + h], ['Z']];
  const k = r * 0.5522847498;
  return [['M', x + r, y], ['L', x + w - r, y], ['C', x + w - r + k, y, x + w, y + r - k, x + w, y + r], ['L', x + w, y + h - r],
    ['C', x + w, y + h - r + k, x + w - r + k, y + h, x + w - r, y + h], ['L', x + r, y + h], ['C', x + r - k, y + h, x, y + h - r + k, x, y + h - r],
    ['L', x, y + r], ['C', x, y + r - k, x + r - k, y, x + r, y], ['Z']];
}
function ellipseCmds(x, y, w, h) {
  const rx = w / 2, ry = h / 2, cx = x + rx, cy = y + ry, kx = rx * 0.5522847498, ky = ry * 0.5522847498;
  return [['M', cx + rx, cy], ['C', cx + rx, cy + ky, cx + kx, cy + ry, cx, cy + ry], ['C', cx - kx, cy + ry, cx - rx, cy + ky, cx - rx, cy],
    ['C', cx - rx, cy - ky, cx - kx, cy - ry, cx, cy - ry], ['C', cx + kx, cy - ry, cx + rx, cy - ky, cx + rx, cy], ['Z']];
}

/* ---------- measuring ---------- */
function bounds(paths) {   // of the drawn line (curves sampled)
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const add = (x, y) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
  for (const p of paths) { let cx = 0, cy = 0;
    for (const c of p) {
      if (c[0] === 'C') { for (let i = 1; i <= 8; i++) { const t = i / 8, u = 1 - t;
          add(u * u * u * cx + 3 * u * u * t * c[1] + 3 * u * t * t * c[3] + t * t * t * c[5], u * u * u * cy + 3 * u * u * t * c[2] + 3 * u * t * t * c[4] + t * t * t * c[6]); }
        cx = c[5]; cy = c[6]; }
      else if (c[0] !== 'Z') { cx = c[1]; cy = c[2]; add(cx, cy); } } }
  return x0 === Infinity ? null : { x0, y0, x1, y1 };
}
function length(paths) {
  let L = 0;
  for (const p of paths) { let cx = 0, cy = 0, sx = 0, sy = 0;
    for (const c of p) {
      if (c[0] === 'M') { cx = sx = c[1]; cy = sy = c[2]; }
      else if (c[0] === 'L') { L += Math.hypot(c[1] - cx, c[2] - cy); cx = c[1]; cy = c[2]; }
      else if (c[0] === 'C') { let px = cx, py = cy; for (let i = 1; i <= 12; i++) { const t = i / 12, u = 1 - t;
          const x = u * u * u * cx + 3 * u * u * t * c[1] + 3 * u * t * t * c[3] + t * t * t * c[5], y = u * u * u * cy + 3 * u * u * t * c[2] + 3 * u * t * t * c[4] + t * t * t * c[6];
          L += Math.hypot(x - px, y - py); px = x; py = y; } cx = c[5]; cy = c[6]; }
      else if (c[0] === 'Z') { L += Math.hypot(sx - cx, sy - cy); cx = sx; cy = sy; }
    } }
  return L;
}
// grow artwork colours outward into the see-through area (bleed past the cut), up to n pixels
function bleed(rgba, mask, w, h, n) {
  const out = new Uint8ClampedArray(rgba.length), lv = new Int32Array(w * h).fill(-1), q = new Int32Array(w * h); let qh = 0, qt = 0;
  for (let i = 0; i < w * h; i++) if (mask[i]) { lv[i] = 0; q[qt++] = i; const p = i * 4; out[p] = rgba[p]; out[p + 1] = rgba[p + 1]; out[p + 2] = rgba[p + 2]; out[p + 3] = 255; }
  while (qh < qt) { const i = q[qh++]; if (lv[i] >= n) continue; const x = i % w, y = (i / w) | 0, s = i * 4;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const k = Y * w + X; if (lv[k] >= 0) continue; lv[k] = lv[i] + 1; const d = k * 4; out[d] = out[s]; out[d + 1] = out[s + 1]; out[d + 2] = out[s + 2]; out[d + 3] = 255; q[qt++] = k; } }
  return out;
}

/* ---------- the PDF ---------- */
const SPOTS = { CutContour: [0, 1, 0, 0], PerfCutContour: [0, 0, 0, 0.5] };   // magenta and gray, as in the Roland VersaWorks swatches
const f = v => (Math.round(v * 1000) / 1000).toString();
/* o: {
     art: { kind: 'pdf', bytes, page (0-based) } | { kind: 'png'|'jpg', bytes } | null,
     artW, artH (inches): printed artwork dimensions,
     pageW, pageH (inches, optional): full canvas/page size (defaults to artW/artH),
     artOffX, artOffY (inches, optional): artwork offset within the page (default 0,0 — centered when artOnly mode),
     under: { png, x, y, w, h } (inches, artwork-relative; optional bleed underlay),
     layers: [{ spot: 'CutContour'|'PerfCutContour', paths: [cmds…] }] (inches, page-relative, y down),
     margin (inches), lineWidth (pt), title } */
async function buildPdf(L, o) {
  const IN = 72, N = n => L.PDFName.of(n);
  const all = o.layers.flatMap(l => l.paths), b = bounds(all) || { x0: 0, y0: 0, x1: 0, y1: 0 };
  const m = o.margin == null ? 0.25 : o.margin;
  const pgW = o.pageW || o.artW, pgH = o.pageH || o.artH;   // full canvas/page size
  const artOX = o.artOffX || 0, artOY = o.artOffY || 0;     // artwork offset within page
  let x0 = Math.min(0, b.x0), y0 = Math.min(0, b.y0), x1 = Math.max(pgW, b.x1), y1 = Math.max(pgH, b.y1);
  if (o.under) { x0 = Math.min(x0, o.under.x); y0 = Math.min(y0, o.under.y); x1 = Math.max(x1, o.under.x + o.under.w); y1 = Math.max(y1, o.under.y + o.under.h); }
  const PW = (x1 - x0 + 2 * m) * IN, PH = (y1 - y0 + 2 * m) * IN;
  const ox = (m - x0) * IN, oyTop = (m - y0) * IN;   // artwork top-left on the page, from the top
  const X = x => f(ox + x * IN), Y = y => f(PH - oyTop - y * IN);
  const doc = await L.PDFDocument.create(), ctx = doc.context;
  doc.setTitle(o.title || 'Cut contour'); doc.setCreator('Imposition Tool'); doc.setProducer('Imposition Tool');
  const page = doc.addPage([PW, PH]);
  const xo = {}, cs = {}, props = {}, ocgs = [];
  let s = '';
  const ocg = name => { const r = ctx.register(ctx.obj({ Type: 'OCG', Name: L.PDFString.of(name) })); ocgs.push(r); const k = 'OC' + ocgs.length; props[k] = r; return k; };
  // artwork layer
  if (o.art || o.under) {
    s += `/OC /${ocg('Artwork')} BDC\n`;
    if (o.under) { const im = await doc.embedPng(o.under.png); xo.Bl = im.ref;
      s += `q ${f(o.under.w * IN)} 0 0 ${f(o.under.h * IN)} ${X(o.under.x)} ${Y(o.under.y + o.under.h)} cm /Bl Do Q\n`; }
    if (o.art && o.art.kind === 'pdf') {
      const src = await L.PDFDocument.load(o.art.bytes, { ignoreEncryption: true, updateMetadata: false });
      const sp = src.getPage(o.art.page || 0), cb = sp.getCropBox(), rot = ((sp.getRotation().angle % 360) + 360) % 360;
      const ep = await doc.embedPage(sp, { left: cb.x, bottom: cb.y, right: cb.x + cb.width, top: cb.y + cb.height }); xo.Art = ep.ref;
      const W = o.artW * IN, H = o.artH * IN, bx = ox + artOX * IN, by = PH - oyTop - artOY * IN - H;   // visual box on the page (with artOnly offset)
      const side = rot % 180 ? [H / ep.width, W / ep.height] : [W / ep.width, H / ep.height], sx = side[0], sy = side[1];
      let mtx;
      if (rot === 90) mtx = [0, -sy, sx, 0, bx, by + H];
      else if (rot === 180) mtx = [-sx, 0, 0, -sy, bx + W, by + H];
      else if (rot === 270) mtx = [0, sy, -sx, 0, bx + W, by];
      else mtx = [sx, 0, 0, sy, bx, by];
      s += `q ${mtx.map(f).join(' ')} cm /Art Do Q\n`;
    } else if (o.art) {
      const im = o.art.kind === 'jpg' ? await doc.embedJpg(o.art.bytes) : await doc.embedPng(o.art.bytes); xo.Art = im.ref;
      // artOX/artOY: offset of artwork within the page (artOnly mode); X()/Y() already accounts for ox/oyTop
      s += `q ${f(o.artW * IN)} 0 0 ${f(o.artH * IN)} ${X(artOX)} ${Y(artOY + o.artH)} cm /Art Do Q\n`;
    }
    s += 'EMC\n';
  }
  // cut layers: stroke only, spot colour named exactly as VersaWorks expects
  const lw = f(o.lineWidth || 0.25);
  const bySpot = {};
  for (const l of o.layers) { if (!l.paths.length) continue; (bySpot[l.spot] = bySpot[l.spot] || []).push(...l.paths); }
  for (const spot of Object.keys(bySpot)) {
    const tint = SPOTS[spot] || [0, 1, 0, 0];
    const fn = ctx.register(ctx.obj({ FunctionType: 2, Domain: [0, 1], C0: [0, 0, 0, 0], C1: tint, N: 1 }));
    const key = 'CS' + (Object.keys(cs).length + 1);
    cs[key] = ctx.register(ctx.obj([N('Separation'), N(spot), N('DeviceCMYK'), fn]));
    s += `/OC /${ocg(spot)} BDC\nq /${key} CS 1 SCN ${lw} w 0 J 0 j [] 0 d\n`;
    for (const p of bySpot[spot]) {
      for (const c of p) {
        if (c[0] === 'M') s += `${X(c[1])} ${Y(c[2])} m\n`;
        else if (c[0] === 'L') s += `${X(c[1])} ${Y(c[2])} l\n`;
        else if (c[0] === 'C') s += `${X(c[1])} ${Y(c[2])} ${X(c[3])} ${Y(c[4])} ${X(c[5])} ${Y(c[6])} c\n`;
        else if (c[0] === 'Z') s += 'h\n';
      }
      s += 'S\n';
    }
    s += 'Q\nEMC\n';
  }
  const res = { ProcSet: [N('PDF'), N('ImageC')] };
  const toDict = obj => { const d = ctx.obj({}); for (const k of Object.keys(obj)) d.set(N(k), obj[k]); return d; };
  const R = ctx.obj(res);
  if (Object.keys(xo).length) R.set(N('XObject'), toDict(xo));
  if (Object.keys(cs).length) R.set(N('ColorSpace'), toDict(cs));
  if (Object.keys(props).length) R.set(N('Properties'), toDict(props));
  page.node.set(N('Resources'), R);
  page.node.set(N('Contents'), ctx.register(ctx.flateStream(s)));
  if (o.art) { const tb = [ox, PH - oyTop - pgH * IN, ox + pgW * IN, PH - oyTop].map(v => Math.round(v * 1000) / 1000);
    page.node.set(N('TrimBox'), ctx.obj(tb)); }
  if (ocgs.length) doc.catalog.set(N('OCProperties'), ctx.obj({ OCGs: ocgs, D: { Name: L.PDFString.of('Layers'), Order: ocgs, ON: ocgs, OFF: [] } }));
  const bytes = await doc.save({ useObjectStreams: false });   // no object streams: readable as PDF 1.4
  if (bytes[5] === 0x31 && bytes[6] === 0x2e && bytes[7] === 0x37) bytes[7] = 0x34;   // %PDF-1.7 → %PDF-1.4, the version VersaWorks recommends
  return { bytes, pageW: PW / IN, pageH: PH / IN, artX: ox / IN, artY: oyTop / IN };
}

/* ---------- background removal ---------- */
// the background colour: the most common colour around the picture's edge
function edgeColour(rgba, w, h) {
  const bins = new Map(), add = i => { const p = i * 4; if (rgba[p + 3] < 128) return; const k = (rgba[p] >> 4) << 8 | (rgba[p + 1] >> 4) << 4 | rgba[p + 2] >> 4;
    const b = bins.get(k) || [0, 0, 0, 0]; b[0] += rgba[p]; b[1] += rgba[p + 1]; b[2] += rgba[p + 2]; b[3]++; bins.set(k, b); };
  for (let x = 0; x < w; x++) { add(x); add((h - 1) * w + x); } for (let y = 1; y < h - 1; y++) { add(y * w); add(y * w + w - 1); }
  let best = null; for (const b of bins.values()) if (!best || b[3] > best[3]) best = b;
  return best ? [best[0] / best[3], best[1] / best[3], best[2] / best[3]].map(Math.round) : [255, 255, 255];
}
// make the background see-through. mode 'edges': only background connected to the picture's edge; 'all': that colour everywhere
function removeBg(rgba, w, h, col, tol, mode) {
  const n = w * h, d = new Float32Array(n), [R, G, B] = col;
  for (let i = 0, p = 0; i < n; i++, p += 4) d[i] = rgba[p + 3] < 8 ? 0 : Math.sqrt(((rgba[p] - R) ** 2 + (rgba[p + 1] - G) ** 2 + (rgba[p + 2] - B) ** 2) / 3);
  const gone = new Uint8Array(n);
  if (mode === 'all') { for (let i = 0; i < n; i++) if (d[i] <= tol) gone[i] = 1; }
  else { const q = new Int32Array(n); let qh = 0, qt = 0; const push = i => { if (!gone[i] && d[i] <= tol) { gone[i] = 1; q[qt++] = i; } };
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); } for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (qh < qt) { const i = q[qh++], x = i % w, y = (i / w) | 0; if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (y > 0) push(i - w); if (y < h - 1) push(i + w); } }
  const out = new Uint8ClampedArray(rgba), soft = tol * 0.6 + 4;
  for (let i = 0; i < n; i++) {
    if (gone[i]) { out[i * 4 + 3] = 0; continue; }
    // soften the rim: pixels next to the removed area that are close to the background colour fade out
    const x = i % w, y = (i / w) | 0;
    if (d[i] < tol + soft && ((x > 0 && gone[i - 1]) || (x < w - 1 && gone[i + 1]) || (y > 0 && gone[i - w]) || (y < h - 1 && gone[i + w])))
      out[i * 4 + 3] = Math.round(out[i * 4 + 3] * Math.min(1, (d[i] - tol) / soft));
  }
  let left = 0; for (let i = 0; i < n; i++) if (gone[i]) left++;
  return { rgba: out, removed: left / n };
}
/* ---------- free-hand lines ---------- */
// a drawn stroke (points in inches) → smooth path commands; closed shapes end where they began
function freeCmds(pts, closed, smooth) {
  let p = pts.length > 3 ? (closed ? simplifyClosed(pts, 0.012) : dp(pts, 0.012)) : pts.slice();
  if (p.length < 2) return null;
  if (!(smooth > 0) || p.length < 3) { const c = [['M', p[0][0], p[0][1]]]; for (let i = 1; i < p.length; i++) c.push(['L', p[i][0], p[i][1]]); if (closed) c.push(['Z']); return c; }
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], q2c = (a, q, b) => ['C', a[0] + 2 / 3 * (q[0] - a[0]), a[1] + 2 / 3 * (q[1] - a[1]), b[0] + 2 / 3 * (q[0] - b[0]), b[1] + 2 / 3 * (q[1] - b[1]), b[0], b[1]];
  if (closed) { const n = p.length; let a = mid(p[0], p[1]); const c = [['M', a[0], a[1]]];
    for (let i = 1; i <= n; i++) { const q = p[i % n], b = mid(q, p[(i + 1) % n]); c.push(q2c(a, q, b)); a = b; } c.push(['Z']); return c; }
  const c = [['M', p[0][0], p[0][1]]]; let a = p[0];
  for (let i = 1; i < p.length - 1; i++) { const b = mid(p[i], p[i + 1]); c.push(q2c(a, p[i], b)); a = b; }
  c.push(['L', p[p.length - 1][0], p[p.length - 1][1]]); return c;
}

const api = { edgeColour, removeBg, freeCmds, maskFrom, fillHoles, removeSpecks, dist, field, march, trace, simplifyClosed, toCmds, rectCmds, ellipseCmds, bounds, length, bleed, buildPdf, area };
if (typeof module === 'object' && module.exports) module.exports = api; else root.P3ICut = api;
})(typeof self !== 'undefined' ? self : this);
