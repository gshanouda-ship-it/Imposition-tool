// Box Maker (7.15.12): die-cut boxes, drink caddies, lid boxes and sleeves.
// Values are stored in millimetres; the form shows the chosen unit (inches by default).
// Flat die-line on the chosen paper, a 3D preview for box types, and a PDF export.
const BX_UNITS = { mm: { f: 1, d: 0, n: 'mm' }, cm: { f: 10, d: 1, n: 'cm' }, in: { f: 25.4, d: 2, n: 'in' } };
const BX_PAPERS = [['12x18', 12, 18, '12 x 18 in'], ['12x24', 12, 24, '12 x 24 in'], ['11x17', 11, 17, '11 x 17 in'], ['9x12', 9, 12, '9 x 12 in'], ['8.5x11', 8.5, 11, '8.5 x 11 in'], ['8.5x14', 8.5, 14, '8.5 x 14 in'], ['13x19', 13, 19, '13 x 19 in'], ['custom', 0, 0, 'Custom size']];
const BX_FACE_LABEL = { front: 'Front', back: 'Back', left: 'Left end', right: 'Right end', base: 'Bottom', top: 'Top', lidtop: 'Lid top', lidfront: 'Lid front', lidback: 'Lid back', lidleft: 'Lid left end', lidright: 'Lid right end', panelA: 'Panel 1', panelB: 'Panel 2' };

// field helpers: len values are entered in inches as defaults and stored in mm
const BX_LEN = (k, label, inch) => ({ k, label, kind: 'len', def: inch });
const BX_INT = (k, label, def, min, max) => ({ k, label, kind: 'int', def, min, max });
const BX_BOOL = (k, label, def) => ({ k, label, kind: 'bool', def });
const BX_SEL = (k, label, def, opts) => ({ k, label, kind: 'sel', def, opts });
const BX_DIMS = [BX_LEN('L', 'Length', 8), BX_LEN('W', 'Width', 6), BX_LEN('H', 'Height', 4), BX_LEN('tab', 'Glue and side tab', 0.6)];
const BX_HANDLE = [BX_BOOL('grip', 'Handle slots at the ends', true), BX_LEN('slotW', 'Handle slot width', 1.6), BX_LEN('slotD', 'Handle slot depth', 0.5), BX_LEN('slotOff', 'Handle slot distance from top', 0.3)];
const BX_TYPES = {
  tray: {
    name: 'Open tray', is3D: true, fields: BX_DIMS, dflt: { L: 6, W: 4, H: 2 },
    presets: [{ name: 'Small tray (4 x 4 x 2 in)', v: { L: 4, W: 4, H: 2 } }, { name: 'Medium tray (6 x 4 x 2 in)', v: { L: 6, W: 4, H: 2 } }],
    geom: v => bxTray({ L: v.L, W: v.W, H: v.H, tab: v.tab, cups: 0, cupD: 0, grip: false, slotW: 0, slotD: 0, slotOff: 0 })
  },
  caddy: {
    name: 'Drink caddy', is3D: true, fields: [...BX_DIMS, BX_INT('cups', 'Cup holes in the base', 2, 0, 6), BX_LEN('cupD', 'Cup hole diameter', 3.0), ...BX_HANDLE],
    dflt: { L: 7.5, W: 4, H: 3.2, cups: 2, cupD: 3.0, grip: true, slotW: 1.6, slotD: 0.5, slotOff: 0.3 },
    presets: [
      { name: '2-cup carrier', v: { L: 7.5, W: 4, H: 3.2, cups: 2, cupD: 3, grip: true } },
      { name: '3-cup carrier with handles', v: { L: 10.8, W: 3.9, H: 3.2, cups: 3, cupD: 3, grip: true } },
      { name: '4-cup carrier with handles (needs 12 x 24 in)', v: { L: 14.2, W: 3.9, H: 3.2, cups: 4, cupD: 3, grip: true } },
      { name: '2-cup carrier, no handles', v: { L: 7.5, W: 4, H: 3.2, cups: 2, cupD: 3, grip: false } }
    ],
    geom: v => bxTray({ L: v.L, W: v.W, H: v.H, tab: v.tab, cups: v.cups, cupD: v.cupD, grip: v.grip, slotW: v.slotW, slotD: v.slotD, slotOff: v.slotOff })
  },
  lidbox: {
    name: 'With Lid', is3D: true, fields: [...BX_DIMS, BX_LEN('lidH', 'Lid height', 1), BX_SEL('lidPos', 'Lid position on the flat', 'below', [['below', 'Below the box'], ['beside', 'Beside the box']])],
    dflt: { L: 5, W: 4, H: 3, lidH: 1, tab: 0.6 },
    presets: [
      { name: 'Small cube (3.5 x 3.5 x 3.5 in)', v: { L: 3.5, W: 3.5, H: 3.5, lidH: 1 } },
      { name: 'Medium wide (6 x 4 x 2.5 in)', v: { L: 6, W: 4, H: 2.5, lidH: 0.75 } },
      { name: '11 oz mug box (approx., 3.2 x 3.2 x 4 in)', v: { L: 3.2, W: 3.2, H: 4, lidH: 0.9 } }
    ],
    geom: bxGeomLidBox
  },
  tuck: {
    name: 'Tuck Top', is3D: true,
    fields: [BX_LEN('L', 'Front and back width', 3), BX_LEN('W', 'Side width', 2), BX_LEN('H', 'Height', 3), BX_LEN('tuck', 'Tuck flap height', 0.5), BX_LEN('dustH', 'Dust flap height', 1), BX_LEN('tabD', 'Bottom tab depth', 1.5), BX_LEN('glue', 'Glue flap width', 0.3), BX_LEN('notch', 'Thumb notch radius', 0.25)],
    dflt: {},
    presets: [
      { name: 'Reference size (3 x 2 x 3 in)', v: {} },
      { name: 'Small (2.5 x 1.5 x 2 in)', v: { L: 2.5, W: 1.5, H: 2, tuck: 0.4, dustH: 0.8, tabD: 1.2 } },
      { name: 'Large (4 x 3 x 4 in)', v: { L: 4, W: 3, H: 4, dustH: 1.2 } }
    ],
    geom: bxGeomTuck
  },
  slitlock: {
    name: 'Slit-lock top box (own layout)', is3D: true,
    fields: [...BX_DIMS, BX_LEN('lidH', 'Lid flap height', 1), BX_LEN('slitLen', 'Slit and front tab width', 1.0), BX_LEN('tabLen', 'Front tab length', 0.5)],
    dflt: { L: 5, W: 4, H: 2.5, lidH: 1, tab: 0.6, slitLen: 1.0, tabLen: 0.5 },
    presets: [
      { name: 'Small (4 x 3 x 2 in)', v: { L: 4, W: 3, H: 2, lidH: 1 } },
      { name: 'Medium (5 x 4 x 2.5 in)', v: { L: 5, W: 4, H: 2.5, lidH: 1 } }
    ],
    geom: bxGeomSlitLock
  },
  sleeve: {
    name: '2-Panel layout', is3D: true,
    fields: [BX_LEN('panelW', 'Panel width', 3.5), BX_LEN('panelH', 'Panel height', 8), BX_LEN('gap', 'Gap between panels', 0.5), BX_INT('windows', 'Windows per panel', 2, 0, 3), BX_LEN('winW', 'Window width', 2.5), BX_LEN('winH', 'Window height', 1.2), BX_BOOL('slots', 'Slot tabs at top and bottom', true), BX_LEN('slotW', 'Slot width', 0.8), BX_LEN('slotD', 'Slot height', 0.3), BX_LEN('radius', 'Corner radius', 0.5)],
    presets: [
      { name: 'Mug sleeve, 2 windows', v: {} },
      { name: 'Single window', v: { windows: 1, winW: 2.5, winH: 3 } },
      { name: 'Plain panels, no windows', v: { windows: 0, slots: false } }
    ],
    geom: bxGeomSleeve
  },
  tuckend: {
    name: 'Tuck End', is3D: true,
    fields: [...BX_DIMS, BX_LEN('tk', 'Tuck flap length', 0.5)], dflt: { L: 6, W: 4, H: 3, tk: 0.5, tab: 0.6 },
    presets: [{ name: 'Small (4 x 3 x 2.5 in)', v: { L: 4, W: 3, H: 2.5 } }, { name: 'Medium (6 x 4 x 3 in)', v: {} }],
    geom: bxGeomTuckEnd
  },
  handle: {
    name: 'With Handle', is3D: true,
    fields: [...BX_DIMS, ...BX_HANDLE], dflt: { L: 6, W: 4, H: 3, tab: 0.6, grip: true, slotW: 1.6, slotD: 0.5, slotOff: 0.3 },
    presets: [{ name: 'Small (5 x 3.5 x 2.5 in)', v: { L: 5, W: 3.5, H: 2.5 } }, { name: 'Standard (6 x 4 x 3 in)', v: {} }],
    geom: v => bxTray({ L: v.L, W: v.W, H: v.H, tab: v.tab, cups: 0, cupD: 0, grip: v.grip, slotW: v.slotW, slotD: v.slotD, slotOff: v.slotOff })
  },
  drawer: {
    name: 'Drawer', is3D: true,
    fields: [...BX_DIMS, BX_LEN('gap', 'Clearance around the drawer', 0.1)], dflt: { L: 5, W: 3.5, H: 2, tab: 0.6, gap: 0.1 },
    presets: [{ name: 'Small (4 x 3 x 2 in)', v: { L: 4, W: 3, H: 2 } }, { name: 'Medium (5 x 3.5 x 2 in)', v: {} }],
    geom: bxGeomDrawer
  },
  polygon: {
    name: 'Polygon', is3D: true,
    fields: [BX_INT('n', 'Sides', 6, 3, 8), BX_LEN('side', 'Side width', 1.75), BX_LEN('H', 'Height', 3), BX_LEN('tab', 'Glue tab', 0.6)], dflt: {},
    presets: [{ name: 'Hexagon, 1.75 in sides', v: {} }, { name: 'Pentagon, 2 in sides', v: { n: 5, side: 2 } }, { name: 'Octagon, 1.5 in sides', v: { n: 8, side: 1.5 } }],
    geom: bxGeomPolygon
  },
  noglue: {
    name: 'No Glue (approximate)', is3D: true,
    fields: [...BX_DIMS, BX_LEN('tk', 'Tuck flap length', 0.5)], dflt: { L: 4, W: 3, H: 2.5, tk: 0.5, tab: 0.25 },
    presets: [{ name: 'Small (3 x 2.5 x 2 in)', v: { L: 3, W: 2.5, H: 2 } }, { name: 'Standard (4 x 3 x 2.5 in)', v: {} }],
    geom: v => bxGeomTuckEnd(Object.assign({}, v, { tab: 0.25 * 25.4 }))
  },
  snaplock: {
    name: 'Snap Lock Bottom (approximate)', is3D: true,
    fields: [BX_LEN('L', 'Front and back width', 3), BX_LEN('W', 'Side width', 2), BX_LEN('H', 'Height', 3), BX_LEN('tuck', 'Tuck flap height', 0.5), BX_LEN('dustH', 'Lock flap height', 0.8), BX_LEN('tabD', 'Bottom tab depth', 1.0), BX_LEN('glue', 'Glue flap width', 0.3), BX_LEN('notch', 'Thumb notch radius', 0.25)],
    dflt: { dustH: 0.8, tabD: 1.0 },
    presets: [{ name: 'Small (2.5 x 1.5 x 2 in)', v: { L: 2.5, W: 1.5, H: 2 } }, { name: 'Standard (3 x 2 x 3 in)', v: {} }],
    geom: bxGeomTuck
  },
  envelope: {
    name: 'Simple Envelope', is3D: true,
    fields: [BX_LEN('W', 'Width', 6), BX_LEN('H', 'Height', 4.5), BX_LEN('tf', 'Top flap height', 2.5), BX_LEN('bf', 'Bottom flap height', 2), BX_LEN('sf', 'Side flap width', 1.5)],
    dflt: { W: 6, H: 4.5, tf: 2.5, bf: 2, sf: 1.5 },
    presets: [{ name: 'Card 5 x 7 in (about)', v: { W: 7, H: 5, tf: 2.8, bf: 2.2, sf: 1.7 } }, { name: 'Standard (6 x 4.5 in)', v: {} }],
    geom: bxGeomEnvelope
  },
  shoebox: {
    name: 'Mini Shoe Box', is3D: true,
    fields: [BX_LEN('L', 'Length', 5), BX_LEN('W', 'Width', 3.5), BX_LEN('H', 'Base height', 1.75), BX_LEN('lidH', 'Lid end flap height', 0.9), BX_LEN('tab', 'Glue and side tab', 0.6)],
    dflt: { L: 5, W: 3.5, H: 1.75, lidH: 0.9, tab: 0.6 },
    presets: [{ name: 'Mini (5 x 3.5 x 1.75 in)', v: {} }, { name: 'Small (4 x 3 x 1.5 in)', v: { L: 4, W: 3, H: 1.5, lidH: 0.75 } }],
    geom: bxGeomShoeBox
  },
  hexbox: {
    name: 'Hexagon Box with Lid', is3D: true,
    fields: [BX_LEN('side', 'Side length', 2), BX_LEN('H', 'Base height', 2.5), BX_LEN('lidH', 'Lid height', 1), BX_LEN('clr', 'Lid clearance', 0.05), BX_LEN('tab', 'Glue tab', 0.6)],
    dflt: { side: 2, H: 2.5, lidH: 1, clr: 0.05, tab: 0.6 },
    presets: [{ name: 'Small (1.75 in sides, 2 in tall)', v: { side: 1.75, H: 2, lidH: 0.8 } }, { name: 'Standard (2 in sides, 2.5 in tall)', v: {} }],
    geom: bxGeomHexBox
  },
  pillow: {
    name: 'Pillow Box (approximate)', is3D: true,
    fields: [BX_LEN('W', 'Side width', 2.5), BX_LEN('H', 'Height', 4), BX_LEN('ef', 'End flap depth', 1.25), BX_LEN('tab', 'Glue tab', 0.6)],
    dflt: { W: 2.5, H: 4, ef: 1.25, tab: 0.6 },
    presets: [{ name: 'Small (2 in sides, 3 in tall)', v: { W: 2, H: 3, ef: 1 } }, { name: 'Standard (2.5 in sides, 4 in tall)', v: {} }],
    geom: bxGeomPillow
  },
  mugcaddy: {
    name: 'Single Mug Caddy with Handle', is3D: true,
    fields: [BX_LEN('W', 'Front width', 4), BX_LEN('D', 'Depth', 3.5), BX_LEN('H', 'Height', 5), BX_LEN('g', 'Top handle flap depth', 1.25), BX_LEN('b', 'Bottom flap depth', 1), BX_LEN('tab', 'Glue tab', 0.6), BX_LEN('mugD', 'Mug diameter', 3.3), BX_LEN('handleW', 'Handle width', 1.6), BX_LEN('handleH', 'Handle height', 0.5), BX_LEN('winW', 'Window width', 2.4), BX_LEN('winH', 'Window height', 2.8)],
    dflt: { W: 4, D: 3.5, H: 5, g: 1.25, b: 1, tab: 0.6, mugD: 3.3, handleW: 1.6, handleH: 0.5, winW: 2.4, winH: 2.8 },
    presets: [{ name: '11-12 oz mug (4 x 3.5 x 5 in)', v: {} }, { name: '15 oz mug (4.25 x 3.9 x 5.5 in)', v: { W: 4.25, D: 3.9, H: 5.5, mugD: 3.6, winW: 2.6, winH: 3.2 } }],
    geom: bxGeomMugCaddy
  }
};
const BX = { type: '', unit: 'in', paper: '12x18', cw: 12, ch: 18, orient: 'auto', copies: 'one', cutStyle: 'solid', foldStyle: 'dashed', cutCol: 'magenta', view: '3d', rx: -20, ry: 35, faces: {}, pendingFace: null, drag: null, hits: [], vals: {} };
const bxDefaults = k => { const t = BX_TYPES[k], out = {}; t.fields.forEach(f => { const d = t.dflt && t.dflt[f.k] !== undefined ? t.dflt[f.k] : f.def; out[f.k] = f.kind === 'len' ? d * 25.4 : d; }); return out; };
Object.keys(BX_TYPES).forEach(k => { BX.vals[k] = bxDefaults(k); });
const bxMM = v => v * BX_UNITS[BX.unit].f;
const bxShow = mm => +(mm / BX_UNITS[BX.unit].f).toFixed(BX_UNITS[BX.unit].d);
const bxKey = (a, b) => { const k = p => p[0].toFixed(3) + ',' + p[1].toFixed(3); return [k(a), k(b)].sort().join('|'); };
const bxEsc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const bxV = k => BX.vals[BX.type][k];
function bxFaceLabel(k) {
  if (BX_FACE_LABEL[k]) return BX_FACE_LABEL[k];
  const m = /^wall(\d+)$/.exec(k); if (m) return 'Wall ' + (+m[1] + 1);
  const lm = /^lidwall(\d+)$/.exec(k); if (lm) return 'Lid wall ' + (+lm[1] + 1);
  if (k === 'lidbase') return 'Lid top';
  if (/^in/.test(k) && BX_FACE_LABEL[k.slice(2)]) return 'Inner ' + BX_FACE_LABEL[k.slice(2)].toLowerCase();
  return k;
}
const bxField = (type, k) => BX_TYPES[type].fields.find(f => f.k === k);

// ---- geometry ----
function bxPolyOf(q) { return q.poly || [[q.x, q.y], [q.x + q.w, q.y], [q.x + q.w, q.y + q.h], [q.x, q.y + q.h]]; }
function bxCircle(cx, cy, r) { const pts = []; for (let k = 0; k <= 72; k++) { const a = k * Math.PI / 36; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return { pts }; }
function bxRound(x0, y0, x1, y1, r) {
  const pts = [], seg = 8;
  [[x1 - r, y0 + r, -90, 0], [x1 - r, y1 - r, 0, 90], [x0 + r, y1 - r, 90, 180], [x0 + r, y0 + r, 180, 270]].forEach(([cx, cy, a0, a1]) => {
    for (let k = 0; k <= seg; k++) { const a = (a0 + (a1 - a0) * k / seg) * Math.PI / 180; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
  });
  return { pts: pts.concat([pts[0]]) };
}
// A straight tray definition: base, four walls and four side tabs. Hinges are the fold edges between panels.
function bxTrayDef(p) {
  const { L, W, H, tab: t } = p;
  const panels = [
    { id: 'base', x: H, y: H, w: L, h: W, fw: L, fh: W, rot: 0, face: 'base' },
    { id: 'back', x: H, y: 0, w: L, h: H, fw: L, fh: H, rot: 0, face: 'back' },
    { id: 'front', x: H, y: H + W, w: L, h: H, fw: L, fh: H, rot: 180, face: 'front' },
    { id: 'left', x: 0, y: H, w: H, h: W, fw: W, fh: H, rot: -90, face: 'left' },
    { id: 'right', x: H + L, y: H, w: H, h: W, fw: W, fh: H, rot: 90, face: 'right' },
    { id: 'tlt', x: 0, y: H - t, w: H, h: t }, { id: 'tlb', x: 0, y: H + W, w: H, h: t },
    { id: 'trt', x: H + L, y: H - t, w: H, h: t }, { id: 'trb', x: H + L, y: H + W, w: H, h: t }
  ];
  const hinges = [[[H, H], [H + L, H]], [[H, H + W], [H + L, H + W]], [[H, H], [H, H + W]], [[H + L, H], [H + L, H + W]],
    [[0, H], [H, H]], [[0, H + W], [H, H + W]], [[H + L, H], [2 * H + L, H]], [[H + L, H + W], [2 * H + L, H + W]]];
  const extra = [];
  for (let i = 0; i < p.cups; i++) extra.push(bxCircle(H + (i + 0.5) * L / p.cups, H + W / 2, p.cupD / 2));
  if (p.grip) {
    const y0 = H + W / 2 - p.slotW / 2, y1 = y0 + p.slotW, r = Math.min(p.slotD, p.slotW) / 2;
    extra.push(bxRound(p.slotOff, y0, p.slotOff + p.slotD, y1, r));
    extra.push(bxRound(2 * H + L - p.slotOff - p.slotD, y0, 2 * H + L - p.slotOff, y1, r));
  }
  const warn = [];
  if (L < 20 || W < 20 || H < 10) warn.push('Length and width must be at least 20 mm, and height at least 10 mm.');
  if (p.cups && p.cups * p.cupD + (p.cups + 1) * 10 > L) warn.push('The cup holes do not fit along the length. Use fewer cups, a smaller diameter, or a longer box.');
  if (p.cups && p.cupD > W - 10) warn.push('The cup hole is too wide for the width.');
  if (p.grip && p.slotW > W - 10) warn.push('The handle slot is too wide for the width.');
  if (p.grip && H < p.slotOff + p.slotD + 3) warn.push('The handle slot is too deep for the height. Reduce the slot depth or distance from top, or make the box taller.');
  return { panels, hinges, extra, folds: [], warn };
}
// cut and fold lines: a panel edge is a cut unless a hinge lies on it; hinges are fold lines
function bxSegOverlap(a, b, c, e) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!L) return null;
  const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
  const d = p => Math.abs((p[0] - a[0]) * uy - (p[1] - a[1]) * ux);
  if (d(c) > 0.05 || d(e) > 0.05) return null;
  const t1 = ((c[0] - a[0]) * ux + (c[1] - a[1]) * uy) / L, t2 = ((e[0] - a[0]) * ux + (e[1] - a[1]) * uy) / L;
  const lo = Math.max(0, Math.min(t1, t2)), hi = Math.min(1, Math.max(t1, t2));
  return (hi - lo) * L > 0.01 ? [lo, hi] : null;   // touching at a point is not an overlap
}
function bxSubtractSeg(a, b, holes) {
  const iv = [];
  holes.forEach(h => { const r = bxSegOverlap(a, b, h[0], h[1]); if (r && r[1] > r[0] + 1e-9) iv.push(r); });
  iv.sort((x, y) => x[0] - y[0]);
  const merged = []; iv.forEach(x => { const last = merged[merged.length - 1]; if (last && x[0] <= last[1]) last[1] = Math.max(last[1], x[1]); else merged.push([x[0], x[1]]); });
  const P = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], out = []; let cur = 0;
  merged.forEach(([lo, hi]) => { if (lo > cur + 1e-9) out.push({ pts: [P(cur), P(lo)] }); cur = Math.max(cur, hi); });
  if (cur < 1 - 1e-9) out.push({ pts: [P(cur), P(1)] });
  return out;
}
function bxFlatten(d) {
  const holes = [...d.hinges, ...(d.folds || []).map(f => f.pts)];
  const cutL = [...d.extra], all = [];
  d.panels.forEach(q => {
    const pts = bxPolyOf(q);
    pts.forEach(pt => all.push(pt));
    for (let i = 0; i < pts.length; i++) bxSubtractSeg(pts[i], pts[(i + 1) % pts.length], holes).forEach(l => cutL.push(l));
  });
  const foldL = holes.map(h => ({ pts: h }));
  cutL.concat(foldL).forEach(l => l.pts.forEach(pt => all.push(pt)));
  const bbox = { x0: Math.min(...all.map(q => q[0])), y0: Math.min(...all.map(q => q[1])), x1: Math.max(...all.map(q => q[0])), y1: Math.max(...all.map(q => q[1])) };
  return { panels: d.panels, cutL, foldL, hinges: holes, warn: d.warn, bbox, stackZ: d.stackZ == null ? null : d.stackZ };
}
function bxTray(p) { return bxFlatten(bxTrayDef(p)); }
// slit-lock top: an open tray whose back wall carries a lid. The lid front flap has two slits, and the front wall
// has two tabs that pass through them. This is my own layout, not the template from the cutting-template site.
function bxGeomSlitLock(v) {
  const { L, W, H, tab, lidH, slitLen: sl, tabLen: tl } = v;
  const d = bxTrayDef({ L, W, H, tab, cups: 0, cupD: 0, grip: false, slotW: 0, slotD: 0, slotOff: 0 });
  const yB = 2 * H + W, cs = [H + 0.2 * L, H + 0.8 * L], h2 = sl / 2;
  cs.forEach((c, i) => {
    d.panels.push({ id: 'tab' + i, x: c - h2, y: yB, w: sl, h: tl, fw: sl, fh: tl, rot: 0 });
    d.hinges.push([[c - h2, yB], [c + h2, yB]]);
  });
  const yS = -W - lidH / 2;
  cs.forEach(c => d.extra.push({ pts: [[c - h2, yS], [c + h2, yS]] }));
  d.panels.push(
    { id: 'lidtop', x: H, y: -W, w: L, h: W, fw: L, fh: W, rot: 0, face: 'lidtop' },
    { id: 'lidfront', x: H, y: -W - lidH, w: L, h: lidH, fw: L, fh: lidH, rot: 0, face: 'lidfront' },
    { id: 'lidleft', x: H - lidH, y: -W, w: lidH, h: W, fw: lidH, fh: W, rot: 0, face: 'lidleft' },
    { id: 'lidright', x: H + L, y: -W, w: lidH, h: W, fw: lidH, fh: W, rot: 0, face: 'lidright' });
  d.hinges.push([[H, 0], [H + L, 0]], [[H, -W], [H + L, -W]], [[H, -W], [H, 0]], [[H + L, -W], [H + L, 0]]);
  if (L < 2.5 * sl) d.warn.push('The box is too short for two slits this wide. Reduce the slit width or make the box longer.');
  if (lidH < 10) d.warn.push('The lid flap must be at least 10 mm high.');
  if (tl < 5) d.warn.push('The front tab must be at least 5 mm long.');
  return bxFlatten(d);
}
// Tuck-top box with a crash-lock bottom, laid out from the reference screenshot (about 10.3 x 7.0 in at 3 x 2 x 3 in).
// Panels: glue flap, front (A), side (B), back (C, with thumb notch), side (D); lid with tuck flap; dust flaps on B and D;
// bottom tabs on each panel. Proportions follow the screenshot; the exact template may differ slightly.
function bxGeomTuck(v) {
  const { L, W, H, tuck, dustH, tabD, glue: g, notch: nr } = v;
  const taper = Math.min(W * 0.1, 5), yT = tuck + W, yB = yT + H;
  const xA0 = g, xA1 = g + L, xB1 = xA1 + W, xC1 = xB1 + L, xD1 = xC1 + W;
  const cx = (xB1 + xC1) / 2;
  const rectOf = pts => { const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]), x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }; };
  const panel = (id, pts, face) => { const r = rectOf(pts); return Object.assign({ id, poly: pts, rot: 0 }, r, face ? { fw: r.w, fh: r.h, face } : {}); };
  const aT = 0.26 * L, bT = 0.55 * W;
  const notchPts = [];
  for (let k = 0; k <= 16; k++) { const th = Math.PI - Math.PI * k / 16; notchPts.push([cx + nr * Math.cos(th), yT + nr * Math.sin(th)]); }
  const panels = [
    panel('glue', [[0, yT], [xA0, yT], [xA0, yB], [0, yB]]),
    panel('lidtop', [[xA0, tuck], [xA1, tuck], [xA1, yT], [xA0, yT]], 'lidtop'),
    panel('tuck', [[xA0, 0], [xA1, 0], [xA1, tuck], [xA0, tuck]]),
    panel('front', [[xA0, yT], [xA1, yT], [xA1, yB], [xA0, yB]], 'front'),
    panel('dustB', [[xA1, yT], [xA1 + taper, yT - dustH], [xB1 - taper, yT - dustH], [xB1, yT]]),
    panel('side1', [[xA1, yT], [xB1, yT], [xB1, yB], [xA1, yB]], 'right'),
    panel('tabA', [[xA0, yB], [xA0 + aT, yB + 0.68 * tabD], [xA0 + aT, yB + tabD], [xA1 - aT, yB + tabD], [xA1 - aT, yB + 0.68 * tabD], [xA1, yB]]),
    panel('tabB', [[xA1, yB], [xA1, yB + tabD], [xA1 + bT, yB + tabD], [xA1 + 0.47 * W, yB + 0.75 * tabD], [xB1, yB]]),
    panel('back', [[xB1, yT], [cx - nr, yT], ...notchPts.slice(1, -1), [cx + nr, yT], [xC1, yT], [xC1, yB], [xB1, yB]], 'back'),
    panel('tabC', [[xB1, yB], [xB1, yB + tabD], [xB1 + 0.26 * L, yB + tabD], [xB1 + 0.26 * L, yB + 0.65 * tabD], [xB1 + 0.74 * L, yB + 0.65 * tabD], [xB1 + 0.74 * L, yB + tabD], [xC1, yB + tabD], [xC1, yB]]),
    panel('dustD', [[xC1, yT], [xC1 + taper, yT - dustH], [xD1 - taper, yT - dustH], [xD1, yT]]),
    panel('side2', [[xC1, yT], [xD1, yT], [xD1, yB], [xC1, yB]], 'left'),
    panel('tabD', [[xC1, yB], [xC1 + 0.46 * W, yB + 0.52 * tabD], [xC1 + 0.4 * W, yB + 0.75 * tabD], [xC1 + 0.46 * W, yB + tabD], [xD1, yB + tabD], [xD1, yB]])
  ];
  const hinges = [
    [[xA0, yT], [xA0, yB]], [[xA0, yT], [xA1, yT]], [[xA0, tuck], [xA1, tuck]], [[xA1, yT], [xA1, yB]],
    [[xA0, yB], [xA1, yB]], [[xA1, yT], [xB1, yT]], [[xB1, yT], [xB1, yB]], [[xB1, yB], [xC1, yB]],
    [[xA1, yB], [xB1, yB]], [[xC1, yT], [xC1, yB]], [[xC1, yT], [xD1, yT]], [[xC1, yB], [xD1, yB]]
  ];
  // the back wall's top edge is a free edge with the notch, so it is not in the hinge list
  const warn = [];
  if (L < 1.5 * 25.4 || W < 1 * 25.4 || H < 1.5 * 25.4) warn.push('The box is too small for this layout. Increase the length, width or height.');
  if (nr > W / 2) warn.push('The thumb notch is too wide for the back panel.');
  return bxFlatten({ panels, hinges, extra: [], folds: [], warn });
}

// a lid is the same tray turned over: its base becomes the lid top, and its walls hang down from it
function bxGeomLidBox(v) {
  const body = bxTray({ L: v.L, W: v.W, H: v.H, tab: v.tab, cups: 0, cupD: 0, grip: false, slotW: 0, slotD: 0, slotOff: 0 });
  const lid = bxTray({ L: v.L, W: v.W, H: v.lidH, tab: v.tab, cups: 0, cupD: 0, grip: false, slotW: 0, slotD: 0, slotOff: 0 });
  lid.panels.forEach(q => { if (q.face) q.face = q.face === 'base' ? 'lidtop' : 'lid' + q.face; });
  const gap = 10;
  const at = v.lidPos === 'beside'
    ? bxShift(lid, body.bbox.x1 - lid.bbox.x0 + gap, body.bbox.y0 - lid.bbox.y0)
    : bxShift(lid, body.bbox.x0 - lid.bbox.x0, body.bbox.y1 - lid.bbox.y0 + gap);
  return bxMerge([body, at]);
}
// two separate panels with windows, score lines and slot tabs (for sleeves and mug carriers)
function bxGeomSleeve(v) {
  const W = v.panelW, H = v.panelH, g = v.gap, r = Math.min(v.radius, W / 2, H / 2), warn = [], panels = [], cutL = [], foldL = [], edge = 12.7;
  const closed = pts => pts;
  if (W < 20 || H < 20) warn.push('The panel must be at least 20 mm wide and 20 mm high.');
  if (v.windows && (v.winW > W - 10 || v.winH > H - 2 * edge - 6)) warn.push('A window is too large for the panel.');
  if (v.slots && v.slotW > W - 10) warn.push('The slot is too wide for the panel.');
  for (let i = 0; i < 2; i++) {
    const x0 = i * (W + g), x1 = x0 + W;
    panels.push({ x: x0, y: 0, w: W, h: H, fw: W, fh: H, rot: 0, face: i ? 'panelB' : 'panelA' });
    cutL.push({ pts: closed(bxRound(x0, 0, x1, H, r).pts) });
    for (let j = 0; j < v.windows; j++) {
      const cy = H * (j + 1) / (v.windows + 1), wx = x0 + (W - v.winW) / 2, wy = cy - v.winH / 2;
      cutL.push({ pts: bxRound(wx, wy, wx + v.winW, wy + v.winH, Math.min(v.winW, v.winH) / 2).pts });
    }
    if (v.slots) [edge, H - edge - v.slotD].forEach(yy => [0.3, 0.7].forEach(fx => {
      const sx = x0 + W * fx - v.slotW / 2;
      cutL.push({ pts: bxRound(sx, yy, sx + v.slotW, yy + v.slotD, Math.min(v.slotW, v.slotD) / 2).pts });
    }));
    if (H > 60) [20.3, H - 20.3].forEach(yy => foldL.push({ pts: [[x0, yy], [x1, yy]] }));
  }
  return { panels, cutL, foldL, warn, bbox: { x0: 0, y0: 0, x1: 2 * W + g, y1: H } };
}
function bxShift(g, dx, dy) {
  const sp = p => [p[0] + dx, p[1] + dy];
  return {
    panels: g.panels.map(q => Object.assign({}, q, { x: q.x + dx, y: q.y + dy }, q.poly ? { poly: q.poly.map(sp) } : {})),
    cutL: g.cutL.map(l => ({ pts: l.pts.map(sp) })), foldL: g.foldL.map(l => ({ pts: l.pts.map(sp) })),
    hinges: (g.hinges || []).map(h => h.map(sp)), warn: g.warn, bbox: { x0: g.bbox.x0 + dx, y0: g.bbox.y0 + dy, x1: g.bbox.x1 + dx, y1: g.bbox.y1 + dy }
  };
}
function bxMerge(gs) {
  return {
    panels: [].concat(...gs.map(g => g.panels)), cutL: [].concat(...gs.map(g => g.cutL)), foldL: [].concat(...gs.map(g => g.foldL)),
    hinges: [].concat(...gs.map(g => g.hinges || [])), warn: [...new Set([].concat(...gs.map(g => g.warn)))],
    bbox: { x0: Math.min(...gs.map(g => g.bbox.x0)), y0: Math.min(...gs.map(g => g.bbox.y0)), x1: Math.max(...gs.map(g => g.bbox.x1)), y1: Math.max(...gs.map(g => g.bbox.y1)) }
  };
}
// Tuck End: the tray body with a tuck flap folded in from the top of each end wall
function bxGeomTuckEnd(v) {
  const H = v.H, W = v.W, L = v.L, tk = v.tk;
  const d = bxTrayDef({ L, W, H, tab: v.tab, cups: 0, cupD: 0, grip: false, slotW: 0, slotD: 0, slotOff: 0 });
  d.panels.push({ id: 'tuckL', x: -tk, y: H, w: tk, h: W, fw: tk, fh: W, rot: 0 });
  d.panels.push({ id: 'tuckR', x: 2 * H + L, y: H, w: tk, h: W, fw: tk, fh: W, rot: 0 });
  d.hinges.push([[0, H], [0, H + W]], [[2 * H + L, H], [2 * H + L, H + W]]);
  if (tk > H * 0.9) d.warn.push('The tuck flap is long for the height. Use a shorter flap.');
  return bxFlatten(d);
}
// Drawer: an outer tray and a smaller inner tray, laid side by side as two pieces
function bxGeomDrawer(v) {
  const base = { cups: 0, cupD: 0, grip: false, slotW: 0, slotD: 0, slotOff: 0 };
  const outer = bxTray(Object.assign({ L: v.L, W: v.W, H: v.H, tab: v.tab }, base));
  const inner = bxTray(Object.assign({ L: v.L - 2 * v.gap, W: v.W - 2 * v.gap, H: v.H - v.gap, tab: v.tab }, base));
  inner.panels.forEach(q => { if (q.face) q.face = 'in' + q.face; });
  const shifted = bxShift(inner, 0, outer.bbox.y1 + 20 - inner.bbox.y0);
  return bxMerge([outer, shifted]);
}
// Simple envelope: a body panel with a top flap, a bottom flap and two side flaps, all folded from the body
function bxGeomEnvelope(v) {
  const W = v.W, H = v.H, tf = v.tf, bf = v.bf, sf = v.sf;
  const panels = [
    { id: 'body', x: 0, y: 0, w: W, h: H, fw: W, fh: H, rot: 0, face: 'front' },
    { id: 'topf', x: 0, y: -tf, w: W, h: tf, fw: W, fh: tf, rot: 0, face: 'top' },
    { id: 'botf', x: 0, y: H, w: W, h: bf, fw: W, fh: bf, rot: 0, face: 'base' },
    { id: 'lf', x: -sf, y: 0, w: sf, h: H, fw: sf, fh: H, rot: 0, face: 'left' },
    { id: 'rf', x: W, y: 0, w: sf, h: H, fw: sf, fh: H, rot: 0, face: 'right' }
  ];
  const hinges = [[[0, 0], [W, 0]], [[0, H], [W, H]], [[0, 0], [0, H]], [[W, 0], [W, H]]];
  const warn = [];
  if (W < 20 || H < 20) warn.push('Width and height must be at least 20 mm.');
  if (tf > H || bf > H) warn.push('The top and bottom flaps should be shorter than the height.');
  return bxFlatten({ panels, hinges, extra: [], folds: [], warn });
}
// Mini shoe box: a tray base with a lid hinged on the back wall, and lid end flaps that fold down over the ends
function bxGeomShoeBox(v) {
  const L = v.L, W = v.W, H = v.H, lh = v.lidH, t = v.tab;
  const d = bxTrayDef({ L, W, H, tab: t, cups: 0, cupD: 0, grip: false, slotW: 0, slotD: 0, slotOff: 0 });
  d.panels.push({ id: 'lidtop', x: H, y: -W, w: L, h: W, fw: L, fh: W, rot: 0, face: 'lidtop' });
  d.panels.push({ id: 'lidL', x: H - lh, y: -W, w: lh, h: W, fw: lh, fh: W, rot: 0, face: 'lidleft' });
  d.panels.push({ id: 'lidR', x: H + L, y: -W, w: lh, h: W, fw: lh, fh: W, rot: 0, face: 'lidright' });
  d.hinges.push([[H, 0], [H + L, 0]], [[H, -W], [H, 0]], [[H + L, -W], [H + L, 0]]);
  if (lh > H) d.warn.push('The lid end flaps are taller than the base. Use a shorter lid height.');
  return bxFlatten(d);
}
// Hexagon net: a hexagon base with six walls hinged to its edges, and a glue tab on one wall
function bxHexNet(side, H, cx, cy, pre, withTab, tabW, N) {
  N = N || 6;
  const P = [], th = k => (180 / N + 360 * k / N) * Math.PI / 180;
  for (let k = 0; k < N; k++) P.push([cx + side * Math.cos(th(k)), cy + side * Math.sin(th(k))]);
  const C = [cx, cy], nrm = k => { const m = [(P[k][0] + P[(k + 1) % N][0]) / 2 - C[0], (P[k][1] + P[(k + 1) % N][1]) / 2 - C[1]]; const l = Math.hypot(m[0], m[1]); return [m[0] / l, m[1] / l]; };
  const panels = [{ id: pre + 'base', poly: P, x: 0, y: 0, w: 1, h: 1, fw: 1, fh: 1, rot: 0, face: pre + 'base' }];
  const hinges = [];
  for (let k = 0; k < N; k++) hinges.push([P[k], P[(k + 1) % N]]);
  const bbox = pts => ({ x: Math.min(...pts.map(q => q[0])), y: Math.min(...pts.map(q => q[1])), w: Math.max(...pts.map(q => q[0])) - Math.min(...pts.map(q => q[0])), h: Math.max(...pts.map(q => q[1])) - Math.min(...pts.map(q => q[1])) });
  for (let k = 0; k < N; k++) {
    const n = nrm(k), A = P[k], B = P[(k + 1) % N];
    const poly = [A, B, [B[0] + H * n[0], B[1] + H * n[1]], [A[0] + H * n[0], A[1] + H * n[1]]];
    const b = bbox(poly);
    panels.push(Object.assign({ id: pre + 'w' + k, poly, fw: b.w, fh: b.h, rot: 0, face: pre + 'wall' + k }, b));
  }
  if (withTab) {
    const n = nrm(0), A = P[0], Bq = [P[0][0] + H * n[0], P[0][1] + H * n[1]];
    const u = (() => { const d = [P[0][0] - P[1][0], P[0][1] - P[1][1]], l = Math.hypot(d[0], d[1]); return [d[0] / l * tabW, d[1] / l * tabW]; })();
    const poly = [A, [A[0] + u[0], A[1] + u[1]], [Bq[0] + u[0], Bq[1] + u[1]], Bq];
    panels.push(Object.assign({ id: pre + 'tab', poly }, bbox(poly)));
    hinges.push([A, Bq]);
  }
  return { panels, hinges };
}
function bxGeomHexBox(v) {
  const s = v.side, H = v.H, a = s * Math.sqrt(3) / 2, sl = s * (a + v.clr) / a, lh = v.lidH;
  const base = bxHexNet(s, H, 0, 0, '', true, v.tab);
  const bb = base.panels.reduce((m, q) => { const pts = bxPolyOf(q); pts.forEach(p => { m.x1 = Math.max(m.x1, p[0]); }); return m; }, { x1: -1e9 });
  const lid = bxHexNet(sl, lh, bb.x1 + 20 + lh + sl, 0, 'lid', true, v.tab);
  const d = { panels: base.panels.concat(lid.panels), hinges: base.hinges.concat(lid.hinges), extra: [], folds: [], warn: [] };
  if (s < 20 || H < 20) d.warn.push('Side length and height must be at least 20 mm.');
  if (lh > H) d.warn.push('The lid is taller than the base. Use a shorter lid height.');
  d.stackZ = H;   // in 3D the lid sits on top of the base, not beside it
  return bxFlatten(d);
}
// Pillow box, straight-edged approximation: four walls in a tube with a top and bottom end flap on each wall
function bxGeomPillow(v) {
  const W = v.W, H = v.H, ef = v.ef, t = v.tab;
  const panels = [], hinges = [];
  for (let i = 0; i < 4; i++) {
    panels.push({ id: 'pw' + i, x: i * W, y: ef, w: W, h: H, fw: W, fh: H, rot: 0, face: i === 0 ? 'front' : 'wall' + i });
    panels.push({ id: 'pt' + i, x: i * W, y: 0, w: W, h: ef, fw: W, fh: ef, rot: 0 });
    panels.push({ id: 'pb' + i, x: i * W, y: ef + H, w: W, h: ef, fw: W, fh: ef, rot: 0 });
    hinges.push([[i * W, ef], [(i + 1) * W, ef]], [[i * W, ef + H], [(i + 1) * W, ef + H]]);
  }
  for (let i = 1; i < 4; i++) hinges.push([[i * W, ef], [i * W, ef + H]]);
  panels.push({ id: 'ptab', x: 4 * W, y: ef, w: t, h: H, fw: t, fh: H, rot: 0 });
  hinges.push([[4 * W, ef], [4 * W, ef + H]]);
  const warn = [];
  if (W < 20 || H < 20) warn.push('Side width and height must be at least 20 mm.');
  return bxFlatten({ panels, hinges, extra: [], folds: [], warn });
}
// Single mug carrier with handle: a four-wall tube with a handle slot in the top flaps, a front window and a glue tab
function bxGeomMugCaddy(v) {
  const W = v.W, D = v.D, H = v.H, g = v.g, b = v.b, t = v.tab, sh = D * 0.5, g0 = g;
  const panels = [
    { id: 'front', x: 0, y: g, w: W, h: H, fw: W, fh: H, rot: 0, face: 'front' },
    { id: 'side1', x: W, y: g, w: D, h: H, fw: D, fh: H, rot: 0, face: 'right' },
    { id: 'back', x: W + D, y: g, w: W, h: H, fw: W, fh: H, rot: 0, face: 'back' },
    { id: 'side2', x: 2 * W + D, y: g, w: D, h: H, fw: D, fh: H, rot: 0, face: 'left' },
    { id: 'glue', x: 2 * W + 2 * D, y: g, w: t, h: H, fw: t, fh: H, rot: 0 },
    { id: 'ftop', x: 0, y: 0, w: W, h: g }, { id: 'btop', x: W + D, y: 0, w: W, h: g },
    { id: 's1top', x: W, y: g - sh, w: D, h: sh }, { id: 's2top', x: 2 * W + D, y: g - sh, w: D, h: sh },
    { id: 'fbot', x: 0, y: g + H, w: W, h: b }, { id: 'bbot', x: W + D, y: g + H, w: W, h: b },
    { id: 's1bot', x: W, y: g + H, w: D, h: sh }, { id: 's2bot', x: 2 * W + D, y: g + H, w: D, h: sh }
  ];
  const hinges = [
    [[W, g], [W, g + H]], [[W + D, g], [W + D, g + H]], [[2 * W + D, g], [2 * W + D, g + H]], [[2 * W + 2 * D, g], [2 * W + 2 * D, g + H]],
    [[0, g], [W, g]], [[W + D, g], [2 * W + D, g]], [[W, g], [W + D, g]], [[2 * W + D, g], [2 * W + 2 * D, g]],
    [[0, g + H], [W, g + H]], [[W + D, g + H], [2 * W + D, g + H]], [[W, g + H], [W + D, g + H]], [[2 * W + D, g + H], [2 * W + 2 * D, g + H]]
  ];
  const extra = [];
  const hw = v.handleW / 2, hh = v.handleH / 2;
  extra.push(bxRound(W / 2 - hw, g / 2 - hh, W / 2 + hw, g / 2 + hh, Math.min(hh, hw)));
  extra.push(bxRound(W + D + W / 2 - hw, g / 2 - hh, W + D + W / 2 + hw, g / 2 + hh, Math.min(hh, hw)));
  extra.push(bxRound(W / 2 - v.winW / 2, g + H * 0.4 - v.winH / 2, W / 2 + v.winW / 2, g + H * 0.4 + v.winH / 2, Math.min(v.winW, v.winH) * 0.2));
  const warn = [];
  if (D < v.mugD + 0.2 * 25.4) warn.push('The depth is too narrow for the mug. Increase the depth or use a smaller mug diameter.');
  if (W < 20 || H < 40 || g < 12) warn.push('Width, height and handle flap depth are too small.');
  if (v.winW > W - 10 || v.winH > H - 10) warn.push('The window is too large for the front panel.');
  return bxFlatten({ panels, hinges, extra, folds: [], warn });
}
// Polygon: a regular base with a wall hinged to every base edge (a star net), a glue tab on wall 0,
// and a lid hinged to the outer edge of wall 0. The walls close into a prism and the lid folds over the top.
function bxGeomPolygon(v) {
  const n = Math.max(3, Math.min(8, Math.round(v.n))), s = v.side, H = v.H, t = v.tab;
  const R = s / (2 * Math.sin(Math.PI / n)), a = s / (2 * Math.tan(Math.PI / n));
  const base = bxHexNet(R, H, 0, 0, '', true, t, n);
  const P = base.panels[0].poly;
  const m = [(P[0][0] + P[1][0]) / 2, (P[0][1] + P[1][1]) / 2], ml = Math.hypot(m[0], m[1]), n0 = [m[0] / ml, m[1] / ml];
  // the lid is the base turned 180 degrees, centred so that its edge facing the base is wall 0's outer edge
  const Ct = [n0[0] * (2 * a + H), n0[1] * (2 * a + H)];
  const top = P.map(p => [Ct[0] - p[0], Ct[1] - p[1]]);
  const tb = { x: Math.min(...top.map(q => q[0])), y: Math.min(...top.map(q => q[1])) };
  tb.w = Math.max(...top.map(q => q[0])) - tb.x; tb.h = Math.max(...top.map(q => q[1])) - tb.y;
  base.panels.push(Object.assign({ id: 'top', poly: top, fw: tb.w, fh: tb.h, rot: 0, face: 'top' }, tb));
  base.hinges.push([[P[0][0] + H * n0[0], P[0][1] + H * n0[1]], [P[1][0] + H * n0[0], P[1][1] + H * n0[1]]]);
  const warn = [];
  if (s < 20 || H < 10) warn.push('Side width must be at least 20 mm, and height at least 10 mm.');
  if (2 * (a + H) > 900) warn.push('The box is wider than the paper. Use fewer sides or a smaller size.');
  return bxFlatten({ panels: base.panels, hinges: base.hinges, extra: [], folds: [], warn, stackZ: null });
}
function bxGeom() { return BX_TYPES[BX.type].geom(BX.vals[BX.type]); }

// ---- paper ----
function bxSheet() { if (BX.paper === 'custom') return [BX.cw * 25.4, BX.ch * 25.4]; const p = BX_PAPERS.find(x => x[0] === BX.paper); return [p[1] * 25.4, p[2] * 25.4]; }
function bxPlace(g) {
  const [A, B] = bxSheet(), bw = g.bbox.x1 - g.bbox.x0, bh = g.bbox.y1 - g.bbox.y0, m = 8, gap = 10, two = BX.copies === 'two';
  const land = [Math.max(A, B), Math.min(A, B)], port = [Math.min(A, B), Math.max(A, B)];
  const fitsOne = s => bw + 2 * m <= s[0] && bh + 2 * m <= s[1];
  const side = s => 2 * bw + gap + 2 * m <= s[0] && bh + 2 * m <= s[1];     // two copies side by side
  const stack = s => bw + 2 * m <= s[0] && 2 * bh + gap + 2 * m <= s[1];   // two copies one above the other
  const fitsTwo = s => side(s) || stack(s);
  const fitsN = s => two ? fitsTwo(s) : fitsOne(s);
  const s = BX.orient === 'portrait' ? port : BX.orient === 'landscape' ? land : (fitsN(land) || !fitsN(port) ? land : port);
  const n = two && fitsTwo(s) ? 2 : 1;
  let list;
  if (n === 1) list = [{ ox: (s[0] - bw) / 2 - g.bbox.x0, oy: (s[1] - bh) / 2 - g.bbox.y0 }];
  else if (side(s)) { const x0 = (s[0] - (2 * bw + gap)) / 2 - g.bbox.x0, y = (s[1] - bh) / 2 - g.bbox.y0; list = [{ ox: x0, oy: y }, { ox: x0 + bw + gap, oy: y }]; }
  else { const x = (s[0] - bw) / 2 - g.bbox.x0, y0 = (s[1] - (2 * bh + gap)) / 2 - g.bbox.y0; list = [{ ox: x, oy: y0 }, { ox: x, oy: y0 + bh + gap }]; }
  return { sw: s[0], sh: s[1], ox: list[0].ox, oy: list[0].oy, list, copies: n, fits: fitsOne(s), bw, bh };
}
// dashes along a polyline: returns short two-point segments
function bxDash(pts, on, off) {
  const out = []; let draw = true, left = on;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], len = Math.hypot(x1 - x0, y1 - y0);
    if (!len) continue;
    const ux = (x1 - x0) / len, uy = (y1 - y0) / len; let pos = 0;
    while (pos < len - 1e-9) {
      const step = Math.min(left, len - pos), xa = x0 + ux * pos, ya = y0 + uy * pos, xb = x0 + ux * (pos + step), yb = y0 + uy * (pos + step);
      if (draw) out.push([[xa, ya], [xb, yb]]);
      pos += step; left -= step;
      if (left <= 1e-9) { draw = !draw; left = draw ? on : off; }
    }
  }
  return out;
}
const bxSolid = pts => { const out = []; for (let i = 0; i < pts.length - 1; i++) out.push([pts[i], pts[i + 1]]); return out; };

// ---- images ----
// draws an image covering a fw x fh face, centred on the origin, after the caller has moved and turned the context
function bxCover(x, img, fw, fh) {
  const r = Math.max(fw / img.naturalWidth, fh / img.naturalHeight), sw = fw / r, sh = fh / r;
  x.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, -fw / 2, -fh / 2, fw, fh);
}
// a panel as a bitmap, turned so the artwork stands upright when folded (used for PDF export)
function bxPanelCanvas(img, panel, dpi) {
  const k = dpi / 25.4, c = document.createElement('canvas');
  c.width = Math.round(panel.w * k); c.height = Math.round(panel.h * k);
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  x.translate(c.width / 2, c.height / 2); x.rotate(panel.rot * Math.PI / 180);
  bxCover(x, img, panel.fw * k, panel.fh * k);
  return c;
}

// ---- 3D preview: every template is folded from its die-line; drag to turn ----
const bxV3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
};
function bxCentroid2(pts) { let x = 0, y = 0; pts.forEach(p => { x += p[0]; y += p[1]; }); return [x / pts.length, y / pts.length]; }
// each panel gets a 3D frame (origin O, axes U and V) so that flat point (x, y) sits at O + x*U + y*V.
// The root panel lies flat; every other panel folds 90 degrees about its hinge, to the side that keeps it
// closest to the centre of the parts already folded (so walls fold up and tabs tuck in).
function bxFoldItems(g) {
  const polys = g.panels.map(bxPolyOf), cent = polys.map(bxCentroid2);
  const adj = [];
  g.hinges.forEach(h => {
    const mem = [];
    polys.forEach((pl, i) => { for (let k = 0; k < pl.length; k++) { if (bxSegOverlap(h[0], h[1], pl[k], pl[(k + 1) % pl.length])) { mem.push(i); break; } } });
    if (mem.length === 2) adj.push({ h, p: mem[0], q: mem[1] });
  });
  const T = [], comp = [];
  const c3 = (t, c) => bxV3.add(t.O, bxV3.add(bxV3.mul(t.U, c[0]), bxV3.mul(t.V, c[1])));
  const place = (root, O0, cid, V0) => {
    T[root] = { O: O0, U: [1, 0, 0], V: V0 || [0, 1, 0] }; comp[root] = cid;
    const queue = [root];
    while (queue.length) {
      const pi = queue.shift(), t = T[pi];
      adj.forEach(a => {
        if (a.p !== pi && a.q !== pi) return;
        const qi = a.p === pi ? a.q : a.p; if (T[qi]) return;
        const ha = a.h[0], hb = a.h[1], dx = hb[0] - ha[0], dy = hb[1] - ha[1], hl = Math.hypot(dx, dy); if (!hl) return;
        const e = [dx / hl, dy / hl]; let s2 = [-e[1], e[0]];
        const cq = cent[qi]; if ((cq[0] - ha[0]) * s2[0] + (cq[1] - ha[1]) * s2[1] < 0) s2 = [-s2[0], -s2[1]];
        const e3 = bxV3.add(bxV3.mul(t.U, e[0]), bxV3.mul(t.V, e[1]));
        const kN = bxV3.norm(bxV3.cross(t.U, t.V)), A3 = c3(t, ha);
        const placed = []; T.forEach((x, i) => { if (x && comp[i] === cid) placed.push(c3(x, cent[i])); });
        const ref = bxV3.mul(placed.reduce((acc, p) => bxV3.add(acc, p), [0, 0, 0]), 1 / placed.length);
        let best = null;
        [kN, bxV3.mul(kN, -1)].forEach(R => {
          const U = bxV3.add(bxV3.mul(e3, e[0]), bxV3.mul(R, s2[0])), V = bxV3.add(bxV3.mul(e3, e[1]), bxV3.mul(R, s2[1]));
          const O = bxV3.sub(A3, bxV3.add(bxV3.mul(U, ha[0]), bxV3.mul(V, ha[1])));
          const dd = bxV3.sub(c3({ O, U, V }, cq), ref), d2 = bxV3.dot(dd, dd);
          if (!best || d2 < best.d2 - 1e-9) best = { d2, U, V, O };
        });
        T[qi] = { O: best.O, U: best.U, V: best.V }; comp[qi] = cid; queue.push(qi);
      });
    }
  };
  let root = g.panels.findIndex(q => q.face === 'base');
  if (root < 0) root = g.panels.findIndex(q => q.face === 'front');
  if (root < 0) root = g.panels.reduce((bi, q, i) => (q.w * q.h > g.panels[bi].w * g.panels[bi].h ? i : bi), 0);
  place(root, [0, 0, 0], 0);
  // any piece not joined to the first one (a drawer's inner tray, say) folds on its own, set beside it
  const span = g.bbox.x1 - g.bbox.x0 + 40;
  let cid = 1, next = g.panels.findIndex((q, i) => !T[i]);
  while (next >= 0) {
    if (g.stackZ != null && cid === 1) { const c = cent[next]; place(next, [-c[0], c[1], g.stackZ], cid, [0, -1, 0]); }   // lid: centred over the base, mirrored so its walls fold down over it
    else place(next, [span * cid, 0, 0], cid);
    cid++; next = g.panels.findIndex((q, i) => !T[i]);
  }
  return g.panels.map((q, i) => ({ q, O: T[i].O, U: T[i].U, V: T[i].V }));
}
// the sleeve's two panels stand front and back of a tube of the same width
function bxSleeveItems(g) {
  const v = BX.vals.sleeve, W = v.panelW, H = v.panelH, D = W / 2;
  return g.panels.map(q => {
    const isA = q.face === 'panelA', U = isA ? [1, 0, 0] : [-1, 0, 0], V = [0, 1, 0];
    const C = isA ? [-W / 2, -H / 2, D] : [W / 2, -H / 2, -D];
    return { q, U, V, O: bxV3.sub(C, bxV3.mul(U, q.x)) };
  });
}
function bxRender3D() {
  const g = bxGeom(), st = $('bx3d'), isS = BX.type === 'sleeve';
  const items = isS ? bxSleeveItems(g) : bxFoldItems(g);
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  items.forEach(it => bxPolyOf(it.q).forEach(p => {
    const P = bxV3.add(it.O, bxV3.add(bxV3.mul(it.U, p[0]), bxV3.mul(it.V, p[1])));
    for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], P[i]); mx[i] = Math.max(mx[i], P[i]); }
  }));
  const ctr = [0, 1, 2].map(i => (mn[i] + mx[i]) / 2), size = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 1;
  items.forEach(it => { it.O = bxV3.sub(it.O, ctr); });
  const PX = Math.min(st.clientWidth || 600, st.clientHeight || 420) * 0.62 / size;
  let html = '';
  items.forEach(it => {
    const q = it.q, pts = bxPolyOf(q);
    const bx0 = Math.min(...pts.map(p => p[0])), by0 = Math.min(...pts.map(p => p[1]));
    const bx1 = Math.max(...pts.map(p => p[0])), by1 = Math.max(...pts.map(p => p[1]));
    const bw = (bx1 - bx0) * PX, bh = (by1 - by0) * PX, U = it.U, V = it.V, N = bxV3.cross(U, V);
    const tp = bxV3.mul(bxV3.add(it.O, bxV3.add(bxV3.mul(U, bx0), bxV3.mul(V, by0))), PX);
    const M = [U[0], U[1], U[2], 0, V[0], V[1], V[2], 0, N[0], N[1], N[2], 0, tp[0], tp[1], tp[2], 1];
    const loc = pts.map(p => [(p[0] - bx0) * PX, (p[1] - by0) * PX]);
    const clip = 'polygon(' + loc.map(p => p[0].toFixed(1) + 'px ' + p[1].toFixed(1) + 'px').join(',') + ')';
    const img = q.face && BX.faces[q.face];
    let inner = '';
    if (img) {
      const fw = q.fw * PX, fh = q.fh * PX, cx = (q.x + q.w / 2 - bx0) * PX, cy = (q.y + q.h / 2 - by0) * PX;
      inner = `<div class="bxp-art" style="left:${cx - fw / 2}px;top:${cy - fh / 2}px;width:${fw}px;height:${fh}px;transform:rotate(${q.rot}deg);background-image:url(${img.url})"></div>`;
    }
    const label = q.face && !img ? `<span class="bxp-lab">${bxEsc(bxFaceLabel(q.face))}</span>` : '';
    let d = '';
    if (isS) {
      g.cutL.forEach(l => {
        const inside = l.pts.every(p => p[0] >= q.x - 0.5 && p[0] <= q.x + q.w + 0.5 && p[1] >= q.y - 0.5 && p[1] <= q.y + q.h + 0.5);
        if (inside) d += 'M' + l.pts.map(p => ((p[0] - bx0) * PX).toFixed(1) + ' ' + ((p[1] - by0) * PX).toFixed(1)).join(' L');
      });
    } else {
      d = 'M' + loc.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L') + ' Z';
    }
    html += `<div class="bxp"${q.face ? ` data-face="${q.face}"` : ''} style="width:${bw}px;height:${bh}px;transform:matrix3d(${M.map(x => x.toFixed(5)).join(',')})"><div class="bxp-face" style="clip-path:${clip}">${inner}</div>${label}<svg class="bxp-ln" style="width:${bw}px;height:${bh}px" viewBox="0 0 ${bw} ${bh}"><path d="${d}" fill="none" stroke-width="1.2"/></svg></div>`;
  });
  $('bxModel').innerHTML = html;
  bxApplyTurn();
}
function bxApplyTurn() { $('bxModel').style.transform = `rotateX(${BX.rx}deg) rotateY(${BX.ry}deg)`; }

// ---- flat die-line preview ----
function bxRenderFlat() {
  const cv = $('bxCanvas'), st = $('bxFlat'), g = bxGeom(), pl = bxPlace(g), dpr = window.devicePixelRatio || 1;
  const aw = st.clientWidth - 24, ah = st.clientHeight - 24, px = Math.min(aw / pl.sw, ah / pl.sh);
  cv.style.width = Math.round(pl.sw * px) + 'px'; cv.style.height = Math.round(pl.sh * px) + 'px';
  cv.width = Math.round(pl.sw * px * dpr); cv.height = Math.round(pl.sh * px * dpr);
  const x = cv.getContext('2d'); x.setTransform(dpr * px, 0, 0, dpr * px, 0, 0);
  x.fillStyle = '#fff'; x.fillRect(0, 0, pl.sw, pl.sh);
  x.strokeStyle = 'rgba(0,0,0,.18)'; x.lineWidth = 1 / px; x.strokeRect(0, 0, pl.sw, pl.sh);
  BX.hits = [];
  const cutCol = BX.cutCol === 'black' ? '#000' : '#ec008c';
  pl.list.forEach(o => {
    g.panels.forEach(q => {
      const X = q.x + o.ox, Y = q.y + o.oy;
      if (q.face) BX.hits.push({ face: q.face, x0: X, y0: Y, x1: X + q.w, y1: Y + q.h });
      const img = q.face && BX.faces[q.face];
      if (img) {
        x.save(); x.beginPath(); x.rect(X, Y, q.w, q.h); x.clip();
        x.translate(X + q.w / 2, Y + q.h / 2); x.rotate(q.rot * Math.PI / 180); bxCover(x, img.el, q.fw, q.fh); x.restore();
      }
    });
    const line = (pts, col, dashed) => {
      x.strokeStyle = col; x.lineWidth = 0.5 / px * (col === '#000' ? 1 : 1.5);
      const segs = dashed ? bxDash(pts, 2.5, 1.5) : bxSolid(pts);
      x.beginPath(); segs.forEach(([a, b]) => { x.moveTo(a[0] + o.ox, a[1] + o.oy); x.lineTo(b[0] + o.ox, b[1] + o.oy); }); x.stroke();
    };
    g.foldL.forEach(l => line(l.pts, '#000', BX.foldStyle === 'dashed'));
    g.cutL.forEach(l => line(l.pts, cutCol, BX.cutStyle === 'dashed'));
    // crop marks at the corners of this copy
    x.strokeStyle = '#000'; x.lineWidth = 0.25 / px;
    const bx0 = g.bbox.x0 + o.ox, by0 = g.bbox.y0 + o.oy, bx1 = g.bbox.x1 + o.ox, by1 = g.bbox.y1 + o.oy, cm = 3, m = 6;
    x.beginPath();
    [[bx0, by0, -1, -1], [bx1, by0, 1, -1], [bx0, by1, -1, 1], [bx1, by1, 1, 1]].forEach(([cx, cy, sx, sy]) => {
      x.moveTo(cx + sx * cm, cy); x.lineTo(cx + sx * (cm + m), cy); x.moveTo(cx, cy + sy * cm); x.lineTo(cx, cy + sy * (cm + m));
    });
    x.stroke();
  });
  return { g, pl };
}

// ---- status, form, faces ----
function bxRenderParams() {
  if (!BX.type) { $('bxPreset').innerHTML = '<option value="">Choose a preset</option>'; $('bxPreset').value = ''; $('bxPreset').disabled = true; $('bxParams').innerHTML = ''; return; }
  $('bxPreset').disabled = false;
  const t = BX_TYPES[BX.type], u = BX_UNITS[BX.unit], vals = BX.vals[BX.type];
  const keep = $('bxPreset').value;
  $('bxPreset').innerHTML = '<option value="">Choose a preset</option>' + t.presets.map((p, i) => `<option value="${i}">${bxEsc(p.name)}</option>`).join('');
  $('bxPreset').value = keep;
  $('bxParams').innerHTML = t.fields.map(f => {
    const v = vals[f.k];
    if (f.kind === 'bool') return `<label class="bx-chk"><input type="checkbox" data-k="${f.k}" ${v ? 'checked' : ''}> <span>${bxEsc(f.label)}</span></label>`;
    if (f.kind === 'sel') return `<label class="bx-f" style="grid-column:span 2"><span>${bxEsc(f.label)}</span><select data-k="${f.k}">${f.opts.map(o => `<option value="${o[0]}" ${v === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></label>`;
    if (f.kind === 'int') return `<label class="bx-f"><span>${bxEsc(f.label)}</span><input data-k="${f.k}" type="text" inputmode="numeric" value="${v}"></label>`;
    return `<label class="bx-f"><span>${bxEsc(f.label)} (${u.n})</span><input data-k="${f.k}" type="text" inputmode="decimal" value="${bxShow(v)}"></label>`;
  }).join('');
}
function bxRenderFaces(g) {
  const keys = [];
  g.panels.forEach(q => { if (q.face && !keys.includes(q.face)) keys.push(q.face); });
  $('bxFaces').innerHTML = keys.map(k => {
    const img = BX.faces[k], lab = bxFaceLabel(k);
    return `<div class="bx-face"><span class="bx-thumb" style="${img ? `background-image:url(${img.url})` : ''}"></span><div class="bx-fl"><b>${lab}</b><small>${img ? 'Image set' : 'No image'}</small></div><div class="bx-acts"><button type="button" class="bx-btn" data-pick="${k}">${img ? 'Replace' : 'Choose'}</button>${img ? `<button type="button" class="bx-btn" data-clear="${k}">Remove</button>` : ''}</div></div>`;
  }).join('');
}
function bxRefresh() {
  if (!BX.type) {
    // nothing chosen yet: the preview, the die-line and export wait for a type from the list
    $('bxSummary').textContent = 'Choose a type to start';
    $('bxWarn').innerHTML = ''; $('bxWarn').hidden = true;
    $('bxCustom').hidden = BX.paper !== 'custom';
    $('bxView3').disabled = true; $('bxViewFlat').disabled = true; $('bxExport').disabled = true;
    $('bxView3').setAttribute('aria-pressed', 'false'); $('bxViewFlat').setAttribute('aria-pressed', 'false');
    $('bxFaces').innerHTML = ''; $('bxModel').innerHTML = ''; $('bxCanvas').style.width = '0px'; $('bxCanvas').style.height = '0px';
    $('bx3d').hidden = true; $('bxFlat').hidden = false;
    $('bxHint').textContent = 'Choose a type from the list to start. Then pick a preset or enter the size.';
    return;
  }
  $('bxViewFlat').disabled = false; $('bxExport').disabled = false;
  const t = BX_TYPES[BX.type], g = bxGeom(), pl = bxPlace(g);
  $('bxSummary').textContent = `Flat ${bxShow(pl.bw)} x ${bxShow(pl.bh)} ${BX.unit}` + (pl.copies > 1 ? ' (2 per sheet)' : '');
  const warn = g.warn.slice();
  if (BX.copies === 'two' && pl.copies === 1) warn.push('Two copies do not fit on this paper with their crop marks, so one is shown. Choose a larger paper or a smaller size.');
  if (!pl.fits) warn.push('The flat does not fit on this paper with its crop marks. Choose a larger paper, change the orientation, or reduce the size.');
  $('bxWarn').innerHTML = warn.map(w => `<div>${bxEsc(w)}</div>`).join('');
  $('bxWarn').hidden = !warn.length;
  $('bxCustom').hidden = BX.paper !== 'custom';
  $('bxView3').disabled = !t.is3D;
  if (!t.is3D) BX.view = 'flat';
  $('bxView3').setAttribute('aria-pressed', String(BX.view === '3d'));
  $('bxViewFlat').setAttribute('aria-pressed', String(BX.view !== '3d'));
  $('bx3d').hidden = BX.view !== '3d'; $('bxFlat').hidden = BX.view === '3d';
  $('bxHint').textContent = '3D: drag to turn, click a panel or drop an image on it. Flat die-line: click or drop an image on a panel.';
  bxRenderFaces(g);
  if (BX.view === '3d') bxRender3D(); else bxRenderFlat();
}
function bxSetFace(k, file) {
  if (!file || !/^image\//.test(file.type)) { bxToast('Choose an image file such as PNG, JPEG or WebP.'); return; }
  const r = new FileReader();
  r.onload = () => {
    const el = new Image();
    el.onload = () => { BX.faces[k] = { url: r.result, el }; bxRefresh(); bxToast(bxFaceLabel(k) + ' image added.'); };
    el.onerror = () => bxToast('That image could not be read.');
    el.src = r.result;
  };
  r.readAsDataURL(file);
}
function bxToast(t) { if (typeof toast === 'function') toast(t); }
function bxFaceAt(clientX, clientY) {
  const cv = $('bxCanvas'), r = cv.getBoundingClientRect(), g = bxGeom(), pl = bxPlace(g);
  const sx = (clientX - r.left) * pl.sw / r.width, sy = (clientY - r.top) * pl.sh / r.height;
  const hit = BX.hits.find(h => sx >= h.x0 && sx <= h.x1 && sy >= h.y0 && sy <= h.y1);
  return hit ? hit.face : null;
}

// ---- PDF die-line export ----
// ---- export: one list of lines and images in sheet millimetres, written as PDF, SVG, DXF or PNG ----
function bxPrims(g) {
  const pl = bxPlace(g), lines = [], images = [];
  const add = (lst, layer, dashed, o) => lst.forEach(l => {
    const pts = l.pts.map(([a, b]) => [a + o.ox, b + o.oy]);
    (dashed ? bxDash(pts, 2.5, 1.5) : bxSolid(pts)).forEach(([p1, p2]) => lines.push({ a: p1, b: p2, layer, dashed }));
  });
  pl.list.forEach(o => {
    add(g.foldL, 'FOLD', BX.foldStyle === 'dashed', o);
    add(g.cutL, 'CUT', BX.cutStyle === 'dashed', o);
    g.panels.forEach(q => { const img = q.face && BX.faces[q.face]; if (img) images.push({ q, img, X: q.x + o.ox, Y: q.y + o.oy }); });
    const bx0 = g.bbox.x0 + o.ox, by0 = g.bbox.y0 + o.oy, bx1 = g.bbox.x1 + o.ox, by1 = g.bbox.y1 + o.oy, cm = 3, m = 6;
    [[bx0, by0, -1, -1], [bx1, by0, 1, -1], [bx0, by1, -1, 1], [bx1, by1, 1, 1]].forEach(([cx, cy, sx, sy]) => {
      lines.push({ a: [cx + sx * cm, cy], b: [cx + sx * (cm + m), cy], layer: 'MARKS', dashed: false });
      lines.push({ a: [cx, cy + sy * cm], b: [cx, cy + sy * (cm + m)], layer: 'MARKS', dashed: false });
    });
  });
  return { sw: pl.sw, sh: pl.sh, lines, images, cutRGB: BX.cutCol === 'black' ? [0, 0, 0] : [236, 0, 140] };
}
function bxBaseName() { return BX_TYPES[BX.type].name.replace(/[()]/g, '').trim().replace(/\s+/g, '-') + '-die-line'; }
function bxColourOf(layer, P) { return layer === 'CUT' ? P.cutRGB : [0, 0, 0]; }
async function bxWritePDF(P) {
  const mm = v => v * 72 / 25.4;
  const doc = await PDFLib.PDFDocument.create(), page = doc.addPage([mm(P.sw), mm(P.sh)]);
  const Y = (y, h = 0) => mm(P.sh - y - h), black = PDFLib.rgb(0, 0, 0), cut = PDFLib.rgb(P.cutRGB[0] / 255, P.cutRGB[1] / 255, P.cutRGB[2] / 255);
  for (const im of P.images) {
    const c = bxPanelCanvas(im.img.el, im.q, 200), bytes = Uint8Array.from(atob(c.toDataURL('image/jpeg', 0.92).split(',')[1]), ch => ch.charCodeAt(0));
    const emb = await doc.embedJpg(bytes);
    page.drawImage(emb, { x: mm(im.X), y: Y(im.Y, im.q.h), width: mm(im.q.w), height: mm(im.q.h) });
  }
  P.lines.filter(l => l.layer === 'FOLD').concat(P.lines.filter(l => l.layer === 'CUT'), P.lines.filter(l => l.layer === 'MARKS')).forEach(l => {
    const col = l.layer === 'CUT' ? cut : black;
    page.drawLine({ start: { x: mm(l.a[0]), y: Y(l.a[1]) }, end: { x: mm(l.b[0]), y: Y(l.b[1]) }, thickness: l.layer === 'CUT' ? 0.75 : l.layer === 'FOLD' ? 0.5 : 0.25, color: col });
  });
  return { bytes: await doc.save(), ext: 'pdf', mime: 'application/pdf' };
}
function bxWriteSVG(P) {
  const f = v => (+v).toFixed(3), dataUrl = async im => im;
  let out = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${f(P.sw)}mm" height="${f(P.sh)}mm" viewBox="0 0 ${f(P.sw)} ${f(P.sh)}">\n`;
  P.images.forEach(im => {
    const c = bxPanelCanvas(im.img.el, im.q, 200);
    out += `<image x="${f(im.X)}" y="${f(im.Y)}" width="${f(im.q.w)}" height="${f(im.q.h)}" preserveAspectRatio="none" xlink:href="${c.toDataURL('image/png')}"/>\n`;
  });
  ['FOLD', 'CUT', 'MARKS'].forEach(layer => {
    const col = layer === 'MARKS' ? '#000' : `rgb(${bxColourOf(layer, P).join(',')})`, w = layer === 'CUT' ? 0.2 : layer === 'FOLD' ? 0.15 : 0.1;
    out += `<g id="${layer.toLowerCase()}" fill="none" stroke="${col}" stroke-width="${w}">\n`;
    P.lines.filter(l => l.layer === layer).forEach(l => {
      out += `<line x1="${f(l.a[0])}" y1="${f(l.a[1])}" x2="${f(l.b[0])}" y2="${f(l.b[1])}"${l.dashed ? ' stroke-dasharray="2.5 1.5"' : ''}/>\n`;
    });
    out += '</g>\n';
  });
  out += '</svg>\n';
  return { bytes: out, ext: 'svg', mime: 'image/svg+xml' };
}
function bxWriteDXF(P) {
  // AutoCAD R12 ASCII: lines on layers CUT (cut colour), FOLD and MARKS, in millimetres. Artwork is not written.
  const L = [];
  const push = (...v) => v.forEach(x => L.push(String(x)));
  push(0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC');
  push(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER', 70, 3);
  const layer = (n, c) => push(0, 'LAYER', 2, n, 70, 0, 62, c, 6, 'CONTINUOUS');
  layer('CUT', P.cutRGB[0] === 0 ? 7 : 6); layer('FOLD', 5); layer('MARKS', 7);
  push(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
  P.lines.forEach(l => push(0, 'LINE', 8, l.layer, 10, l.a[0].toFixed(4), 20, (P.sh - l.a[1]).toFixed(4), 30, 0, 11, l.b[0].toFixed(4), 21, (P.sh - l.b[1]).toFixed(4), 31, 0));
  push(0, 'ENDSEC', 0, 'EOF');
  return { bytes: L.join('\n') + '\n', ext: 'dxf', mime: 'application/dxf' };
}
async function bxWritePNG(P) {
  const dpi = 300, k = dpi / 25.4, cv = document.createElement('canvas');
  cv.width = Math.round(P.sw * k); cv.height = Math.round(P.sh * k);
  const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height);
  x.setTransform(k, 0, 0, k, 0, 0);
  P.images.forEach(im => { x.save(); x.beginPath(); x.rect(im.X, im.Y, im.q.w, im.q.h); x.clip(); x.translate(im.X + im.q.w / 2, im.Y + im.q.h / 2); x.rotate(im.q.rot * Math.PI / 180); bxCover(x, im.img.el, im.q.fw, im.q.fh); x.restore(); });
  ['FOLD', 'CUT', 'MARKS'].forEach(layer => {
    x.strokeStyle = layer === 'CUT' ? `rgb(${P.cutRGB.join(',')})` : '#000';
    x.lineWidth = layer === 'CUT' ? 0.2 : layer === 'FOLD' ? 0.15 : 0.1;
    x.beginPath();
    P.lines.filter(l => l.layer === layer).forEach(l => { x.moveTo(l.a[0], l.a[1]); x.lineTo(l.b[0], l.b[1]); });
    x.stroke();
  });
  const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), ext: 'png', mime: 'image/png' };
}
async function bxExport() {
  if (!BX.type) return;
  const fmt = ($('bxFormat') && $('bxFormat').value) || 'pdf';
  if (fmt === 'pdf' && typeof PDFLib === 'undefined') { bxToast('The PDF library is not loaded.'); return; }
  const P = bxPrims(bxGeom());
  const out = fmt === 'pdf' ? await bxWritePDF(P) : fmt === 'svg' ? bxWriteSVG(P) : fmt === 'dxf' ? bxWriteDXF(P) : await bxWritePNG(P);
  await saveFile(bxBaseName() + '.' + out.ext, out.bytes, out.mime);
}

const BX_ICON = {tray:'▽',caddy:'◒',lidbox:'⬚',tuck:'⊏',slitlock:'⊓',sleeve:'⊐',tuckend:'⊔',handle:'⌂',drawer:'⊠',polygon:'⬡',noglue:'◇',snaplock:'⊕',envelope:'✉',shoebox:'⬓',hexbox:'⬢',pillow:'◠',mugcaddy:'◍'};
function bxTypeOptions() {
  const keys = Object.keys(BX_TYPES);
  $('bxType').innerHTML = '<option value="">Choose a type</option>' + keys.map(k => `<option value="${k}">${BX_ICON[k] || ''}  ${bxEsc(BX_TYPES[k].name)}</option>`).join('');
  $('bxType').value = BX.type;
}

// ---- wiring ----
function bxInit() {
  bxTypeOptions();
  $('bxPaper').innerHTML = BX_PAPERS.map(p => `<option value="${p[0]}">${p[3]}</option>`).join('');
  $('bxType').value = BX.type; $('bxUnit').value = BX.unit; $('bxPaper').value = BX.paper; $('bxOrient').value = BX.orient; $('bxCopies').value = BX.copies;
  $('bxCutStyle').value = BX.cutStyle; $('bxFoldStyle').value = BX.foldStyle; $('bxCutCol').value = BX.cutCol;
  $('bxCW').value = BX.cw; $('bxCH').value = BX.ch;
  $('bxType').addEventListener('change', e => { BX.type = e.target.value; $('bxPreset').value = ''; bxRenderParams(); bxRefresh(); });
  $('bxPreset').addEventListener('change', e => {
    const idx = e.target.value; if (idx === '') return;
    const t = BX_TYPES[BX.type], pr = t.presets[+idx], vals = {};
    Object.assign(vals, bxDefaults(BX.type));
    Object.keys(pr.v).forEach(k => { const f = bxField(BX.type, k); vals[k] = f && f.kind === 'len' ? pr.v[k] * 25.4 : pr.v[k]; });
    BX.vals[BX.type] = vals; bxRenderParams(); bxRefresh();
  });
  $('bxParams').addEventListener('change', e => {
    const k = e.target.dataset.k; if (!k) return;
    const f = bxField(BX.type, k), el = e.target; let v;
    if (f.kind === 'bool') v = el.checked;
    else if (f.kind === 'sel') v = el.value;
    else if (f.kind === 'int') { v = Math.round(parseFloat(el.value)); if (!Number.isFinite(v)) v = BX.vals[BX.type][k]; v = Math.max(f.min, Math.min(f.max, v)); el.value = v; }
    else { const n = parseFloat(String(el.value).replace(',', '.')); if (!Number.isFinite(n) || n < 0) { el.value = bxShow(BX.vals[BX.type][k]); return; } v = bxMM(n); }
    BX.vals[BX.type][k] = v; bxRefresh();
  });
  $('bxUnit').addEventListener('change', e => { BX.unit = e.target.value; bxRenderParams(); bxRefresh(); });
  $('bxCutStyle').addEventListener('change', e => { BX.cutStyle = e.target.value; bxRefresh(); });
  $('bxFoldStyle').addEventListener('change', e => { BX.foldStyle = e.target.value; bxRefresh(); });
  $('bxCutCol').addEventListener('change', e => { BX.cutCol = e.target.value; bxRefresh(); });
  $('bxPaper').addEventListener('change', e => { BX.paper = e.target.value; bxRefresh(); });
  $('bxCW').addEventListener('change', e => { BX.cw = parseFloat(e.target.value) || BX.cw; bxRefresh(); });
  $('bxCH').addEventListener('change', e => { BX.ch = parseFloat(e.target.value) || BX.ch; bxRefresh(); });
  $('bxOrient').addEventListener('change', e => { BX.orient = e.target.value; bxRefresh(); });
  $('bxCopies').addEventListener('change', e => { BX.copies = e.target.value; bxRefresh(); });
  $('bxView3').addEventListener('click', () => { BX.view = '3d'; bxRefresh(); });
  $('bxViewFlat').addEventListener('click', () => { BX.view = 'flat'; bxRefresh(); });
  $('bxExport').addEventListener('click', bxExport);
  $('bxTurnL').addEventListener('click', () => { BX.ry -= 15; bxApplyTurn(); });
  $('bxTurnR').addEventListener('click', () => { BX.ry += 15; bxApplyTurn(); });
  $('bxReset').addEventListener('click', () => { BX.rx = -20; BX.ry = 35; bxApplyTurn(); });
  // choosing images
  $('bxFaces').addEventListener('click', e => {
    const pick = e.target.closest('[data-pick]'), clr = e.target.closest('[data-clear]');
    if (pick) { BX.pendingFace = pick.dataset.pick; $('bxFileIn').click(); }
    if (clr) { delete BX.faces[clr.dataset.clear]; bxRefresh(); }
  });
  $('bxFileIn').addEventListener('change', e => { if (BX.pendingFace) bxSetFace(BX.pendingFace, e.target.files[0]); e.target.value = ''; });
  // the 3D box: drag to turn, click a face to choose an image, drop an image on a face
  const st = $('bx3d'); let moved = 0;
  st.addEventListener('pointerdown', e => { BX.drag = { x: e.clientX, y: e.clientY, rx: BX.rx, ry: BX.ry }; moved = 0; });
  window.addEventListener('pointermove', e => {
    if (!BX.drag) return;
    const dx = e.clientX - BX.drag.x, dy = e.clientY - BX.drag.y; moved = Math.max(moved, Math.abs(dx) + Math.abs(dy));
    BX.ry = BX.drag.ry + dx * 0.4; BX.rx = Math.max(-89, Math.min(89, BX.drag.rx - dy * 0.4)); bxApplyTurn();
  });
  window.addEventListener('pointerup', () => { BX.drag = null; });
  st.addEventListener('click', e => {
    if (moved > 4) return;
    const f = e.target.closest('[data-face]'); if (f) { BX.pendingFace = f.dataset.face; $('bxFileIn').click(); }
  });
  const dropOn = el => {
    el.addEventListener('dragover', e => { e.preventDefault(); });
    el.addEventListener('drop', e => {
      e.preventDefault();
      const f = e.target.closest && e.target.closest('[data-face]'), face = f ? f.dataset.face : (el.id === 'bxCanvas' ? bxFaceAt(e.clientX, e.clientY) : null);
      const file = e.dataTransfer.files && e.dataTransfer.files[0];
      if (face && file) bxSetFace(face, file); else if (file) bxToast('Drop the image onto one of the faces.');
    });
  };
  dropOn($('bx3d')); dropOn($('bxCanvas'));
  $('bxCanvas').addEventListener('click', e => { const face = bxFaceAt(e.clientX, e.clientY); if (face) { BX.pendingFace = face; $('bxFileIn').click(); } });
  window.addEventListener('resize', () => bxRefresh());
  bxRenderParams(); bxRefresh();
}
if (typeof MODE !== 'undefined' && MODE === 'box') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bxInit); else bxInit(); }
