/* Imposition Tool - imposition engine (works in the browser and in Node with pdf-lib) */
(function (root) {
'use strict';
const IN = 72;
const TOL = 0.1;
const STANDARD = [[3.5,2],[2,3.5],[4,6],[6,4],[5,7],[7,5],[4.25,5.5],[5.5,4.25],[5.5,8.5],[8.5,5.5],
  [8.5,11],[11,8.5],[11,17],[17,11],[12,18],[18,12],[4,9],[9,4],[3.94,7.87],[7.87,3.94],[5,5],[4,4],[3,3],[2,6],[6,2],[2,8],[8,2]];

const mul = (A, B) => [A[0]*B[0]+A[2]*B[1], A[1]*B[0]+A[3]*B[1], A[0]*B[2]+A[2]*B[3], A[1]*B[2]+A[3]*B[3],
  A[0]*B[4]+A[2]*B[5]+A[4], A[1]*B[4]+A[3]*B[5]+A[5]];
const T = (x, y) => [1,0,0,1,x,y];
const S = (sx, sy) => [sx,0,0,sy,0,0];
const apply = (m, x, y) => [m[0]*x+m[2]*y+m[4], m[1]*x+m[3]*y+m[5]];
const g = v => +(+v).toFixed(4) + '';
/* display units: every length is stored in inches; these only format and parse what the person sees */
const UNITS = { in: { f: 1, d: 4, s: '"', name: 'in' }, mm: { f: 25.4, d: 1, s: ' mm', name: 'mm' }, cm: { f: 2.54, d: 2, s: ' cm', name: 'cm' } };
let UNIT = 'in';
const fmtN = (inches, u) => { const c = UNITS[u || UNIT]; let t = (+inches * c.f).toFixed(c.d); if (t.indexOf('.') >= 0) t = t.replace(/\.?0+$/, ''); return t === '-0' || t === '' ? '0' : t; };
const uq = inches => fmtN(inches) + UNITS[UNIT].s;
const inch = pt => uq(pt / IN);
const unitName = () => ({ in: 'Inches', mm: 'Millimetres', cm: 'Centimetres' })[UNIT];
const parseN = (text, u) => { const c = UNITS[u || UNIT]; return (parseFloat(text) || 0) / c.f; };
const sheetName = (w, h) => g(w / IN) + 'x' + g(h / IN);

function make(PDFLib, FK) {
  const { PDFDocument, StandardFonts, PDFName, PDFNumber, PDFArray, cmyk, degrees,
    pushGraphicsState, popGraphicsState, concatTransformationMatrix, drawObject,
    rectangle, clip, endPath } = PDFLib;
  const REG = cmyk(1, 1, 1, 1), BLACK = cmyk(0, 0, 0, 1);

  /* ---------- reading source pages ---------- */
  function rawBox(page, key) {
    const a = page.node.lookup(PDFName.of(key));
    if (!a || !(a instanceof PDFArray)) return null;
    const v = a.asArray().map(n => n.asNumber ? n.asNumber() : +n.toString());
    return [Math.min(v[0], v[2]), Math.min(v[1], v[3]), Math.max(v[0], v[2]), Math.max(v[1], v[3])];
  }
  function geom(page, extraRot) {
    const m = page.getMediaBox();
    const mb = [m.x, m.y, m.x + m.width, m.y + m.height];
    const W = mb[2] - mb[0], H = mb[3] - mb[1];
    let rot = (((page.getRotation().angle + (extraRot || 0)) % 360) + 360) % 360;
    const x0 = mb[0], y0 = mb[1];
    const R = rot === 90 ? [0,-1,1,0,-y0,W+x0] : rot === 180 ? [-1,0,0,-1,W+x0,H+y0]
            : rot === 270 ? [0,1,-1,0,H+y0,-x0] : [1,0,0,1,-x0,-y0];
    const tb0 = rawBox(page, 'TrimBox') || rawBox(page, 'CropBox') || mb;
    const bb0 = rawBox(page, 'BleedBox');
    const tr = box => { const p = [apply(R, box[0], box[1]), apply(R, box[2], box[3])];
      return [Math.min(p[0][0], p[1][0]), Math.min(p[0][1], p[1][1]), Math.max(p[0][0], p[1][0]), Math.max(p[0][1], p[1][1])]; };
    const t = tr(tb0), mv = tr(mb), bbx = bb0 ? tr(bb0) : null;
    let o = (bbx && Math.min(t[0]-bbx[0], t[1]-bbx[1], bbx[2]-t[2], bbx[3]-t[3]) > TOL) ? bbx : mv;
    o = [Math.max(o[0], mv[0]), Math.max(o[1], mv[1]), Math.min(o[2], mv[2]), Math.min(o[3], mv[3])];
    const e = Math.max(0, Math.min(t[0]-o[0], t[1]-o[1], o[2]-t[2], o[3]-t[3]));
    return { R, mb, trim: t, art: o, e, TW: t[2]-t[0], TH: t[3]-t[1], rot };
  }
  function hasContent(page) {
    const c = page.node.Contents();
    if (!c) return false;
    if (c instanceof PDFArray) return c.size() > 0;
    return true;
  }

  /* ---------- the job ---------- */
  class Job {
    constructor() { this.out = null; this.font = null; this.bold = null; }
    async init() {
      this.out = await PDFDocument.create();
      this.out.setTitle('Imposition Tool output');
      this.out.setProducer('Imposition Tool');
      this.out.setCreator('Imposition Tool');
      this.font = await this.out.embedFont(StandardFonts.Helvetica);
      this.bold = await this.out.embedFont(StandardFonts.HelveticaBold);
      this.ital = await this.out.embedFont(StandardFonts.HelveticaBoldOblique);
      this.n = 0;
    }
    form(ops, bbox, xobjects, fonts) {
      const ctx = this.out.context;
      const res = fonts ? ctx.obj({ XObject: ctx.obj(xobjects || {}), Font: ctx.obj(fonts) }) : ctx.obj({ XObject: ctx.obj(xobjects || {}) });
      const f = ctx.formXObject(ops, { BBox: bbox, Matrix: [1,0,0,1,0,0], Resources: res });
      return ctx.register(f);
    }
    /* ---------- data merge: text drawn on top of a prepared piece ---------- */
    // fonts installed on the computer are drawn as vector outlines (any TTF / OTF / TTC works, nothing to embed)
    async fkFont(ps) {
      this.fk = this.fk || {};
      if (this.fk[ps] !== undefined) return this.fk[ps];
      try {
        if (!FK || !this.fontLoader) throw new Error('no font access');
        const bytes = await this.fontLoader(ps); let f = FK.create(bytes);
        if (f.fonts) f = f.getFont(ps) || f.fonts[0];
        this.fk[ps] = f;
      } catch (e) { this.fk[ps] = null; this.fontMissing = (this.fontMissing || new Set()); this.fontMissing.add(ps); }
      return this.fk[ps];
    }
    outlineOps(fk, str, t, base) {
      const run = fk.layout(str);
      let adv = 0; for (const p of run.positions) adv += p.xAdvance;
      let size = t.size, sc = size / fk.unitsPerEm, w = adv * sc;
      if (t.maxW > 0 && w > t.maxW) { size = size * t.maxW / w; sc = size / fk.unitsPerEm; w = t.maxW; }
      let x = base.B + t.x; if (t.align === 'c') x -= w / 2; else if (t.align === 'r') x -= w;
      const y = base.B + base.TH - t.y - size * 0.76;
      for (const ch of str) if (!/\s/.test(ch) && !fk.hasGlyphForCodePoint(ch.codePointAt(0))) this.badChars = (this.badChars || 0) + 1;
      const r = v => Math.round(v * 100) / 100;
      const ops = [pushGraphicsState(), PDFLib.setFillingRgbColor(t.color[0], t.color[1], t.color[2]), concatTransformationMatrix(sc, 0, 0, sc, x, y)];
      let pen = 0, any = false;
      run.glyphs.forEach((gl, i) => {
        const pos = run.positions[i], ox = pen + pos.xOffset, oy = pos.yOffset; let cx = 0, cy = 0;
        if (gl.id !== 0) for (const c of gl.path.commands) {
          const A = c.args;
          if (c.command === 'moveTo') { ops.push(PDFLib.moveTo(r(ox + A[0]), r(oy + A[1]))); cx = A[0]; cy = A[1]; any = true; }
          else if (c.command === 'lineTo') { ops.push(PDFLib.lineTo(r(ox + A[0]), r(oy + A[1]))); cx = A[0]; cy = A[1]; }
          else if (c.command === 'quadraticCurveTo') {   // quadratic -> cubic
            const c1x = cx + 2 / 3 * (A[0] - cx), c1y = cy + 2 / 3 * (A[1] - cy), c2x = A[2] + 2 / 3 * (A[0] - A[2]), c2y = A[3] + 2 / 3 * (A[1] - A[3]);
            ops.push(PDFLib.appendBezierCurve(r(ox + c1x), r(oy + c1y), r(ox + c2x), r(oy + c2y), r(ox + A[2]), r(oy + A[3]))); cx = A[2]; cy = A[3]; }
          else if (c.command === 'bezierCurveTo') { ops.push(PDFLib.appendBezierCurve(r(ox + A[0]), r(oy + A[1]), r(ox + A[2]), r(oy + A[3]), r(ox + A[4]), r(oy + A[5]))); cx = A[4]; cy = A[5]; }
          else if (c.command === 'closePath') ops.push(PDFLib.closePath());
        }
        pen += pos.xAdvance;
      });
      if (any) ops.push(PDFLib.fill()); else ops.push(endPath());
      ops.push(popGraphicsState());
      return ops;
    }
    async mfont(name) {
      this.fonts = this.fonts || {};
      if (name && name.startsWith('sys:')) {   // a font installed on this computer, embedded in the PDF
        if (this.fonts[name]) return this.fonts[name];
        try {
          if (!FK || !this.fontLoader) throw new Error('no font access');
          const ps = name.slice(4), bytes = await this.fontLoader(ps);
          if (!this.fkReg) { const job = this;
            this.out.registerFontkit({ create: b => { const f = FK.create(b); return f.fonts ? (f.getFont(job._ps) || f.fonts[0]) : f; } }); this.fkReg = true; }
          this._ps = ps;
          this.fonts[name] = await this.out.embedFont(bytes, { subset: bytes.length > 3e6 });
          return this.fonts[name];
        } catch (e) { this.fontMissing = (this.fontMissing || new Set()); this.fontMissing.add(name.slice(4)); return this.mfont('helv'); }
      }
      const map = { helv: StandardFonts.Helvetica, helvB: StandardFonts.HelveticaBold, times: StandardFonts.TimesRoman, timesB: StandardFonts.TimesRomanBold, cour: StandardFonts.Courier, courB: StandardFonts.CourierBold };
      if (!this.fonts[name]) this.fonts[name] = await this.out.embedFont(map[name] || StandardFonts.Helvetica);
      return this.fonts[name];
    }
    safeText(font, str) {   // standard fonts only carry Latin (WinAnsi) characters; anything else becomes '?'
      this.okChars = this.okChars || new Map();
      let out = '';
      for (const ch of String(str).replace(/[\r\n\t]+/g, ' ')) {
        const k = font.name + ch;
        if (!this.okChars.has(k)) { let ok = true;
          try { const fk = font.embedder && font.embedder.font;
            if (fk && fk.hasGlyphForCodePoint) ok = ch === ' ' || fk.hasGlyphForCodePoint(ch.codePointAt(0)); else font.encodeText(ch); } catch (e) { ok = false; }
          this.okChars.set(k, ok); }
        if (this.okChars.get(k)) out += ch; else { out += '?'; this.badChars = (this.badChars || 0) + 1; }
      }
      return out;
    }
    // texts: [{ text, x, y (pt from the trim's top-left), size, font, color [r,g,b] 0-1, align l|c|r, maxW (pt, 0 = none) }]
    async mergedPiece(base, texts) {
      const ops = base.blank ? [] : [pushGraphicsState(), drawObject('P'), popGraphicsState()];
      const fonts = {}; let k = 0;
      for (let t of texts) {
        // a text block: one or more lines, all in the same font, size and colour
        let lines = String(t.text).replace(/\r/g, '').split('\n').map(l => l.replace(/\t/g, ' '));
        if (t.skipEmpty !== false) lines = lines.filter(l => l.trim() !== '');
        if (!lines.length) continue;
        const lh = t.lineH || 1.2;
        const sys = t.font && t.font.startsWith('sys:') ? await this.fkFont(t.font.slice(4)) : null;
        let f = null, fname = null;
        if (!sys) {
          f = await this.mfont(t.font && t.font.startsWith('sys:') ? 'helv' : t.font); fname = 'MF' + (k++); fonts[fname] = f.ref;
          lines = lines.map(l => this.safeText(f, l));
        }
        const widthAt = (l, sz) => sys ? sys.layout(l).positions.reduce((a, p) => a + p.xAdvance, 0) * sz / sys.unitsPerEm : f.widthOfTextAtSize(l, sz);
        let size = t.size;
        const widest = Math.max(...lines.map(l => widthAt(l, size)));
        if (t.maxW > 0 && widest > t.maxW) size = size * t.maxW / widest;
        if (t.center) {   // the whole block in the middle of the piece (labels): this record's own width and height
          const w = Math.max(...lines.map(l => widthAt(l, size))), h = size * (1 + (lines.length - 1) * lh);
          t = { ...t, y: Math.max(0, (base.TH - h) / 2), x: t.align === 'c' ? base.TW / 2 : t.align === 'r' ? (base.TW + w) / 2 : Math.max(0, (base.TW - w) / 2) }; }
        lines.forEach((line, n) => {
          const tt = { ...t, size, y: t.y + n * size * lh, maxW: 0 };
          if (!line.trim()) return;
          if (sys) { ops.push(...this.outlineOps(sys, line, tt, base)); return; }
          const w = f.widthOfTextAtSize(line, size);
          let x = base.B + tt.x; if (tt.align === 'c') x -= w / 2; else if (tt.align === 'r') x -= w;
          const y = base.B + base.TH - tt.y - size * 0.76;
          ops.push(pushGraphicsState(), PDFLib.beginText(), PDFLib.setFillingRgbColor(t.color[0], t.color[1], t.color[2]),
            PDFLib.setFontAndSize(fname, size), PDFLib.setTextMatrix(1, 0, 0, 1, x, y), PDFLib.showText(f.encodeText(line)), PDFLib.endText(), popGraphicsState());
        });
      }
      const ref = this.form(ops, [0, 0, base.W, base.H], base.blank ? {} : { P: base.ref }, fonts);
      return { ...base, ref, blank: false, merged: true };
    }
    colorPiece(TW, TH, B, rgb) {
      const W = TW + 2*B, H = TH + 2*B;
      const ops = [pushGraphicsState(), PDFLib.setFillingRgbColor(rgb[0], rgb[1], rgb[2]), rectangle(0, 0, W, H), PDFLib.fill(), popGraphicsState()];
      return { ref: this.form(ops, [0, 0, W, H]), TW, TH, B, W, H, color: rgb };
    }
    blankPiece(TW, TH, B) { return { ref: this.form([], [0, 0, TW + 2*B, TH + 2*B]), TW, TH, B, W: TW + 2*B, H: TH + 2*B, blank: true }; }

    /* Make one source PDF page print-ready with exactly B bleed (kept / topped up / mirrored). */
    async preparePdfPage(srcPage, B, label, extraRot, rs) {
      const gm = geom(srcPage, extraRot);
      let { TW, TH, e, R } = gm;
      // A: visual page coords -> finished-trim coords (origin at the trim's lower-left)
      let A = T(-gm.trim[0], -gm.trim[1]), resNote = '';
      if (rs && rs.mode && rs.mode !== 'orig') {
        let sx, sy, w, h;
        if (rs.mode === 'pct') { sx = sy = rs.s; w = TW * sx; h = TH * sy; }
        else { w = rs.w; h = rs.h;
          if (rs.fit === 'stretch') { sx = w / TW; sy = h / TH; }
          else { sx = sy = rs.fit === 'fit' ? Math.min(w / TW, h / TH) : Math.max(w / TW, h / TH); } }
        A = mul(T(w/2, h/2), mul(S(sx, sy), T(-(gm.trim[0] + TW/2), -(gm.trim[1] + TH/2))));
        const p1 = apply(A, gm.art[0], gm.art[1]), p2 = apply(A, gm.art[2], gm.art[3]);
        e = Math.min(-Math.min(p1[0], p2[0]), -Math.min(p1[1], p2[1]), Math.max(p1[0], p2[0]) - w, Math.max(p1[1], p2[1]) - h);
        resNote = ` · resized ${uq(TW/IN)} x ${uq(TH/IN)} → ${uq(w/IN)} x ${uq(h/IN)}` + (sx === sy ? ` (${Math.round(sx*1000)/10}%)` : ' (stretched)');
        TW = w; TH = h;
      }
      const W = TW + 2*B, H = TH + 2*B;
      if (!hasContent(srcPage)) {
        const p = this.blankPiece(TW, TH, B); p.report = `${label}: blank page`; p.status = 'blank'; return p;
      }
      const emb = await this.out.embedPage(srcPage,
        { left: gm.mb[0], bottom: gm.mb[1], right: gm.mb[2], top: gm.mb[3] }, [1,0,0,1,0,0]);
      const base = mul(T(B, B), mul(A, R));
      const ops = [];
      const draw = (clipR, m) => {
        ops.push(pushGraphicsState(), rectangle(...clipR), clip(), endPath(),
          concatTransformationMatrix(...m), drawObject('S'), popGraphicsState());
      };
      let status, report;
      if (e < -TOL) {
        draw([0, 0, W, H], base); status = 'fitted';
        report = `${label}: artwork fitted inside the new size; white edges where it does not reach the trim`;
      } else if (B <= 0) {
        draw([0, 0, W, H], base); status = 'none';
        report = `${label}: placed by its trim box (no bleed)`;
      } else if (e >= B - TOL) {
        draw([0, 0, W, H], base); status = 'kept';
        report = `${label}: already has ${uq(e/IN)} bleed, kept (trimmed to ${uq(B/IN)}, marks outside dropped)`;
      } else {
        const L = B, Rt = B + TW, Bt = B, Tp = B + TH;
        const dl = 0.3;  // mirror line 0.3 pt inside the trim, so the strips tuck under the artwork with no seam
        const mx = [[[-1,0,0,1,2*(L+dl),0], 0], [[-1,0,0,1,2*(Rt-dl),0], Rt]];
        const my = [[[1,0,0,-1,0,2*(Bt+dl)], 0], [[1,0,0,-1,0,2*(Tp-dl)], Tp]];
        const O = 0.6;   // strips reach 0.6 pt under the artwork so no hairline seam shows at the trim
        for (const [m, x] of mx) draw([x === 0 ? 0 : x - O, B - O, B + O, TH + 2*O], mul(m, base));
        for (const [m, y] of my) draw([B - O, y === 0 ? 0 : y - O, TW + 2*O, B + O], mul(m, base));
        for (const [ma, x] of mx) for (const [mb_, y] of my)
          draw([x === 0 ? 0 : x - O, y === 0 ? 0 : y - O, B + O, B + O], mul([-1,0,0,-1, ma[4], mb_[5]], base));
        draw([B - e, B - e, TW + 2*e, TH + 2*e], base);
        status = e > TOL ? 'topped' : 'added';
        report = e > TOL ? `${label}: had only ${uq(e/IN)} bleed, extended to ${uq(B/IN)} by mirroring the edges`
                         : `${label}: no bleed, ${uq(B/IN)} mirror bleed added`;
      }
      const ref = this.form(ops, [0, 0, W, H], { S: emb.ref });
      return { ref, TW, TH, B, W, H, status, report: report + resNote, rot: gm.rot };
    }

    /* image already padded with mirror bleed by the caller (browser canvas); jpg/png bytes */
    async imagePiece(bytes, isPng, TW, TH, B, report) {
      const img = isPng ? await this.out.embedPng(bytes) : await this.out.embedJpg(bytes);
      const W = TW + 2*B, H = TH + 2*B;
      const ops = [pushGraphicsState(), concatTransformationMatrix(W, 0, 0, H, 0, 0), drawObject('I'), popGraphicsState()];
      return { ref: this.form(ops, [0, 0, W, H], { I: img.ref }), TW, TH, B, W, H, status: 'image', report };
    }

    /* Fit a piece into a finished page PW x PH (+bleed b): even scale, centred, landscape turned 90. */
    fitPiece(p, PW, PH, b, enlarge, margin) {
      const landP = p.TW > p.TH + TOL, landT = PW > PH + TOL;
      const turn = landP !== landT;
      const tw = turn ? p.TH : p.TW, th = turn ? p.TW : p.TH;
      const aw = PW - 2*(margin||0), ah = PH - 2*(margin||0);
      let s = Math.min(aw / tw, ah / th);
      if (!enlarge) s = Math.min(1, s);
      const W = PW + 2*b, H = PH + 2*b;
      // matrix: piece trim centre -> page centre
      let m = T(-(p.B + p.TW/2), -(p.B + p.TH/2));
      if (turn) m = mul([0,1,-1,0,0,0], m);
      m = mul(S(s, s), m);
      m = mul(T(W/2, H/2), m);
      const ops = p.blank ? [] : [pushGraphicsState(), rectangle(0, 0, W, H), clip(), endPath(),
        concatTransformationMatrix(...m), drawObject('P'), popGraphicsState()];
      const ref = this.form(ops, [0, 0, W, H], { P: p.ref });
      return { ref, TW: PW, TH: PH, B: b, W, H, scale: s, turned: turn, blank: p.blank, srcIndex: p.srcIndex };
    }

    newSheet(SW, SH) { return this.out.addPage([SW, SH]); }
    place(page, piece, m, clipPiece, clipSheet) {
      if (piece.blank) return;
      const name = page.node.newXObject('P' + (this.n++), piece.ref);
      const ops = [pushGraphicsState()];
      if (clipSheet) ops.push(rectangle(...clipSheet), clip(), endPath());
      ops.push(concatTransformationMatrix(...m));
      if (clipPiece) ops.push(rectangle(...clipPiece), clip(), endPath());
      ops.push(drawObject(name), popGraphicsState());
      page.pushOperators(...ops);
    }
    async save() { return await this.out.save(); }
  }

  /* ---------- grid fitting (house rules) ---------- */
  function fitGrid(SW, SH, TW, TH, B, o) {
    const MINM = o.minMargin * IN;
    let best = null;
    const rots = o.allowRotate ? [false, true] : [false];
    const consider = (rot, cols, rows, gx, gy) => {
      const cw = rot ? TH : TW, ch = rot ? TW : TH;
      if (cols < 1 || rows < 1) return;
      const mx = (SW - cols*cw - (cols-1)*gx) / 2, my = (SH - rows*ch - (rows-1)*gy) / 2;
      if (mx < MINM - 1e-6 || my < MINM - 1e-6) return;
      const key = [cols*rows, Math.min(mx, my)];
      if (!best || key[0] > best.key[0] || (key[0] === best.key[0] && key[1] > best.key[1] + 1e-6))
        best = { key, rot, cols, rows, gx, gy, cw, ch, mx, my };
    };
    if (o.gaps === 'auto') {
      const STEP = IN / 16, MING = 0.125 * IN, M = Math.max(MINM, 0.5 * IN);
      const FULL = Math.max(Math.ceil(2*B/STEP - 1e-6) * STEP, MING);
      const fit = (n, piece, avail) => {
        if (n === 1) return piece <= avail ? FULL : null;
        let gg = (avail - n*piece) / (n-1);
        if (gg < -1e-6) return null;
        gg = Math.min(Math.floor(gg/STEP + 1e-6) * STEP, FULL);
        return gg >= MING - 1e-6 ? gg : null;
      };
      for (const rot of rots) {
        const cw = rot ? TH : TW, ch = rot ? TW : TH;
        for (let c = 1; c < 60; c++) { const gx = fit(c, cw, SW - 2*M); if (gx === null) break;
          for (let r = 1; r < 60; r++) { const gy = fit(r, ch, SH - 2*M); if (gy === null) break;
            if (o.cols && c !== o.cols) continue; if (o.rows && r !== o.rows) continue;
            consider(rot, c, r, gx, gy); } }
      }
    } else {
      const [g1, g2] = o.gaps.map(v => v * IN);
      for (const rot of rots) {
        const cw = rot ? TH : TW, ch = rot ? TW : TH;
        for (const [gx, gy] of (o.gapSwap ? [[g1, g2], [g2, g1]] : [[g1, g2]])) {   // g1 = horizontal gap (between columns), g2 = vertical gap (between rows)
          let cols = Math.floor((SW - 2*MINM + gx) / (cw + gx) + 1e-9);
          let rows = Math.floor((SH - 2*MINM + gy) / (ch + gy) + 1e-9);
          if (o.cols) cols = Math.min(cols, o.cols);
          if (o.rows) rows = Math.min(rows, o.rows);
          if (o.maxCount) while (cols*rows > o.maxCount && (cols > 1 || rows > 1)) { if (cols >= rows && cols > 1) cols--; else rows--; }
          consider(rot, cols, rows, gx, gy);
        }
      }
    }
    if (!best) return null;
    best.bx = best.cols === 1 ? B : Math.min(B, best.gx / 2);
    best.by = best.rows === 1 ? B : Math.min(B, best.gy / 2);
    best.count = best.cols * best.rows; best.B = B;
    return best;
  }

  /* ---------- marks, info bar, cutter numbers ---------- */
  // Trim mark settings from Settings > Trim marks (window.TM, kept in the browser): margin, length, width (pt), colour
  function markCfg() {
    const m = window.TM || {}, num = (v, d, lo, hi) => { const x = +v; return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
    return { OFF: num(m.margin, 0.125, 0, 1) * IN, LEN: num(m.length, 0.25, 0.05, 1) * IN, W: num(m.width, 0.25, 0.1, 4), col: m.color === 'black' ? BLACK : REG };
  }
  // Cutter number settings from Settings > Cutter numbers (window.TC, kept in the browser). Offsets are in inches.
  // hOff: sideways shift (for numbers beside horizontal cuts: outward from the artwork; for numbers beside vertical cuts: along the cut, right = +)
  // vOff: the other way round (for numbers beside horizontal cuts: along the cut, up = +; for numbers beside vertical cuts: outward, away from the artwork = +)
  function cutCfg() {
    const c = window.TC || {}, num = (v, d, lo, hi) => { const x = +v; return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
    const pick = (v, list, d) => list.includes(v) ? v : d;
    // older settings (Alignment Near/Center/Far) still work when the new position is not set
    const posOf = (v, map, old) => map[v] || (['near', 'center', 'far'].includes(old) ? old : 'near');
    // vertical cuts have their own offsets (vhOff along the cut, vvOff outward); older settings fall back to hOff / vOff
    return { hOff: num(c.hOff, 0, -1, 1), vOff: num(c.vOff, 0, -1, 1), vhOff: num(c.vhOff !== undefined ? c.vhOff : c.hOff, 0, -1, 1), vvOff: num(c.vvOff !== undefined ? c.vvOff : c.vOff, 0, -1, 1), size: num(c.size, 8, 5, 14), col: c.color === 'reg' ? REG : BLACK,
      rel: c.relative !== false, side: pick(c.side, ['left', 'right', 'both'], 'left'), top: pick(c.top, ['top', 'bottom', 'both'], 'top'),
      orientH: pick(c.orientH, ['auto', 'horizontal', 'vertical'], 'auto'),   // numbers beside horizontal cuts: across, turned, or automatic
      alignH: posOf(c.posH, { above: 'far', center: 'center', below: 'near' }, c.align),   // numbers beside horizontal cuts: above / centred / below the line
      alignV: posOf(c.posV, { left: 'far', center: 'center', right: 'near' }, c.align),   // numbers beside vertical cuts: left / centred / right of the line
      both: c.printOn === 'both' };
  }
  function drawTrimMarks(page, G, SW, SH) {
    const { OFF, LEN, W, col } = markCfg();
    const blockW = G.cols*G.cw + (G.cols-1)*G.gx, blockH = G.rows*G.ch + (G.rows-1)*G.gy;
    const x0 = (SW-blockW)/2, y0 = (SH-blockH)/2 + (G.dy || 0), top = y0+blockH, right = x0+blockW;
    // 7.20.8: on a tight sheet the marks share the room left between the trim and the sheet edge, so they stay visible
    const markRoom = (room, off, len) => { const total = room - 0.05*IN; if (total <= 1) return { off, len: 0 };
      const o = Math.min(off, total * 0.4); return { off: o, len: Math.min(len, total - o) }; };
    const vr = markRoom(y0, Math.min(OFF, G.by + 1.5), LEN), hr = markRoom(x0, Math.min(OFF, G.bx + 1.5), LEN);
    const offv = vr.off, lenv = vr.len, offh = hr.off, lenh = hr.len;
    const L = (a, b, c, d) => page.drawLine({ start: { x: a, y: b }, end: { x: c, y: d }, thickness: W, color: col });
    for (let c = 0; c < G.cols; c++) for (const xx of [x0 + c*(G.cw+G.gx), x0 + c*(G.cw+G.gx) + G.cw]) {
      if (lenv > 1) { L(xx, top+offv, xx, top+offv+lenv); L(xx, y0-offv, xx, y0-offv-lenv); } }
    for (let r = 0; r < G.rows; r++) for (const yy of [y0 + r*(G.ch+G.gy), y0 + r*(G.ch+G.gy) + G.ch]) {
      if (lenh > 1) { L(x0-offh, yy, x0-offh-lenh, yy); L(right+offh, yy, right+offh+lenh, yy); } }
  }
  // dashed fold marks outside the block, in line with every fold
  function drawFoldMarks(job, page, info, G, SW, SH, numbers) {
    const blockW = G.cols*G.cw + (G.cols-1)*G.gx, blockH = G.rows*G.ch + (G.rows-1)*G.gy;
    const x0 = (SW-blockW)/2, y0 = (SH-blockH)/2 + (G.dy || 0), top = y0 + blockH, right = x0 + blockW;
    const off = Math.min(0.125*IN, G.by + 1.5), len = Math.min(0.25*IN, y0 - off - 0.05*IN);
    const offh = Math.min(0.125*IN, G.bx + 1.5), lenh = Math.min(0.25*IN, x0 - offh - 0.05*IN);
    const xs = new Map(), ys = new Map();
    for (const sl of info.slots) for (const f of (sl.folds || [])) {
      if (Math.abs(f[0][0] - f[1][0]) < 0.5) xs.set(Math.round(f[0][0] * 10) / 10, f); else ys.set(Math.round(f[0][1] * 10) / 10, f);
    }
    const L = (a, b, c, d) => page.drawLine({ start: { x: a, y: b }, end: { x: c, y: d }, thickness: 0.35, color: REG, dashArray: [2, 1.5] });
    const fs = 5.5, lab = f => `${f.kind === 'perf' ? 'PERF' : 'FOLD'} ${uq(f.v / IN)}`;
    for (const [x, v] of xs) if (len > 1) { L(x, top + off, x, top + off + len); L(x, y0 - off, x, y0 - off - len);
      if (numbers) page.drawText(lab(v), { x: x + 1.5, y: top + off + Math.max(0, len - fs), size: fs, font: job.ital, color: BLACK }); }
    for (const [y, v] of ys) if (lenh > 1) { L(x0 - offh, y, x0 - offh - lenh, y); L(right + offh, y, right + offh + lenh, y);
      if (numbers) page.drawText(lab(v), { x: right + offh + Math.max(fs, lenh * 0.6), y: y + 2, size: fs, font: job.ital, color: BLACK, rotate: degrees(90) }); }
  }
  function regTargets(page, SW, SH, G) {
    const blockH = G.rows*G.ch + (G.rows-1)*G.gy, y0 = (SH-blockH)/2 + (G.dy || 0);
    const blockW = G.cols*G.cw + (G.cols-1)*G.gx, x0 = (SW-blockW)/2;
    const pts = [];
    if (x0 > 0.45*IN) { pts.push([x0/2, SH/2], [SW - x0/2, SH/2]); }
    for (const [x, y] of pts) {
      page.drawCircle({ x, y, size: 5, borderColor: REG, borderWidth: 0.3 });
      page.drawLine({ start: { x: x-8, y }, end: { x: x+8, y }, thickness: 0.3, color: REG });
      page.drawLine({ start: { x, y: y-8 }, end: { x, y: y+8 }, thickness: 0.3, color: REG });
    }
  }
  // 7.20.12: the Xerox feed for a double-sided job: Top-Top when the back flips on the long edge, Top-Bottom when it flips on the short edge
  const xeroxFeed = longEdge => `Xerox feed: ${longEdge ? 'Top-Top (flip on LONG edge)' : 'Top-Bottom (flip on SHORT edge)'}`;
  function infoBar(job, page, items, slotsX, slotW, y0) {
    const SEP = '   |   ';
    const slots = slotsX.length;
    let fs, lines;
    for (fs of [7, 6.5, 6, 5.5, 5, 4.5]) {
      const groups = Array.from({ length: slots }, () => []);
      const per = Math.ceil(items.length / slots);
      items.forEach((t, k) => groups[Math.min(Math.floor(k/per), slots-1)].push(t));
      lines = groups.map(gr => gr.join(SEP));
      if (lines.every(t => job.bold.widthOfTextAtSize(t, fs) <= slotW - 6)) break;
    }
    const yb = y0/2 - fs/2.8;
    lines.forEach((txt, col) => {
      if (!txt) return;
      const cx = slotsX[col] + slotW/2;
      if (col === 0) {
        const i = txt.indexOf(SEP);
        const first = i < 0 ? txt : txt.slice(0, i), rest = i < 0 ? '' : txt.slice(i);
        const wf = job.bold.widthOfTextAtSize(first, fs), wr = job.font.widthOfTextAtSize(rest, fs);
        const x = cx - (wf+wr)/2;
        page.drawText(first, { x, y: yb, size: fs, font: job.bold, color: BLACK });
        if (rest) page.drawText(rest, { x: x+wf, y: yb, size: fs, font: job.font, color: BLACK });
      } else {
        const w = job.font.widthOfTextAtSize(txt, fs);
        page.drawText(txt, { x: cx - w/2, y: yb, size: fs, font: job.font, color: BLACK });
      }
    });
  }
  function cutPlan(G, SW, SH, offset) {
    const sw = SW/IN, sh = SH/IN, pw = G.cw/IN, ph = G.ch/IN, gx = G.gx/IN, gy = G.gy/IN;
    const bw = G.cols*pw + (G.cols-1)*gx, bh = G.rows*ph + (G.rows-1)*gy;
    const x0 = (sw-bw)/2, t0 = (sh-bh)/2 - (G.dy || 0)/IN;
    const r3 = v => Math.round(v*1000)/1000;
    const vc = [...new Set([].concat(...Array.from({ length: G.cols }, (_, c) => [r3(x0 + c*(pw+gx)), r3(x0 + c*(pw+gx) + pw)])))].sort((a, b) => a-b);
    const hc = [...new Set([].concat(...Array.from({ length: G.rows }, (_, r) => [r3(t0 + r*(ph+gy)), r3(t0 + r*(ph+gy) + ph)])))].sort((a, b) => a-b);
    const fmt = v => (Math.floor((v + offset)*100 + 0.5 + 1e-9) / 100).toFixed(2);
    const mm = v => ((v + offset)*25.4).toFixed(1);
    // the last cut of each sequence is the finished size (+ offset): turn the strip so a cut edge is against the back gauge
    const top = hc.slice().reverse().map(fmt), left = vc.slice().reverse().map(fmt);
    const topMM = hc.slice().reverse().map(mm), leftMM = vc.slice().reverse().map(mm);
    top[top.length - 1] = fmt(ph); topMM[topMM.length - 1] = mm(ph);
    left[left.length - 1] = fmt(pw); leftMM[leftMM.length - 1] = mm(pw);
    const lab = v => uq(Math.floor((v + offset)*100 + 0.5 + 1e-9) / 100);
    const labH = y => Math.abs(y - hc[0]) < 0.002 ? lab(ph) + '*' : lab(y);
    const labV = x => Math.abs(x - vc[0]) < 0.002 ? lab(pw) + '*' : lab(x);
    return { vcuts: vc, hcuts: hc, x0, t0, fmt, mm, labH, labV, top, left, topMM, leftMM };
  }
  // Where every cutter number goes, in inches from the sheet's top-left (y down). Used by the PDF and by the preview.
  // Reference: the artwork's cut edge, or the outer end of the trim marks when "Relative to content" is off.
  // Side numbers (beside horizontal cuts): Location Left/Right; Alignment Near = starts at the cut and runs down, Far = ends at the cut and runs up.
  // Top/bottom numbers (beside vertical cuts): Location Top/Bottom; Alignment Near = starts at the cut and runs right, Far = ends at the cut and runs left.
  function cutSpotsFor(G, SW, SH, offset, trim, notes, wFn) { return cutSpotsForC(cutPlan(G, SW, SH, offset), SW, SH, trim, notes, wFn); }
  // the same placement for any list of cut positions (C from cutPlan or cutPlanFrom)
  function cutSpotsForC(C, SW, SH, trim, notes, wFn) {
    const cc = cutCfg(), mk = markCfg(), sw = SW/IN, sh = SH/IN;
    const ext = trim ? (mk.OFF + mk.LEN)/IN : 0, g0 = cc.rel ? 0.03 : 0.03 + ext;
    const L = C.vcuts[0], R = C.vcuts[C.vcuts.length - 1], T = C.hcuts[0], B = C.hcuts[C.hcuts.length - 1];
    const capIn = s => s*0.72/72;
    const note = m => { if (notes && !notes.includes(m)) notes.push(m); };
    const fs = cc.size, out = [];
    const gapsV = C.vcuts.slice(1).map((v, i) => v - C.vcuts[i]), gapMin = gapsV.length ? Math.min(...gapsV) : 99;
    // the vertical numbers are turned, so they only need room across the sheet for their height; they keep the chosen size unless two cut lines are closer than that
    const fst = gapMin >= capIn(fs) + 0.03 ? fs : fs*0.8125;
    // Location "Both sides" (7.20.11, opt-in): numbers go on each side the setting names, so every corner of the sheet gets its numbers
    const sidesH = cc.side === 'both' ? ['left', 'right'] : [cc.side], tops = cc.top === 'both' ? ['top', 'bottom'] : [cc.top];
    C.hcuts.forEach(y => sidesH.forEach(side => {
      const t = C.labH(y), w = wFn(t, fs), cap = capIn(fs);
      // across the margin (the usual way): the text reads left to right beside the cut
      const x = side === 'left' ? L - g0 - cc.hOff - w : R + g0 + cc.hOff;
      let base = cc.alignH === 'near' ? y + cap : cc.alignH === 'far' ? y : y + cap/2;
      base -= cc.vOff;
      const across = x >= 0.02 && x + w <= sw - 0.02 && base - cap >= 0.02 && base <= sh - 0.02;
      if (cc.orientH !== 'vertical' && (across || cc.orientH === 'horizontal')) {
        // 7.20.13: a number that would fall off the sheet is moved back onto it (as the Help says), so it is never left out
        const xc = Math.min(Math.max(x, 0.02), sw - 0.02 - w), bc = Math.min(Math.max(base, cap + 0.02), sh - 0.02);
        out.push({ kind: 'side', text: t, x: xc, y: bc, size: fs, yCut: y, bb: [xc, bc - cap, xc + w, bc] });
        return;
      }
      // turned (automatic, when there is no room across, or always turned): the text runs up the page in the side margin
      const colB = side === 'left' ? L - g0 - cc.hOff : R + g0 + cc.hOff + cap;   // baseline; the glyphs sit to its left
      const origin = (cc.alignH === 'near' ? y + w : cc.alignH === 'far' ? y : y + w/2) - cc.vOff;   // bottom end of the text
      const fitsTurned = colB - cap >= 0.02 && colB <= sw - 0.02 && origin - w >= 0.02 && origin <= sh - 0.02;
      // not fitting turned either: moved back onto the sheet, so the number is still printed
      const cb = Math.min(Math.max(colB, cap + 0.02), sw - 0.02), og = Math.min(Math.max(origin, w + 0.02), sh - 0.02);
      out.push({ kind: 'side', rot: true, text: t, x: cb - cap, y: og - w, size: fs, yCut: y, pdfX: cb * IN, pdfY: (sh - og) * IN });
    }));
    // numbers beside vertical cuts run up the page along the cut mark (rotated 90 degrees, reading upward)
    C.vcuts.forEach(xv => tops.forEach(top => {
      const t = C.labV(xv), w = wFn(t, fst), cap = capIn(fst);
      const b = xv + cc.vhOff + (cc.alignV === 'near' ? cap : cc.alignV === 'far' ? 0 : cap/2);   // baseline across the page; near = glyphs right of the cut, far = left
      const origin = top === 'bottom' ? B + g0 + cc.vvOff + w : T - g0 - cc.vvOff;          // bottom end of the text
      if (!(b - cap < 0.02 || b > sw - 0.02 || origin - w < 0.02 || origin > sh - 0.02)) {
        out.push({ kind: 'cross', rot: true, text: t, x: b - cap, y: origin - w, size: fst, xCut: xv, pdfX: b * IN, pdfY: (sh - origin) * IN, bb: [b - cap, origin - w, b, origin] });
        return;
      }
      // 7.20.11: the turned number has no room along a short margin (0.25 in). Print it across instead, when its height fits between the sheet edge and the trim marks.
      // the across text tries near, then far, and is never printed over a number already placed (a corner is shared with the horizontal numbers)
      const base = top === 'bottom' ? B + g0 + cc.vvOff + cap : T - g0 - cc.vvOff;              // baseline; the glyphs rise above it
      const clash = bb => out.some(o => o.bb && !(bb[2] + 0.02 <= o.bb[0] || bb[0] >= o.bb[2] + 0.02 || bb[3] + 0.02 <= o.bb[1] || bb[1] >= o.bb[3] + 0.02));
      const starts = [cc.alignV === 'far' ? 'far' : 'near', cc.alignV === 'far' ? 'near' : 'far'];
      for (const al of starts) {
        const xa = xv + cc.vhOff + (al === 'near' ? 0.02 : -w - 0.02);   // text start, left to right: near = right of the cut, far = left of it
        const bb = [xa, base - cap, xa + w, base];
        if (xa >= 0.02 && xa + w <= sw - 0.02 && base - cap >= 0.02 && base <= sh - 0.02 && !clash(bb)) {
          out.push({ kind: 'cross', text: t, x: xa, y: base, size: fst, xCut: xv, bb }); return;
        }
      }
      // no room for it at this distance: moved back onto the sheet, so it is still printed
      const xc = Math.min(Math.max(xv + cc.vhOff + 0.02, 0.02), sw - 0.02 - w), bc = Math.min(Math.max(base, cap + 0.02), sh - 0.02);
      out.push({ kind: 'cross', text: t, x: xc, y: bc, size: fst, xCut: xv, bb: [xc, bc - cap, xc + w, bc] });
    }));
    out.forEach(s => { if (s.pdfX === undefined) { s.pdfX = s.x * IN; s.pdfY = (sh - s.y) * IN; } });
    return out;
  }
  // cut positions measured from the sheet's top-left, for a job whose cuts are not one grid (booklets)
  function cutPlanFrom(vc, hc, offset) {
    const fmt = v => (Math.floor((v + offset)*100 + 0.5 + 1e-9) / 100).toFixed(2), mm = v => ((v + offset)*25.4).toFixed(1);
    const lab = v => uq(Math.floor((v + offset)*100 + 0.5 + 1e-9) / 100);
    return { vcuts: vc, hcuts: hc, x0: vc[0], t0: hc[0], fmt, mm, labH: lab, labV: lab,
      top: hc.slice().reverse().map(fmt), left: vc.slice().reverse().map(fmt), topMM: hc.slice().reverse().map(mm), leftMM: vc.slice().reverse().map(mm) };
  }
  function drawCutter(job, page, G, SW, SH, offset, notes, trim) {
    const C = cutPlan(G, SW, SH, offset);
    drawCutterC(job, page, C, SW, SH, offset, notes, trim, true);
    return C;
  }
  function drawCutterC(job, page, C, SW, SH, offset, notes, trim, instructions) {
    const cc = cutCfg(), sw = SW/IN, sh = SH/IN;
    const spots = cutSpotsForC(C, SW, SH, trim, notes, (s, f) => job.bold.widthOfTextAtSize(s, f)/IN);
    for (const s of spots) page.drawText(s.text, { x: s.pdfX, y: s.pdfY, size: s.size, font: job.bold, color: cc.col, rotate: degrees(s.rot ? 90 : 0) });
    if (!instructions) return;
    // the instruction band sits above any numbers printed beside the top margin's vertical cuts
    const T0c = C.hcuts[0];
    const tops = spots.filter(s => s.kind === 'cross'), lo = 0.03, hi = tops.length ? Math.min(T0c, Math.min(...tops.map(s => s.y)) - 0.03) : T0c;
    const sg = (offset >= 0 ? '+' : '') + uq(offset);
    const lines = [`CUTTER back-gauge settings, ${unitName()}, printed side up, incl. ${sg} cutter offset · * last cut = finished size (cut edge against the gauge)`,
      '1) TOP edge to back gauge:  ' + C.top.join(' > '),
      '2) each strip, LEFT edge to back gauge:  ' + C.left.join(' > '),
      'mm:  ' + C.topMM.join(' ') + '  |  ' + C.leftMM.join(' ')];
    const free = hi - lo - 0.12, lh = 9.5/72, mid = (lo + hi)/2;
    const put = (t, yTD, fsz, font) => { const w = font.widthOfTextAtSize(t, fsz); page.drawText(t, { x: sw*IN/2 - w/2, y: (sh - yTD)*IN, size: fsz, font, color: BLACK }); };
    if (free >= lines.length*lh + 0.05) {
      lines.forEach((t, k) => put(t, mid - lines.length*lh/2 + (k + 0.8)*lh, 7, k === 0 ? job.bold : job.font));
    } else {
      const one = 'CUT (in, printed side up): TOP edge to gauge ' + C.top.join(' > ') + '*  |  strips, LEFT edge to gauge ' + C.left.join(' > ') + '*  (* finished size)';
      let f1 = 6.5;
      while (job.font.widthOfTextAtSize(one, f1) > (sw - 0.4)*IN && f1 > 4.5) f1 -= 0.5;
      if (free >= f1/72 + 0.02) put(one, mid + f1/72*0.35, f1, job.font);
      else note_cut(notes);
    }
  }
  function T0(C) { return C.hcuts[0]; }
  function note_cut(notes) { const m = 'cutting order not printed (no room in the top margin), see the cut program panel'; if (!notes.includes(m)) notes.push(m); }

  /* ---------- binding helpers ---------- */
  const angleOf = m => ((Math.round(Math.atan2(m[1], m[0]) * 180 / Math.PI) % 360) + 360) % 360;
  // which side of the placed piece (on the sheet) is its bound edge; backs of side-bound leaves are bound on the other side
  function bindEdgeOn(m, p, rr, edge, back) {
    if (!edge) return null;
    let e0 = edge; if (back && (e0 === 'l' || e0 === 'r')) e0 = e0 === 'l' ? 'r' : 'l';
    const mid = { l: [p.B, p.B + p.TH/2], r: [p.B + p.TW, p.B + p.TH/2], b: [p.B + p.TW/2, p.B], t: [p.B + p.TW/2, p.B + p.TH] }[e0];
    const pt = apply(m, mid[0], mid[1]);
    const d = { l: Math.abs(pt[0] - rr[0]), r: Math.abs(pt[0] - rr[2]), b: Math.abs(pt[1] - rr[1]), t: Math.abs(pt[1] - rr[3]) };
    return Object.keys(d).reduce((a, k) => d[k] < d[a] ? k : a);
  }

  /* ---------- back-side geometry ---------- */
  // Through view of the printed back (looking from the front side) for the chosen flip edge.
  function throughMirror(SW, SH, shortEdge) {
    const land = SW > SH + TOL;
    const LR = (land && shortEdge) || (!land && !shortEdge);
    return LR ? [-1,0,0,1,SW,0] : [1,0,0,-1,0,SH];
  }
  function cellMatrix(G, piece, x, y) {
    const B = piece.B;
    return G.rot ? [0,1,-1,0, x + B + piece.TH, y - B] : T(x - B, y - B);
  }

  /* ---------- grid jobs: step & repeat, n-up, cut & stack ---------- */
  function sheetCandidates(o) {
    const a = o.paper[0]*IN, b = o.paper[1]*IN, W = Math.min(a, b), H = Math.max(a, b);
    if (o.orient === 'landscape') return [[H, W]];
    if (o.orient === 'portrait') return [[W, H]];
    return W === H ? [[W, H]] : [[H, W], [W, H]];
  }
  // designs: [{front: piece, back: piece|null, name}]
  // slotFn(G) -> {sheets: n, at(sheet, idx) -> design index}
  async function gridJob(job, designs, o, mode) {
    const p0 = designs[0].front;
    const B = p0.B, TW = p0.TW, TH = p0.TH;
    for (const d of designs) for (const p of [d.front, d.back]) if (p && (Math.abs(p.TW - TW) > 0.5 || Math.abs(p.TH - TH) > 0.5))
      throw new Error(`All pages must share one trim size: found ${inch(TW)} x ${inch(TH)} and ${inch(p.TW)} x ${inch(p.TH)}. Use N-up per size, or Booklet to fit pages to one size.`);
    const cands = [];
    for (const [SW, SH] of sheetCandidates(o)) {
      const G = fitGrid(SW, SH, TW, TH, B, o);
      if (!G) continue;
      if (mode.adjust) mode.adjust(G, designs.length);
      const plan = mode.plan(G, designs.length);
      cands.push({ SW, SH, G, plan, land: SW > SH });
    }
    if (!cands.length) throw new Error(`The piece (${inch(TW)} x ${inch(TH)} + bleed) does not fit on ${uq(o.paper[0])}x${uq(o.paper[1])} paper with the margins needed for trim marks. Choose a larger paper size; the design is never scaled to fit.`);
    cands.sort((a, b) => (a.plan.sheets - b.plan.sheets) || (b.G.count - a.G.count) || (b.G.key[1] - a.G.key[1]) || (b.land - a.land));
    const { SW, SH, G, plan } = cands[0];
    // a fixed point of the piece (e.g. a table tent's top fold) on the sheet's centre line
    if (o.anchorTop !== undefined && G.rows === 1) G.dy = o.anchorTop - G.ch / 2;
    const blockW = G.cols*G.cw + (G.cols-1)*G.gx, blockH = G.rows*G.ch + (G.rows-1)*G.gy;
    const x0 = (SW-blockW)/2, y0 = (SH-blockH)/2 + (G.dy || 0);
    const xs = Array.from({ length: G.cols }, (_, c) => x0 + c*(G.cw+G.gx));
    // row 0 = TOP row (reading order)
    const ys = Array.from({ length: G.rows }, (_, r) => y0 + (G.rows-1-r)*(G.ch+G.gy));
    const bxs = G.rot ? G.by : G.bx, bys = G.rot ? G.bx : G.by;
    const clipP = [B - bxs, B - bys, TW + 2*bxs, TH + 2*bys];
    const anyBack = designs.some(d => d.back);
    const shortEdge = o.rotateBack;
    const Mth = throughMirror(SW, SH, shortEdge);
    const notes = [];
    const pages = [];
    let cut = null;
    const bleedTxt = 'Bleed: ' + [...new Set([G.bx, G.by].map(v => uq(v/IN)))].sort().join(' / ');
    for (let s = 0; s < plan.sheets; s++) {
      const sides = anyBack ? ['FRONT', 'BACK'] : ['SINGLE'];
      for (const side of sides) {
        const page = job.newSheet(SW, SH);
        const back = side === 'BACK';
        const info = { side, slots: [], v: [], h: [] }; pages.push(info);
        for (let r = 0; r < G.rows; r++) for (let c = 0; c < G.cols; c++) {
          const di = plan.at(s, r*G.cols + c, r, c);
          if (di === null || di === undefined) continue;
          const d = designs[di];
          const piece = back ? d.back : d.front;
          if (!piece) continue;
          let m = cellMatrix(G, piece, xs[c], ys[r]);
          if (back) {
            if (o.rotateBack) m = mul(Mth, mul(m, [-1,0,0,1,piece.W,0]));   // flipped: turned 180, flip on SHORT edge
            else {   // not flipped: back stays upright, in the slot that lands behind its own front
              const lr = Mth[0] < 0;
              m = cellMatrix(G, piece, lr ? SW - xs[c] - G.cw : xs[c], lr ? ys[r] : SH - ys[r] - G.ch);
            }
          }
          job.place(page, piece, m, clipP);
          const q = [apply(m, piece.B, piece.B), apply(m, piece.B + TW, piece.B + TH)];
          const rr = [Math.min(q[0][0], q[1][0]), Math.min(q[0][1], q[1][1]), Math.max(q[0][0], q[1][0]), Math.max(q[0][1], q[1][1])];
          let fl = null;
          if (o.folds && o.folds.length) {   // fold lines of this piece on the sheet (backs are mirrored)
            fl = [];
            for (const fd of o.folds) { const ax = fd.axis, L = ax === 'w' ? TW : TH;
              for (const v of fd.pos) { const u = back && ax === (o.foldTurn || 'w') ? L - v : v;
                const seg = ax === 'w' ? [apply(m, piece.B + u, piece.B), apply(m, piece.B + u, piece.B + TH)] : [apply(m, piece.B, piece.B + TH - u), apply(m, piece.B + TW, piece.B + TH - u)];
                seg.v = u; seg.kind = fd.kind || 'fold'; fl.push(seg); } }
            if (o.perfGuide && !back) for (const sg of fl) if (sg.kind === 'perf')   // dotted guide printed on the ticket itself
              page.drawLine({ start: { x: sg[0][0], y: sg[0][1] }, end: { x: sg[1][0], y: sg[1][1] }, thickness: 0.5, color: BLACK, opacity: 0.55, dashArray: [2, 2] });
          }
          info.slots.push({ r: rr, label: piece.slotLabel || (piece.srcIndex ? 'Page ' + piece.srcIndex : ''),
            rot: angleOf(m), edge: bindEdgeOn(m, piece, rr, o.bindEdge, back), idx: piece.readIdx, folds: fl });
        }
        // marks + info bar (back sheet: turned with the sheet when the back is rotated)
        if (back && o.rotateBack) page.pushOperators(pushGraphicsState(), concatTransformationMatrix(-1,0,0,-1,SW,SH));
        { const xsC = [...new Set(xs.flatMap(x => [x, x + G.cw]).map(v => Math.round(v*1000)/1000))].sort((a, b) => a - b);
          const ysC = [...new Set(ys.flatMap(y => [y, y + G.ch]).map(v => Math.round(v*1000)/1000))].sort((a, b) => b - a);
          const C0 = cutPlan(G, SW, SH, o.cutterOffset);
          info.v = xsC.map(x => ({ x, label: back ? '' : C0.labV(Math.round(x / IN * 1000) / 1000) }));
          info.h = ysC.map(y => ({ y, label: back ? '' : C0.labH(Math.round((SH - y) / IN * 1000) / 1000) })); }
        if (o.trimMarks && !(back && o.trimBack === false)) drawTrimMarks(page, G, SW, SH);
        info.cut = (!back && o.cutter) ? cutSpotsFor(G, SW, SH, o.cutterOffset, o.trimMarks, [], (s, f) => s.length * 0.58 * f / 72) : null;
        if (o.foldMarks && o.folds) drawFoldMarks(job, page, info, G, SW, SH, !back && o.foldNumbers !== false);
        if (o.regMarks) regTargets(page, SW, SH, G);
        if (o.infoBar) {
          const tag = mode.tag(s, plan, side);
          const items = [`${tag}${side} SIDE`, `${o.sizeName || 'Size'}: ${inch(TW)} x ${inch(TH)}`,
            `Sheet: ${inch(SW)} x ${inch(SH)}  |  ${G.count} ${mode.countWord || 'per sheet'}`,
            `Gap between columns: ${inch(G.gx)}`, `Gap between rows: ${inch(G.gy)}`, bleedTxt];
          if (anyBack) items.push(...(o.rotateBack ? ['Back side rotated 180°', 'Print: 100%, flip on SHORT edge', xeroxFeed(false)] : ['Back side not rotated', 'Print: 100%, flip on LONG edge', xeroxFeed(true)]));
          else items.push('Print: 100% / Actual size');
          if (o.bindText) items.push(o.bindText);
          if (o.foldText) items.push(o.foldText);
          if (o.note) items.push(o.note);
          if (o.spotNames && o.spotNames.length) items.push(...o.spotNames.map(t => 'Spot colour: ' + t));
          if (o.finQty > 0) items.push(`Finished: ${o.finQty} pcs  |  ${G.count} per sheet  |  Print ${Math.ceil(o.finQty / G.count)} copies`);
          infoBar(job, page, items, xs, G.cw, y0);
        }
        if (mode.rowLabels && G.cols >= 1) {
          const xr = x0 + blockW + 0.04*IN + Math.min(0.125*IN, G.bx + 1.5) + Math.min(0.25*IN, x0 - Math.min(0.125*IN, G.bx + 1.5) - 0.05*IN);
          if (SW - xr > 0.3*IN) for (let r = 0; r < G.rows; r++) {
            const lab = mode.rowLabels(s, r, plan); if (!lab) continue;
            page.drawText(lab, { x: xr, y: ys[r] + G.ch/2 - 2, size: 5.5, font: job.font, color: BLACK });
          }
        }
        if (back && o.rotateBack) page.pushOperators(popGraphicsState());
        if (o.cutter && (!back || cutCfg().both)) { const cr = drawCutter(job, page, G, SW, SH, o.cutterOffset, notes, o.trimMarks && !(back && o.trimBack === false)); if (!back) cut = cr; }
      }
    }
    if (!cut) cut = cutPlan(G, SW, SH, o.cutterOffset);
    return { SW, SH, G, sheets: plan.sheets, sides: anyBack ? 2 : 1, cut, notes, x0, y0, pages, copies: o.finQty > 0 ? Math.ceil(o.finQty / G.count) : 0, perSheet: G.count };
  }

  // equal copies of every design: trim the grid so the slot count is a multiple of the design count
  function equalCopies(G, D, how) {
    const was = G.count;
    if (how === 'rows') { if (D < G.rows && G.rows % D) G.rows = Math.floor(G.rows / D) * D; }
    else if (D < G.cols*G.rows && (G.cols*G.rows) % D) {
      let best = null;
      for (let c = 1; c <= G.cols; c++) for (let r = 1; r <= G.rows; r++) if ((c*r) % D === 0) {
        const k = [c*r, Math.min(c, r)]; if (!best || k[0] > best[0] || (k[0] === best[0] && k[1] > best[1])) best = [c*r, Math.min(c, r), c, r]; }
      if (best) { G.cols = best[2]; G.rows = best[3]; }
    }
    G.count = G.cols*G.rows;
    if (G.count !== was) { G.trimmedFrom = was; G.bx = G.cols === 1 ? G.B : Math.min(G.B, G.gx/2); G.by = G.rows === 1 ? G.B : Math.min(G.B, G.gy/2); }
  }
  const modes = {
    step: designs => ({
      plan: (G) => ({ sheets: designs.length, at: (s) => s }),
      tag: (s, plan, side) => designs.length > 1 ? `DESIGN ${s+1} (${designs[s].name}) ` : '',
    }),
    nupRows: designs => ({
      countWord: 'n-up',
      adjust: (G, D) => equalCopies(G, D, 'rows'),
      // one design per row, copied across the row; a row past the last design stays empty (no design is repeated to fill it)
      plan: (G, D) => { const sheets = Math.ceil(D / G.rows);
        return { sheets, rowsPer: G.rows, at: (s, idx, r) => { const k = s*G.rows + r; return k < D ? k : null; } }; },
      tag: (s, plan) => plan.sheets > 1 ? `SHEET ${s+1} of ${plan.sheets} ` : '',
      rowLabels: (s, r, plan) => { const k = s*plan.rowsPer + r; return k < designs.length ? designs[k].name : ''; },
    }),
    nupOrder: designs => ({
      countWord: 'n-up',
      adjust: (G, D) => equalCopies(G, D, 'grid'),
      plan: (G, D) => { const sheets = Math.max(1, Math.ceil(D / G.count)); return { sheets, at: (s, idx) => (s*G.count + idx) % D }; },
      tag: (s, plan) => plan.sheets > 1 ? `SHEET ${s+1} of ${plan.sheets} ` : '',
    }),
    nupFill: designs => ({   // fill in order: each design once, in order, across the sheets; unused spots stay empty
      countWord: 'n-up',
      plan: (G, D) => { const sheets = Math.ceil(D / G.count); return { sheets, at: (s, idx) => { const k = s*G.count + idx; return k < D ? k : null; } }; },
      tag: (s, plan) => plan.sheets > 1 ? `SHEET ${s+1} of ${plan.sheets} ` : '',
    }),
    seq: designs => ({
      countWord: 'per sheet (record order)',
      plan: (G, D) => { const sheets = Math.ceil(D / G.count); return { sheets, at: (s, idx) => { const k = s*G.count + idx; return k < D ? k : null; } }; },
      tag: (s, plan) => `SHEET ${s+1} of ${plan.sheets} `,
    }),
    cutstack: designs => ({
      countWord: 'per sheet (cut & stack)',
      plan: (G, D) => { const sheets = Math.ceil(D / G.count); return { sheets, at: (s, idx) => { const k = idx*sheets + s; return k < D ? k : null; } }; },
      tag: (s, plan) => `SHEET ${s+1} of ${plan.sheets} `,
    }),
  };

  /* ---------- booklets ---------- */
  function bookletOrder(n, binding) {
    const sheets = [];
    if (binding === 'perfect') {
      for (let k = 0; k < n/4; k++) sheets.push({ front: [4*k+3, 4*k], back: [4*k+1, 4*k+2] });
    } else {
      for (let s = 0; s < n/4; s++) sheets.push({ front: [n-1-2*s, 2*s], back: [2*s+1, n-2-2*s] });
    }
    return sheets;
  }
  async function bookletJob(job, pieces, o) {
    let n = pieces.length;
    const pad = (4 - n % 4) % 4;
    const SWp = Math.max(o.paper[0], o.paper[1])*IN, SHp = Math.min(o.paper[0], o.paper[1])*IN; // landscape
    const fitMode = o.bookletMode === 'fit';
    let PW, PH;
    if (fitMode) { PW = SWp/2; PH = SHp; }
    else if (o.pageSize) { PW = o.pageSize[0]*IN; PH = o.pageSize[1]*IN; }
    else { PW = pieces[0].TW; PH = pieces[0].TH; if (PW > PH) [PW, PH] = [PH, PW]; }
    const b = fitMode ? 0 : o.bleed*IN;
    if (!fitMode && (2*PW + 0.5*IN > SWp + 1e-6 || PH + 0.5*IN > SHp + 1e-6))
      throw new Error(`An ${uq(PW/IN)}x${uq(PH/IN)} booklet needs a ${uq(2*PW/IN)}x${uq(PH/IN)} spread plus margins: it does not fit ${uq(SWp/IN)}x${uq(SHp/IN)} paper.`);
    const fitted = pieces.map(p => job.fitPiece(p, PW, PH, b, fitMode ? o.enlarge : true, fitMode ? o.printMargin*IN : 0));
    const blank = job.blankPiece(PW, PH, b);
    const all = fitted.slice();
    if (pad && o.padOff) throw new Error(`A ${o.binding === 'perfect' ? 'folded' : 'saddle-stitch'} booklet needs a multiple of 4 pages, and this job has ${pieces.length}. Tick "Add ${pad} extra page${pad > 1 ? 's' : ''}" in the Layout options, or change the pages to use.`);
    const padPiece = o.padColor ? job.colorPiece(PW, PH, b, o.padColor) : blank;
    const padAt = o.padWhere === 'afterFront' ? Math.min(1, all.length) : o.padWhere === 'end' ? all.length : Math.max(0, all.length - 1);
    if (pad) all.splice(padAt, 0, ...Array(pad).fill(padPiece));
    n = all.length;
    const order = bookletOrder(n, o.binding);
    const bpages = [], cutNotes = [];
    // coil: the gap set under Spacing (Horizontal gap) separates the two pages of each spread
    const sp = o.binding === 'coil' && o.gaps ? Math.max(0, +o.gaps[0] || 0) * IN : 0;
    if (2*PW + sp + 0.5*IN > SWp + 1e-6) throw new Error(`The spread with the ${uq(sp/IN)}" gap needs ${uq((2*PW + sp)/IN)}" plus margins: it does not fit ${uq(SWp/IN)}" paper.`);
    const x0 = (SWp - 2*PW - sp)/2, y0 = (SHp - PH)/2;
    const rotBack = fitMode ? o.rotateBackFit : o.rotateBack;
    const flipTxt = fitMode ? (rotBack ? 'LONG' : 'SHORT') : (rotBack ? 'SHORT' : 'LONG');
    const Lb = (pg, a, bb, c, d, dash) => pg.drawLine({ start: { x: a, y: bb }, end: { x: c, y: d }, thickness: 0.25, color: REG, dashArray: dash });
    const scales = new Set(fitted.map(f => Math.round(f.scale*1000)/10));
    order.forEach((sh, s) => {
      for (const side of ['FRONT', 'BACK']) {
        const page = job.newSheet(SWp, SHp);
        const info = { side, slots: [], v: [], h: [], fold: [] }; bpages.push(info);
        const pair = side === 'FRONT' ? sh.front : sh.back;
        const rot = side === 'BACK' && rotBack;
        if (rot) page.pushOperators(pushGraphicsState(), concatTransformationMatrix(-1,0,0,-1,SWp,SHp));
        const creep = (o.binding === 'perfect' ? 0 : (o.creep || 0)*IN*s);
        [0, 1].forEach(k => {
          const pc = all[pair[k]];
          const left = k === 0;
          const px = (left ? x0 + creep : x0 + PW + sp - creep);
          const m = T(px - b, y0 - b);
          const clipS = left ? [x0 - b, y0 - b, PW + b, PH + 2*b] : [x0 + PW + sp, y0 - b, PW + b, PH + 2*b];
          job.place(page, pc, m, null, clipS);
          { const l = px, bb = y0; let r = [l, bb, l + PW, bb + PH];
            if (rot) r = [SWp - r[2], SHp - r[3], SWp - r[0], SHp - r[1]];
            // coil: the holes go on the chosen bound edge of each page, as seen on the sheet
            let eg = null;
            if (o.binding === 'coil' && o.bindEdge) {
              eg = o.bindEdge;   // the chosen edge of each page; on a turned back it is the opposite side on the sheet
              if (rot) eg = { l: 'r', r: 'l', t: 'b', b: 't' }[eg];
            }
            info.slots.push({ r, edge: eg, label: pc === blank ? 'Blank' : pc === padPiece ? `Page ${pair[k] + 1} · extra` : 'Page ' + (pair[k] + 1) }); }
        });
        info.fold = o.binding === 'coil' ? [] : [SWp / 2];   // coil: no fold line on the sheet
        if (!fitMode) { info.v = [x0, x0 + 2*PW + sp].map(x => ({ x, label: '' })); info.h = [y0 + PH, y0].map(y => ({ y, label: '' })); }
        if (!fitMode) {
          const off = Math.min(markCfg().OFF, b + 1.5), len = Math.min(markCfg().LEN, y0 - off - 0.05*IN), lenh = Math.min(markCfg().LEN, x0 - off - 0.05*IN);
          const R = x0 + 2*PW + sp, Tp = y0 + PH;
          if (o.trimMarks && !(side === 'BACK' && o.trimBack === false)) {
            // 7.20.1: marks at the outer edges and at the centre, so each page shows its own finish size (PW x PH) on both sides
            const fx = x0 + PW;
            for (const xx of [x0, fx, fx + sp, R]) { Lb(page, xx, Tp+off, xx, Tp+off+len); Lb(page, xx, y0-off, xx, y0-off-len); }
            for (const yy of [y0, Tp]) { Lb(page, x0-off, yy, x0-off-lenh, yy); Lb(page, R+off, yy, R+off+lenh, yy); }
          }
          // cutter numbers: the outer trims (head, foot, fore edges); the spine fold is not cut. Back printed only when Print on = both sides.
          if (o.cutter && (side === 'FRONT' || cutCfg().both)) {
            const trimHere = !!(o.trimMarks && !(side === 'BACK' && o.trimBack === false));
            const CB = cutPlanFrom([x0 / IN, R / IN], [y0 / IN, Tp / IN], o.cutterOffset);
            // 7.20.3: a saddle booklet's cutter numbers read the finished page: its width (8.5) on one side, and its height (11)
            // and the space up to the sheet's far margin (11.5) on the other two. The cutter offset is added to each number.
            { const co = o.cutterOffset || 0, cl = v => uq(Math.floor((v + co)*100 + 0.5 + 1e-9) / 100);
              const pwI = PW/IN, phI = PH/IN, y0I = y0/IN, TpI = Tp/IN;
              CB.vcuts = [x0 / IN]; CB.labV = () => cl(pwI);
              CB.hcuts = [y0I, TpI]; CB.labH = y => cl(Math.abs(y - y0I) < 0.002 ? phI : TpI);
              CB.top = [CB.fmt(TpI), CB.fmt(phI)]; CB.left = [CB.fmt(pwI)]; }
            drawCutterC(job, page, CB, SWp, SHp, o.cutterOffset, cutNotes, trimHere, false);
            if (side === 'FRONT') info.cut = cutSpotsForC(CB, SWp, SHp, trimHere, [], (s, f) => s.length * 0.58 * f / 72);
          }
          if (o.infoBar) {
            const a = pair[0] + 1, c = pair[1] + 1;
            const lab = i => all[i] === blank ? 'blank' : all[i] === padPiece ? `${i + 1} (extra)` : String(i + 1);
            const left = [`SHEET ${s+1} of ${order.length} ${side}`, `Pages ${lab(pair[0])} | ${lab(pair[1])}`, `Page size: ${inch(PW)} x ${inch(PH)}`, `Sheet: ${inch(SWp)} x ${inch(SHp)}`];
            const right = [`Bleed: ${inch(b)}`, 'Centre marks = fold and page edge', rotBack ? 'Back rotated 180°' : 'Back not rotated', `Print: 100%, flip on ${flipTxt} edge`, xeroxFeed(flipTxt === 'LONG')];
            if (o.note) right.push(o.note);
            infoBar(job, page, [left.join('   |   '), right.join('   |   ')], [x0, x0 + PW + sp], PW, y0);
          }
        }
        if (rot) page.pushOperators(popGraphicsState());
      }
    });
    const warn = [...new Set(cutNotes)];
    const maxSheets = fitMode ? 12 : 15;
    if (o.binding !== 'perfect' && order.length > maxSheets) warn.push(`${order.length} sheets is too thick for one stapled booklet (about ${maxSheets} sheets / ${maxSheets*4} pages max). Consider splitting it into smaller booklets.`);
    return { SW: SWp, SH: SHp, sheets: order.length, sides: 2, pad, PW, PH, bleed: b, flipTxt, rotBack, scales: [...scales], warn, order, x0, y0, n, pages: bpages, blanks: all.map((p, i) => p === blank ? i : -1).filter(i => i >= 0), extras: all.map((p, i) => p === padPiece ? i : -1).filter(i => i >= 0), padAt, creepIn: o.binding === 'perfect' ? 0 : (o.creep || 0)*IN };
  }

  /* ---------- perfect-bound cover: back | spine | front on one sheet ---------- */
  // o: { paper, PW, PH, b (bleed), S (spine width), spineColor [r,g,b] 0-1, spineText, spineTextColor, spinePiece, trimMarks, infoBar, note }
  async function coverJob(job, front, back, o) {
    const { PW, PH, b, S } = o, spreadW = 2*PW + S;
    let SW = Math.max(o.paper[0], o.paper[1])*IN, SH = Math.min(o.paper[0], o.paper[1])*IN;
    const need = 0.5*IN;
    if (spreadW + need > SW + 1e-6 || PH + need > SH + 1e-6) {
      if (spreadW + need <= SH + 1e-6 && PH + need <= SW + 1e-6) [SW, SH] = [SH, SW];
      else throw new Error(`The cover spread is ${uq(spreadW/IN)} x ${uq(PH/IN)} (back + ${uq(S/IN)} spine + front) and does not fit on ${uq(o.paper[0])}x${uq(o.paper[1])} paper with room for trim marks. Choose a bigger paper for the cover.`);
    }
    const page = job.newSheet(SW, SH);
    const x0 = (SW - spreadW)/2, y0 = (SH - PH)/2, xs = x0 + PW, xf = xs + S;
    job.place(page, back, T(x0 - b, y0 - b), null, [x0 - b, y0 - b, PW + b, PH + 2*b]);
    job.place(page, front, T(xf - b, y0 - b), null, [xf, y0 - b, PW + b, PH + 2*b]);
    if (o.spinePiece) {
      const sp = o.spinePiece;
      job.place(page, sp, [S / sp.W, 0, 0, (PH + 2*b) / sp.H, xs, y0 - b], null, [xs, y0 - b, S, PH + 2*b]);
    } else {
      const c = o.spineColor || [1, 1, 1];
      page.pushOperators(pushGraphicsState(), PDFLib.setFillingRgbColor(c[0], c[1], c[2]), rectangle(xs, y0 - b, S, PH + 2*b), PDFLib.fill(), popGraphicsState());
    }
    if (o.spineText && S >= 0.18*IN) {   // reads top to bottom, centred on the spine
      const f = job.bold, txt = job.safeText(f, o.spineText);
      let size = Math.min(S * 0.55, 16); let w = f.widthOfTextAtSize(txt, size);
      const maxL = PH - 0.6*IN; if (w > maxL) { size *= maxL / w; w = maxL; }
      const tc = o.spineTextColor || [0, 0, 0];
      page.drawText(txt, { x: xs + S/2 - size*0.35, y: y0 + PH/2 + w/2, size, font: f, color: PDFLib.rgb(tc[0], tc[1], tc[2]), rotate: degrees(-90) });
    }
    const off = Math.min(markCfg().OFF, b + 1.5), len = Math.min(markCfg().LEN, y0 - off - 0.05*IN), lenh = Math.min(markCfg().LEN, x0 - off - 0.05*IN);
    const L = (a, bb, c, d, dash) => page.drawLine({ start: { x: a, y: bb }, end: { x: c, y: d }, thickness: 0.25, color: REG, dashArray: dash });
    const R = x0 + spreadW, Tp = y0 + PH;
    if (o.trimMarks !== false) {
      for (const xx of [x0, R]) { L(xx, Tp + off, xx, Tp + off + len); L(xx, y0 - off, xx, y0 - off - len); }
      for (const yy of [y0, Tp]) { L(x0 - off, yy, x0 - off - lenh, yy); L(R + off, yy, R + off + lenh, yy); }
      for (const xx of [xs, xf]) { L(xx, Tp + off, xx, Tp + off + len, [2, 2]); L(xx, y0 - off, xx, y0 - off - len, [2, 2]); }
      const lab = `SPINE ${uq(S/IN)}`, fs = 6, wl = job.ital.widthOfTextAtSize(lab, fs);
      page.drawText(lab, { x: xf + 2.5, y: Tp + off + 1, size: fs, font: job.ital, color: BLACK });
    }
    if (o.infoBar !== false) {
      const items = ['COVER', `Back | spine ${uq(S/IN)} | front`, `Finished page: ${inch(PW)} x ${inch(PH)}`, `Spread: ${inch(spreadW)} x ${inch(PH)}`,
        `Sheet: ${inch(SW)} x ${inch(SH)}`, `Bleed: ${inch(b)}`, 'Dashed marks = spine folds', 'Print: 100%, single-sided'];
      if (o.note) items.push(o.note);
      if (o.spotNames && o.spotNames.length) items.push(...o.spotNames.map(t => 'Spot colour: ' + t));
      infoBar(job, page, items, [x0, xf], PW, y0);
    }
    return { SW, SH, spreadW, S, x0, y0 };
  }

  /* ---------- single leaves, one per sheet, fitted (perfect bound / coil, no cutting) ---------- */
  async function leavesJob(job, pieces, o) {
    const land = pieces[0].TW > pieces[0].TH + TOL;
    const a = o.paper[0]*IN, b = o.paper[1]*IN;
    const SW = land ? Math.max(a, b) : Math.min(a, b), SH = land ? Math.min(a, b) : Math.max(a, b);
    const pages = [];
    for (let i = 0; i < pieces.length; i += 2) for (const side of [0, 1]) {
      const p0 = pieces[i + side]; if (!p0 && side) continue;
      const f = job.fitPiece(p0, SW, SH, 0, o.enlarge, (o.printMargin || 0)*IN);
      const page = job.newSheet(SW, SH);
      const back = side === 1;
      const m = back && o.rotateBack ? [-1,0,0,-1,SW,SH] : [1,0,0,1,0,0];
      job.place(page, f, m);
      pages.push({ side: back ? 'BACK' : 'FRONT', v: [], h: [], slots: [{ r: [0, 0, SW, SH], label: p0.slotLabel || '', rot: angleOf(m),
        edge: bindEdgeOn(m, f, [0, 0, SW, SH], o.bindEdge, back), idx: p0.readIdx }] });
    }
    return { SW, SH, sheets: Math.ceil(pieces.length / 2), sides: 2, pages, leaves: true, scales: [], warn: [] };
  }

  /* ---------- NCR (carbonless) forms: sets of 2 or 3 parts on 8.5 x 11, optional numbering ---------- */
  // parts: one fitted piece per part (no bleed, finished size). Full page = 1 form per sheet; half page = 2 forms per 8.5 x 11 sheet.
  async function ncrJob(job, parts, o) {
    const PW = parts[0].TW, PH = parts[0].TH, P = parts.length;
    let bw = PW, bh = PH, slots = [[0, 0]];
    if (o.half) { if (PW <= PH) { bw = 2 * PW; slots = [[0, 0], [PW, 0]]; } else { bh = 2 * PH; slots = [[0, PH], [0, 0]]; } }
    const per = slots.length, sheets = Math.ceil(o.qty / per);
    // the sheet: the forms centred on the chosen paper (room for trim marks and cutter numbers), or the forms' own size
    let SW = bw, SH = bh; const notes = [], room = 0.375 * IN;
    if (o.sheet) {
      const [a, b] = o.sheet;
      const fits = [[a, b], [b, a]].filter(([w, h]) => w >= bw && h >= bh)
        .sort((x, y) => Math.min((y[0] - bw) / 2, (y[1] - bh) / 2) - Math.min((x[0] - bw) / 2, (x[1] - bh) / 2));
      if (!fits.length) throw new Error(`The NCR form (${inch(bw)} x ${inch(bh)}) does not fit on that sheet. Choose a larger sheet.`);
      [SW, SH] = fits[0];
      if ((o.trimMarks || o.cutter) && Math.min((SW - bw) / 2, (SH - bh) / 2) < room) notes.push('The sheet has less room around the forms than the trim marks and cutter numbers need. Choose a larger sheet under Sheet.');
    } else if (o.trimMarks || o.cutter) notes.push('No room for trim marks or cutter numbers on a form-size sheet. Choose a larger sheet under Sheet.');
    const X0 = (SW - bw) / 2, Y0 = (SH - bh) / 2;
    const G = { cols: per === 2 && PW <= PH ? 2 : 1, rows: per === 2 && PW > PH ? 2 : 1, cw: PW, ch: PH, gx: 0, gy: 0, bx: 0, by: 0, count: per };
    const formAt = (s, j) => { if (per === 1) return s; const i = o.numOrder === 'seq' ? s * 2 + j : j * sheets + s; return i < o.qty ? i : null; };
    const N = o.num || {}, numTxt = i => (N.prefix || '') + String(N.start + i).padStart(N.digits || 0, '0');
    const seq = [];
    if (o.order === 'byPart') for (let k = 0; k < P; k++) for (let s = 0; s < sheets; s++) seq.push([s, k]);
    else for (let s = 0; s < sheets; s++) for (let k = 0; k < P; k++) seq.push([s, k]);
    const blank = job.blankPiece(PW, PH, 0), numCache = new Map(), nameCache = new Map(), pages = [];
    const numberPiece = async i => { if (!numCache.has(i)) numCache.set(i, await job.mergedPiece(blank, [{ text: numTxt(i), x: N.x, y: N.y, size: N.size, font: N.font, color: N.color, align: 'l', skipEmpty: true }])); return numCache.get(i); };
    const namePiece = async k => { const t = (o.names || [])[k]; if (!t) return null;
      if (!nameCache.has(k)) nameCache.set(k, await job.mergedPiece(blank, [{ text: t, x: PW / 2, y: PH - (o.nameY || 0.3 * IN), size: 8, font: 'helvB', color: [0, 0, 0], align: 'c' }])); return nameCache.get(k); };
    for (const [s, k] of seq) {
      const page = job.newSheet(SW, SH), info = { side: `PART ${k + 1}`, part: k, sheet: s, v: [], h: [], slots: [] };
      for (let j = 0; j < per; j++) {
        const [sx, sy] = slots[j], i = formAt(s, j), x = sx + X0, y = sy + Y0, r = [x, y, x + PW, y + PH];
        if (i === null) { info.slots.push({ r, label: 'Blank' }); continue; }
        job.place(page, parts[k], [1, 0, 0, 1, x, y]);
        const nm = await namePiece(k); if (nm) job.place(page, nm, [1, 0, 0, 1, x, y]);
        if (N.on) job.place(page, await numberPiece(i), [1, 0, 0, 1, x, y]);
        info.slots.push({ r, label: N.on ? numTxt(i) : `Set ${i + 1}`, idx: i });
      }
      if (per === 2) { if (PW <= PH) info.v = [{ x: X0 + PW, label: inch(PW) }]; else info.h = [{ y: Y0 + PH, label: inch(PH) }]; }
      if (o.trimMarks) drawTrimMarks(page, G, SW, SH);
      if (o.cutter) { const C = drawCutter(job, page, G, SW, SH, o.offset || 0, notes, !!o.trimMarks); info.cut = cutSpotsForC(C, SW, SH, !!o.trimMarks, [], (t, f) => t.length * 0.58 * f / 72); }
      pages.push(info);
    }
    return { SW, SH, sheets, sides: 1, pages, ncr: { per, PW, PH, parts: P, qty: o.qty, sheets, total: pages.length, side: PW <= PH }, scales: [], warn: [...new Set(notes)], notes: [] };
  }

  /* ---------- table tent / place card: one flat strip, faces turned so both read upright once folded ---------- */
  // from the top: face A (turned 180°) | fold | face B (upright) | fold | base (blank, may be 0)
  function tentPiece(job, a, b2, PW, PH, base, bl) {
    const W = PW + 2*bl, H = 2*PH + base + 2*bl, Fh = PH + 2*bl, ops = [], xo = {};
    if (b2 && !b2.blank) { xo.B = b2.ref; ops.push(pushGraphicsState(), rectangle(0, base > 0 ? bl + base : 0, W, base > 0 ? PH : PH + bl), clip(), endPath(),
      concatTransformationMatrix(1, 0, 0, 1, 0, base), drawObject('B'), popGraphicsState()); }
    if (a && !a.blank) { xo.A = a.ref; ops.push(pushGraphicsState(), rectangle(0, bl + base + PH, W, PH + bl), clip(), endPath(),
      concatTransformationMatrix(-1, 0, 0, -1, W, Fh + base + PH), drawObject('A'), popGraphicsState()); }
    return { ref: job.form(ops, [0, 0, W, H], xo), TW: PW, TH: 2*PH + base, B: bl, W, H, status: 'tent' };
  }

  /* ---------- table tents on a full sheet: strips run the whole sheet length, a base at each end, only lengthwise cuts ---------- */
  // per strip (top to bottom): base | fold | face A (turned 180°) | fold on the centre line | face B | fold | base
  async function tentSheetJob(job, list, o) {
    const { SW, SH, PW, PH, n, x0, B } = o, ridge = SH / 2, sheets = Math.ceil(list.length / n), pages = [];
    const G = { cols: n, rows: 1, cw: PW, ch: SH, gx: 0, gy: 0, bx: B, by: 0, count: n };
    const plan = cutPlan(G, SW, SH, o.offset || 0);
    const cutsX = Array.from({ length: n + 1 }, (_, i) => x0 + i * PW).filter(x => x > 0.5 && x < SW - 0.5);
    // back-gauge sequence: the real cuts only, widest first; the last one is the finished width (+ offset)
    const gauge = cutsX.slice().reverse().map(x => plan.fmt(x / IN)); if (gauge.length) gauge[gauge.length - 1] = plan.fmt(PW / IN);
    const gaugeTxt = gauge.map((v, k) => `${k + 1}. ${uq(v)}${k === gauge.length - 1 ? '*' : ''}`).join('  ');
    for (let s = 0; s < sheets; s++) {
      const page = job.newSheet(SW, SH), info = { side: 'SINGLE', slots: [], v: [], h: [] }; pages.push(info);
      for (let i = 0; i < n; i++) {
        const d = list[s * n + i]; if (!d) continue;
        const x = x0 + i * PW, bl = i === 0 && x0 > 1 ? B : 0, br = i === n - 1 && SW - (x + PW) > 1 ? B : 0, ops = [], xo = {};
        const W = PW + bl + br, Fh = PH + 2 * B;
        if (d.b) { xo.B = d.b.ref; ops.push(pushGraphicsState(), rectangle(0, ridge - PH - B, W, PH + B), clip(), endPath(),
          concatTransformationMatrix(1, 0, 0, 1, bl - B, ridge - PH - B), drawObject('B'), popGraphicsState()); }
        if (d.a) { xo.A = d.a.ref; ops.push(pushGraphicsState(), rectangle(0, ridge, W, PH + B), clip(), endPath(),
          concatTransformationMatrix(-1, 0, 0, -1, bl + B + PW, ridge + PH + B), drawObject('A'), popGraphicsState()); }
        if (ops.length) job.place(page, { ref: job.form(ops, [0, 0, W, SH], xo) }, [1, 0, 0, 1, x - bl, 0]);
        const folds = [ridge + PH, ridge, ridge - PH].map(y => { const sg = [[x, y], [x + PW, y]]; sg.v = SH - y; sg.kind = 'fold'; return sg; });
        info.slots.push({ r: [x, 0, x + PW, SH], label: d.label, rot: 0, edge: 'top', idx: s * n + i, folds });
      }
      info.v = cutsX.map((cx, i) => { const k = cutsX.length - 1 - i; return { x: cx, label: `${k + 1}. ${uq(gauge[k])}${k === gauge.length - 1 ? '*' : ''}` }; });
      if (o.trimMarks) for (const cx of cutsX) for (const [ya, yb] of [[SH - 0.45 * IN, SH - 0.2 * IN], [0.2 * IN, 0.45 * IN]])
        page.drawLine({ start: { x: cx, y: ya }, end: { x: cx, y: yb }, thickness: 0.35, color: REG });
      if (o.foldMarks && x0 > 0.4 * IN) drawFoldMarks(job, page, info, G, SW, SH, true);
      if (x0 > 0.45 * IN) {   // cutter numbers in the left margin (a printed note on the bases would show under the tent)
        const t = `SHEET ${s + 1}/${sheets}  ·  TABLE TENT ${inch(PW)} x ${inch(PH)}  ·  CUT (back gauge, +${uq(o.offset || 0)}): ${gaugeTxt}`;
        page.drawText(t, { x: Math.min(x0 / 2, 0.3 * IN), y: 0.6 * IN, size: 5.5, font: job.font, color: BLACK, rotate: degrees(90), maxWidth: SH - 1.2 * IN }); }
    }
    return { SW, SH, sheets, sides: 1, pages, plan, cutsX, gaugeTxt, scales: [], warn: [], notes: [] };
  }

  /* ---------- mailings: labels on a label sheet (Avery-style template), or one envelope per page ---------- */
  // T (points): pw, ph sheet; w, h label; cols, rows; top, side margins; hp, vp pitch. Pieces are label-sized, no bleed.
  async function labelsJob(job, list, T, o) {
    const per = T.cols * T.rows, start = Math.min(per - 1, Math.max(0, (o.start || 1) - 1)), pages = [];
    let pos = start, page = null, info = null;
    const outline = (pg) => { for (let r = 0; r < T.rows; r++) for (let c = 0; c < T.cols; c++) {
      const x = T.side + c * T.hp, y = T.ph - (T.top + r * T.vp) - T.h;
      if (T.round) {   // circular labels: the guide is the circle inside the label's square
        const R = T.w / 2, path = `M ${R} 0 A ${R} ${R} 0 1 0 ${-R} 0 A ${R} ${R} 0 1 0 ${R} 0`;
        pg.drawSvgPath(path, { x: x + R, y: y + R, borderColor: REG, borderWidth: 0.3, borderDashArray: [2, 2] }); continue; }
      pg.drawRectangle({ x, y, width: T.w, height: T.h, borderColor: REG, borderWidth: 0.3, borderDashArray: [2, 2] }); } };
    for (let i = 0; i < list.length; i++) {
      if (!page || pos >= per) { page = job.newSheet(T.pw, T.ph); info = { side: 'SINGLE', slots: [], v: [], h: [] }; pages.push(info); if (o.outline) outline(page); if (pages.length > 1) pos = 0; }
      const r = Math.floor(pos / T.cols), c = pos % T.cols, x = T.side + c * T.hp, y = T.ph - (T.top + r * T.vp) - T.h, p = list[i];
      job.place(page, p, [1, 0, 0, 1, x - (p.B || 0), y - (p.B || 0)]);
      info.slots.push({ r: [x, y, x + T.w, y + T.h], label: p.slotLabel || `Label ${i + 1}`, rot: 0, idx: i });
      pos++;
    }
    return { SW: T.pw, SH: T.ph, sheets: pages.length, sides: 1, pages, per, start, scales: [], warn: [], notes: [] };
  }
  async function envJob(job, list, W, H) {
    const pages = [];
    for (let i = 0; i < list.length; i++) { const page = job.newSheet(W, H), p = list[i];
      job.place(page, p, [1, 0, 0, 1, -(p.B || 0), -(p.B || 0)]);
      pages.push({ side: 'SINGLE', slots: [{ r: [0, 0, W, H], label: p.slotLabel || `Envelope ${i + 1}`, rot: 0, idx: i }], v: [], h: [] }); }
    return { SW: W, SH: H, sheets: pages.length, sides: 1, pages, scales: [], warn: [], notes: [] };
  }

  /* ---------- 1-up print-ready design (bleed stage output) ---------- */
  function designPages(job, pieces) {
    for (const p of pieces) { const page = job.newSheet(p.W, p.H); job.place(page, p, [1,0,0,1,0,0]);
      page.setTrimBox(p.B, p.B, p.TW, p.TH); page.setBleedBox(0, 0, p.W, p.H); }
  }

  const units = {
    setUnit: u => { if (UNITS[u]) UNIT = u; }, getUnit: () => UNIT, uq, fmtN, parseN, UNITS,
    un: inches => fmtN(inches), us: () => UNITS[UNIT].name, suffix: () => UNITS[UNIT].s,
    unitName };
  /* ---------- trim marks (7.20.8) ----------
     A PDF page that has crop marks but no TrimBox is split into one page per mark box, so each piece is the
     artwork inside its own marks. Marks are read from the page's drawing operators: short straight strokes that
     meet at a corner and stick out away from the trim. Pages with a real TrimBox, or with no marks, are not changed. */
  function pageText(page) {
    const ctx = page.node.context, c = page.node.get(PDFLib.PDFName.of('Contents'));
    const top = c ? ctx.lookup(c) : null;
    const refs = !top ? [] : (top instanceof PDFLib.PDFArray ? top.asArray() : [c]);
    let text = '';
    for (const r of refs) {
      const st = ctx.lookup(r);
      if (!(st instanceof PDFLib.PDFRawStream)) continue;
      const dec = PDFLib.decodePDFRawStream(st);
      const bytes = dec instanceof Uint8Array ? dec : (dec.contents || (dec.decode && dec.decode()));
      for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
      text += '\n';
    }
    return text;
  }
  function trimMarkBoxes(page) {
    const text = pageText(page);
    const tok = /\s+|%[^\r\n]*|\((?:\\.|[^\\)])*\)|<[^>]*>|\[|\]|<<|>>|\/[^\s\/\[\]()<>{}%]*|[-+]?(?:\d+\.?\d*|\.\d+)|[A-Za-z'"*]+/g;
    const stack = [], saved = [];
    let ctm = [1, 0, 0, 1, 0, 0], cur = null;
    const T = (x, y) => [ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]];
    const segs = [];
    let m;
    while ((m = tok.exec(text))) {
      const t = m[0];
      if (/^\s/.test(t) || t[0] === '%') continue;
      if (/^[-+.\d]/.test(t)) { stack.push(parseFloat(t)); continue; }
      if (!/^[A-Za-z'"*]/.test(t)) continue;
      const a = stack.slice(); stack.length = 0;
      if (t === 'q') saved.push(ctm.slice());
      else if (t === 'Q') { if (saved.length) ctm = saved.pop(); }
      else if (t === 'cm' && a.length >= 6) { const M = a.slice(-6), C = ctm;
        ctm = [M[0]*C[0] + M[1]*C[2], M[0]*C[1] + M[1]*C[3], M[2]*C[0] + M[3]*C[2], M[2]*C[1] + M[3]*C[3],
               M[4]*C[0] + M[5]*C[2] + C[4], M[4]*C[1] + M[5]*C[3] + C[5]]; }
      else if (t === 'm' && a.length >= 2) { const [x, y] = a.slice(-2); cur = T(x, y); }
      else if (t === 'l' && a.length >= 2 && cur) { const [x, y] = a.slice(-2); const p = T(x, y); segs.push([cur, p]); cur = p; }
      else if (t === 're' && a.length >= 4) { const [x, y, w, h] = a.slice(-4);
        const p0 = T(x, y), p1 = T(x + w, y), p2 = T(x + w, y + h), p3 = T(x, y + h);
        segs.push([p0, p1], [p1, p2], [p2, p3], [p3, p0]); }
    }
    const H = [], V = [];
    for (const [p, q] of segs) {
      const dx = q[0] - p[0], dy = q[1] - p[1];
      if (Math.abs(dy) < 0.01 && Math.abs(dx) >= 3 && Math.abs(dx) <= 20) H.push({ y: p[1], ends: [p[0], q[0]] });
      else if (Math.abs(dx) < 0.01 && Math.abs(dy) >= 3 && Math.abs(dy) <= 20) V.push({ x: p[0], ends: [p[1], q[1]] });
    }
    const sgn = v => (v > 0 ? 1 : v < 0 ? -1 : 0), corners = [];
    for (const h of H) for (const v of V) {
      const P = [v.x, h.y];
      const hn = h.ends.reduce((a, b) => Math.abs(a - P[0]) <= Math.abs(b - P[0]) ? a : b), hf = h.ends.find(e => e !== hn);
      const vn = v.ends.reduce((a, b) => Math.abs(a - P[1]) <= Math.abs(b - P[1]) ? a : b), vf = v.ends.find(e => e !== vn);
      if (Math.abs(hn - P[0]) > 5 || Math.abs(vn - P[1]) > 5) continue;
      if (Math.abs(hf - P[0]) < 3 || Math.abs(vf - P[1]) < 3) continue;
      if (!corners.some(c => Math.abs(c.x - P[0]) < 0.5 && Math.abs(c.y - P[1]) < 0.5))
        corners.push({ x: P[0], y: P[1], ix: -sgn(hf - P[0]), iy: -sgn(vf - P[1]) });
    }
    const has = (x, y) => corners.some(c => Math.abs(c.x - x) < 0.5 && Math.abs(c.y - y) < 0.5), rects = [];
    for (const A of corners) for (const B of corners) {
      const dx = B.x - A.x, dy = B.y - A.y;
      if (Math.abs(dx) < 10 || Math.abs(dy) < 10) continue;
      if (A.ix !== sgn(dx) || A.iy !== sgn(dy) || B.ix !== -sgn(dx) || B.iy !== -sgn(dy)) continue;
      if (!has(A.x, B.y) || !has(B.x, A.y)) continue;
      const r = [Math.min(A.x, B.x), Math.min(A.y, B.y), Math.max(A.x, B.x), Math.max(A.y, B.y)];
      const inside = corners.filter(c => c.x > r[0] - 0.5 && c.x < r[2] + 0.5 && c.y > r[1] - 0.5 && c.y < r[3] + 0.5);
      if (inside.length !== 4) continue;   // a real trim box holds only its own four corners
      if (!rects.some(q => q.every((v, i) => Math.abs(v - r[i]) < 0.5))) rects.push(r);
    }
    rects.sort((p, q) => (q[3] - p[3]) || (p[0] - q[0]));
    return rects;
  }
  // the trim boxes of one page (MediaBox coordinates, lower-left origin); none for a page with a real TrimBox, a rotated page or no marks
  function trimBoxesOf(pg) {
    const mb = pg.getMediaBox(), tb = rawBox(pg, 'TrimBox');
    const whole = !tb || (tb[2] - tb[0] >= mb.width - 1 && tb[3] - tb[1] >= mb.height - 1);
    if (!whole || ((pg.getRotation().angle || 0) % 360)) return [];
    const inBox = r => r[0] >= mb.x - 0.5 && r[1] >= mb.y - 0.5 && r[2] <= mb.x + mb.width + 0.5 && r[3] <= mb.y + mb.height + 0.5
      && (r[2] - r[0] < mb.width - 1 || r[3] - r[1] < mb.height - 1);
    return trimMarkBoxes(pg).filter(inBox);
  }
  // how many pages of a document carry trim marks (used for the hint in Edit document)
  function trimPageCount(doc) { return doc.getPages().filter(pg => trimBoxesOf(pg).length).length; }
  // returns a new PDFDocument with the split pages, or null when no page has trim marks
  async function splitTrimPages(doc) {
    const plan = doc.getPages().map(pg => ({ mb: pg.getMediaBox(), rects: trimBoxesOf(pg) }));
    if (!plan.some(p => p.rects.length)) return null;
    const out = await PDFLib.PDFDocument.create();
    for (let i = 0; i < plan.length; i++) {
      if (!plan[i].rects.length) { const [cp] = await out.copyPages(doc, [i]); out.addPage(cp); continue; }
      const emb = await out.embedPage(doc.getPage(i)), mb = plan[i].mb;
      for (const r of plan[i].rects) {
        const np = out.addPage([r[2] - r[0], r[3] - r[1]]);
        np.drawPage(emb, { x: mb.x - r[0], y: mb.y - r[1] });
      }
    }
    return out;
  }

  /* 8.2.1: colour of a PDF as it is declared: colour operators in each page and form (k/K = CMYK, rg/RG = RGB,
     g/G = grey, cs/CS with a named space), colour spaces of the images (ICC profiles by component count), and the
     output intent of the file. Reads what the file says; it does not convert or re-check the colours. */
  function colourInfo(doc) {
    const ctx = doc.context, N = s => PDFName.of(s), kinds = new Set(), spots = new Map();
    /* 8.2.3: plain colour name for a spot colour, from its alternate colour at full tint (approximate) */
    const colourName = ([r, g, b]) => {
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
      if (d < 0.08) return l < 0.15 ? 'black' : l < 0.4 ? 'dark grey' : l < 0.75 ? 'grey' : l < 0.95 ? 'light grey' : 'white';
      let h = mx === r ? 60 * (((g - b) / d) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
      if (h < 0) h += 360;
      const hue = h < 15 || h >= 345 ? 'red' : h < 45 ? 'orange' : h < 70 ? 'yellow' : h < 165 ? 'green' : h < 200 ? 'teal' : h < 255 ? 'blue' : h < 300 ? 'purple' : 'pink';
      if (hue === 'orange' && l < 0.4) return 'brown';
      return (l < 0.3 ? 'dark ' : l > 0.75 ? 'light ' : '') + hue;
    };
    const approxSpot = a => {
      try {
        const altName = nameOf(look(a[2])) || (look(a[2]) && look(a[2]).asArray ? nameOf(look(look(a[2]).asArray()[0])) : '');
        const fn = look(a[3]); if (!fn || !fn.dict) return null;
        if (look(fn.dict.get(N('FunctionType'))) && look(fn.dict.get(N('FunctionType'))).asNumber() !== 2) return null;
        const arr = k => { const x = look(fn.dict.get(N(k))); return x && x.asArray ? x.asArray().map(q => look(q).asNumber()) : null; };
        const C1 = arr('C1') || [1];   // at full tint an exponential tint function gives C1
        if (altName === 'DeviceCMYK' && C1.length === 4) { const [c, m, y, k] = C1; return colourName([(1 - c) * (1 - k), (1 - m) * (1 - k), (1 - y) * (1 - k)]); }
        if (altName === 'DeviceRGB' && C1.length === 3) return colourName(C1);
        if (altName === 'DeviceGray' && C1.length === 1) return colourName([C1[0], C1[0], C1[0]]);
      } catch (e) { /* unknown tint function */ }
      return null;
    };
    const look = o => (o == null ? undefined : ctx.lookup(o));
    const nameOf = o => (o && o.toString ? o.toString().replace(/^\//, '') : '');
    const txtOf = s => {
      const d = PDFLib.decodePDFRawStream(s), b = d instanceof Uint8Array ? d : (d.contents || (d.decode && d.decode()));
      let t = ''; for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode.apply(null, b.subarray(i, i + 8192));
      return t; };
    const spaceKind = (o, res, d) => {
      if (d > 6) return null;
      const x = look(o);
      if (x instanceof PDFName) {
        const n = nameOf(x);
        if (n === 'DeviceCMYK') return 'CMYK';
        if (n === 'DeviceRGB' || n === 'CalRGB') return 'RGB';
        if (n === 'DeviceGray' || n === 'CalGray') return 'Gray';
        const r = look(res), cs = r && r.get ? look(r.get(N('ColorSpace'))) : null;
        return cs && cs.get ? spaceKind(cs.get(N(n)), null, d + 1) : null;
      }
      if (x instanceof PDFArray) {
        const a = x.asArray(), t = nameOf(look(a[0]));
        if (t === 'ICCBased') {
          const s = look(a[1]), n = s && s.dict ? look(s.dict.get(N('N'))) : null, c = n && n.asNumber ? n.asNumber() : 0;
          return c === 4 ? 'CMYK' : c === 3 ? 'RGB' : c === 1 ? 'Gray' : null; }
        if (t === 'Indexed' || t === 'I') return spaceKind(a[1], res, d + 1);
        if (t === 'Separation' || t === 'DeviceN') {
          const nm = look(a[1]), list = nm && nm.asArray ? nm.asArray() : [nm];
          const single = list.length === 1 && t === 'Separation';
          for (const x of list) { const o = look(x); const n = o && o.decodeText ? o.decodeText() : nameOf(o); if (n && n !== 'All' && n !== 'None') spots.set(n, single ? approxSpot(a) : null); }
          return 'Spot'; }
        if (t === 'Lab') return 'Lab';
        if (t === 'CalRGB') return 'RGB';
        if (t === 'CalGray') return 'Gray';
      }
      return null;
    };
    const scanOps = (text, res) => {
      const tk = text.split(/\s+/);
      let nums = 0, prev = '';
      for (const t of tk) {
        if (!t) continue;
        if (/^[-+]?(\d+\.?\d*|\.\d+)$/.test(t)) { nums++; continue; }
        if ((t === 'k' || t === 'K') && nums >= 4) kinds.add('CMYK');
        else if ((t === 'rg' || t === 'RG') && nums >= 3) kinds.add('RGB');
        else if ((t === 'g' || t === 'G') && nums >= 1) kinds.add('Gray');
        else if ((t === 'cs' || t === 'CS') && prev.startsWith('/')) { const k = spaceKind(N(prev.slice(1)), res, 0); if (k) kinds.add(k); }
        nums = 0; prev = t;
      }
    };
    const scanRes = (resO, d) => {
      const r = look(resO);
      if (!r || !r.get || d > 6) return;
      const pat = look(r.get(N('Pattern'))), shd = look(r.get(N('Shading')));
      if (pat && pat.entries) for (const [, v] of pat.entries()) {   // tiling patterns (streams) and shading patterns (dicts)
        const p = look(v); if (!p) continue;
        if (p instanceof PDFLib.PDFRawStream) { const pr = p.dict.get(N('Resources')) || r; scanOps(txtOf(p), pr); scanRes(pr, d + 1); }
        else if (p.get) { const sh = look(p.get(N('Shading'))); if (sh && sh.get) { const k = spaceKind(sh.get(N('ColorSpace')), r, 0); if (k) kinds.add(k); } }
      }
      if (shd && shd.entries) for (const [, v] of shd.entries()) {   // shadings in the resources
        const sh = look(v); if (sh && sh.get) { const k = spaceKind(sh.get(N('ColorSpace')), r, 0); if (k) kinds.add(k); }
      }
      const xo = look(r.get(N('XObject')));
      if (!xo || !xo.entries) return;
      for (const [, v] of xo.entries()) {
        const s = look(v);
        if (!s || !s.dict) continue;
        const sub = nameOf(look(s.dict.get(N('Subtype'))));
        if (sub === 'Image') {
          if (String(look(s.dict.get(N('ImageMask')))) === 'true') continue;
          const k = spaceKind(s.dict.get(N('ColorSpace')), r, 0); if (k) kinds.add(k);
        } else if (sub === 'Form' && s instanceof PDFLib.PDFRawStream) {
          const fr = s.dict.get(N('Resources')) || r;
          scanOps(txtOf(s), fr); scanRes(fr, d + 1);
        }
      }
    };
    for (const page of doc.getPages()) {
      let res = page.node.Resources ? page.node.Resources() : page.node.get(N('Resources'));
      for (let up = page.node, g = 0; !res && g < 20; g++) {   // resources inherited from the parent page tree
        const par = up.get && up.get(N('Parent')) ? look(up.get(N('Parent'))) : null;
        if (!par || !par.get) break;
        res = par.get(N('Resources')); up = par;
      }
      res = look(res) || res;
      scanRes(res, 0);
      const c = page.node.get(N('Contents')), top = look(c);
      const refs = !top ? [] : (top instanceof PDFArray ? top.asArray() : [c]);
      for (const r of refs) { const s = look(r); if (s instanceof PDFLib.PDFRawStream) scanOps(txtOf(s), res); }
    }
    let intent = '';
    try {
      const oi = look(doc.catalog.get(N('OutputIntents'))), first = oi && oi.asArray ? look(oi.asArray()[0]) : null;
      const id = first && first.get ? look(first.get(N('OutputConditionIdentifier'))) : null;
      if (id) intent = id.decodeText ? id.decodeText() : String(id).replace(/^\(|\)$/g, '');
    } catch (e) { intent = ''; }
    const has = k => kinds.has(k), rgb = has('RGB') || has('Lab');
    const base = has('CMYK') && rgb ? 'Mixed: CMYK and RGB' : has('CMYK') ? 'CMYK' : rgb ? 'RGB' : has('Gray') ? 'Greyscale' : has('Spot') ? '' : 'No colour set';
    const sp = [...spots].map(([name, approx]) => ({ name, approx }));
    const spotTxt = sp.map(s => s.name + (s.approx ? ' (about ' + s.approx + ')' : '')).join(', ');
    let text = base ? base : 'Spot colour';
    if (has('Spot') && base) text += sp.length ? ' + spot colour: ' + spotTxt : ' + spot colour';
    else if (has('Spot') && sp.length) text += ': ' + spotTxt;
    if (intent) text += ' · output intent ' + intent;
    return { text, base, spots: sp, intent, kinds: [...kinds] };
  }

  /* 8.2.4: preview only. Every spot colour (Separation or DeviceN) is changed to a yellow highlight, so the
     artwork that uses a spot colour shows up. Process colours are not changed. Works on the loaded document. */
  function highlightSpots(doc) {
    const ctx = doc.context, seen = new Set(), fns = new Map();
    let n = 0;
    const L = v => (v instanceof PDFLib.PDFRef ? ctx.lookup(v) : v);
    const fnFor = k => {
      if (!fns.has(k)) {
        const dom = []; for (let i = 0; i < k; i++) dom.push(0, 1);
        const st = ctx.flateStream('{ ' + 'pop '.repeat(k) + '1 0.9 0 }', { FunctionType: 4, Domain: dom, Range: [0, 1, 0, 1, 0, 1] });
        fns.set(k, ctx.register(st));
      }
      return fns.get(k);
    };
    const walk = o0 => {
      const o = L(o0);
      if (!o || typeof o !== 'object' || seen.has(o)) return;
      seen.add(o);
      if (o instanceof PDFArray) {
        const a = o.asArray(), t = a.length ? String(L(a[0])) : '';
        if (t === '/Separation' || t === '/DeviceN') {
          const k = t === '/Separation' ? 1 : (L(a[1]) && L(a[1]).asArray ? L(a[1]).asArray().length : 1);
          o.set(2, PDFName.of('DeviceRGB')); o.set(3, fnFor(k)); n++;
        }
        a.forEach(walk);
      } else if (o instanceof PDFLib.PDFDict) { for (const [, v] of o.entries()) walk(v); }
      else if (o instanceof PDFLib.PDFRawStream) walk(o.dict);
    };
    walk(doc.catalog);
    return n;
  }

  return { Job, geom, colourInfo, highlightSpots, splitTrimPages, trimBoxesOf, trimPageCount, trimMarkBoxes, fitGrid, gridJob, modes, bookletJob, leavesJob, coverJob, ncrJob, tentPiece, tentSheetJob, labelsJob, envJob, bookletOrder, designPages, cutPlan, sheetName, inch, g, IN, STANDARD, ...units };
}

root.P3IEngine = { make, IN, STANDARD };
if (typeof module !== 'undefined') module.exports = root.P3IEngine;
})(typeof window !== 'undefined' ? window : globalThis);
