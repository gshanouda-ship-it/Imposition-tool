/* ---- Image Studio: any picture or PDF page, sized, improved, recoloured, background removed, saved ---- */
const IG_PAL = [['Process Cyan', 100, 0, 0, 0], ['Process Magenta', 0, 100, 0, 0], ['Process Yellow', 0, 0, 100, 0], ['Process Black', 0, 0, 0, 100], ['Orange', 0, 60, 100, 0], ['Green', 100, 0, 100, 0], ['Blue', 100, 70, 0, 0], ['Purple', 70, 100, 0, 0], ['Red', 0, 100, 100, 0], ['Pink', 0, 100, 0, 0], ['Teal', 100, 0, 50, 0], ['Brown', 0, 50, 100, 40], ['Grey', 0, 0, 0, 50]];
const igRgb = p => [1, 2, 3].map(i => Math.round(255 * (1 - p[i] / 100) * (1 - p[4] / 100)));
const igHex = rgb => '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('');
const igCss = rgb => `rgb(${rgb.join(',')})`;
const IG = { origIn: null, src: null, prev: null, srcW: 0, srcH: 0, inW: 1, inH: 1, ratio: 1, name: '', bytes: null, pages: 0, page: 0, bgCol: [255, 255, 255], picked: null, pickMode: null, before: false, timer: 0, busy: false };
const igEl = id => document.getElementById(id);
const igDefaults = { imgDpi: '300', imgSmooth: true, imgSharp: 0, imgStyle: 'orig', imgTint: 4, imgBri: 0, imgCon: 0, imgSat: 0, imgHue: 0, imgRecOn: false, imgRecTo: 0, imgRecTol: 40, imgBgOn: false, imgBgTol: 40, imgBgMode: 'all', imgFmt: 'png', imgQ: 92 };

function igOpts() {
  const v = id => igEl(id).value, n = id => parseFloat(v(id)) || 0;
  return { dpi: n('imgDpi') || 300, smooth: igEl('imgSmooth').checked, sharp: n('imgSharp'), style: v('imgStyle'), tint: igRgb(IG_PAL[+v('imgTint')]),
    bri: n('imgBri'), con: n('imgCon'), sat: n('imgSat'), hue: n('imgHue'), recOn: igEl('imgRecOn').checked, recTo: igRgb(IG_PAL[+v('imgRecTo')]), tol: n('imgRecTol'),
    bgOn: igEl('imgBgOn').checked, bgTol: n('imgBgTol'), bgMode: v('imgBgMode') };
}
function igNearest(d, w0, h0, tw, th) {
  const out = new Uint8ClampedArray(tw * th * 4);
  for (let y = 0; y < th; y++) { const sy = Math.min(h0 - 1, Math.floor((y + 0.5) * h0 / th));
    for (let x = 0; x < tw; x++) { const sx = Math.min(w0 - 1, Math.floor((x + 0.5) * w0 / tw)), s = (sy * w0 + sx) * 4, o = (y * tw + x) * 4;
      out[o] = d[s]; out[o + 1] = d[s + 1]; out[o + 2] = d[s + 2]; out[o + 3] = d[s + 3]; } }
  return out;
}
// the whole pipeline: background, colour changes, style, size, sharpening. Returns RGBA at tw x th.
function igProcess(src, w0, h0, o, tw, th) {
  let d = new Uint8ClampedArray(src);
  if (o.bgOn) d = C.removeBg(d, w0, h0, IG.bgCol, o.bgTol, o.bgMode).rgba;
  const n = w0 * h0, hueOn = o.hue % 360 !== 0, a = o.hue * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a);
  const hm = [0.213 + cs * 0.787 - sn * 0.213, 0.715 - cs * 0.715 - sn * 0.715, 0.072 - cs * 0.072 + sn * 0.928,
    0.213 - cs * 0.213 + sn * 0.143, 0.715 + cs * 0.285 + sn * 0.140, 0.072 - cs * 0.072 - sn * 0.283,
    0.213 - cs * 0.213 - sn * 0.787, 0.715 - cs * 0.715 + sn * 0.715, 0.072 + cs * 0.928 + sn * 0.072];
  const satF = 1 + o.sat / 100, conF = (100 + o.con) / 100, bri = o.bri * 2.55, pick = IG.picked, tol2 = o.tol * o.tol * 3;
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    if (d[p + 3] < 8) continue;
    let r = d[p], g = d[p + 1], b = d[p + 2];
    if (o.recOn && pick) { const dr = r - pick[0], dg = g - pick[1], db = b - pick[2]; if (dr * dr + dg * dg + db * db <= tol2) { r = o.recTo[0]; g = o.recTo[1]; b = o.recTo[2]; } }
    if (hueOn) { const nr = hm[0] * r + hm[1] * g + hm[2] * b, ng = hm[3] * r + hm[4] * g + hm[5] * b, nb = hm[6] * r + hm[7] * g + hm[8] * b; r = nr; g = ng; b = nb; }
    let L = 0.299 * r + 0.587 * g + 0.114 * b;
    if (satF !== 1) { r = L + (r - L) * satF; g = L + (g - L) * satF; b = L + (b - L) * satF; }
    if (conF !== 1 || bri) { r = (r - 128) * conF + 128 + bri; g = (g - 128) * conF + 128 + bri; b = (b - 128) * conF + 128 + bri; }
    L = 0.299 * r + 0.587 * g + 0.114 * b;
    switch (o.style) {
      case 'grey': r = g = b = L; break;
      case 'sepia': { const R = r, G = g, B = b; r = .393 * R + .769 * G + .189 * B; g = .349 * R + .686 * G + .168 * B; b = .272 * R + .534 * G + .131 * B; break; }
      case 'duo': { const t = L / 255; for (let j = 0; j < 3; j++) { const dark = o.tint[j] * 0.2, light = o.tint[j] + (255 - o.tint[j]) * 0.5; const v = dark + (light - dark) * t; if (j === 0) r = v; else if (j === 1) g = v; else b = v; } break; }
      case 'bw': r = g = b = L >= 128 ? 255 : 0; break;
      case 'inv': r = 255 - r; g = 255 - g; b = 255 - b; break;
    }
    d[p] = r; d[p + 1] = g; d[p + 2] = b;
  }
  if (tw !== w0 || th !== h0) d = o.smooth ? lanczosRGBA(d, w0, h0, tw, th) : igNearest(d, w0, h0, tw, th);
  if (o.sharp > 0) {   // unsharp mask: add back the difference from a soft 3x3 blur
    const k = o.sharp / 100 * 1.2, out = new Uint8ClampedArray(d), W = tw, H = th;
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const p = (y * W + x) * 4; if (d[p + 3] < 8) continue;
      for (let c = 0; c < 3; c++) { let s = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += d[((y + dy) * W + x + dx) * 4 + c]; out[p + c] = d[p + c] + (d[p + c] - s / 9) * k; } }
    d = out;
  }
  return { data: d, w: tw, h: th };
}
function igShow(res) {
  const cv = igEl('imgCan'); cv.width = res.w; cv.height = res.h;
  cv.getContext('2d').putImageData(new ImageData(res.data, res.w, res.h), 0, 0);
  igEl('imgEmpty').hidden = true; cv.hidden = false;
}
function igUpdate() {   // redraws the preview a moment after the last change
  clearTimeout(IG.timer); IG.timer = setTimeout(igRender, 50);
}
function igTargetPx() {
  const dpi = igOpts().dpi, tw = Math.max(1, Math.round(IG.inW * dpi)), th = Math.max(1, Math.round(IG.inH * dpi));
  return { tw, th, dpi };
}
function igRender() {
  if (!IG.prev) return;
  const { tw, th, dpi } = igTargetPx(), k = Math.min(1, 900 / Math.max(tw, th)), ptw = Math.max(1, Math.round(tw * k)), pth = Math.max(1, Math.round(th * k));
  const res = IG.before ? IG.prev : igProcess(IG.prev.data, IG.prev.w, IG.prev.h, igOpts(), ptw, pth);
  igShow(res);
  igEl('imgInfo').textContent = `${IG.inW.toFixed(2)} × ${IG.inH.toFixed(2)} in · ${tw} × ${th} px at ${dpi} dpi` + (IG.before ? ' · showing the original' : '');
  igEl('imgDl').disabled = false;
}
function igSetLabels() {
  const pairs = [['imgSharp', 'imgSharpV'], ['imgBri', 'imgBriV'], ['imgCon', 'imgConV'], ['imgSat', 'imgSatV'], ['imgHue', 'imgHueV'], ['imgRecTol', 'imgRecTolV'], ['imgBgTol', 'imgBgTolV'], ['imgQ', 'imgQV']];
  for (const [i, o] of pairs) igEl(o).textContent = igEl(i).value;
  igEl('imgQF').hidden = igEl('imgFmt').value !== 'jpg' && igEl('imgFmt').value !== 'webp';
  const f = igEl('imgFmt').value;
  igEl('imgNote').textContent = f === 'pdf' ? 'A PDF the exact size of the picture in inches, ready to place in a layout.' : f === 'png' ? 'Lossless, keeps any transparent background.' : f === 'jpg' ? 'Smaller file. A transparent background becomes white.' : 'Smaller file that keeps transparency.';
  igSwatches();
}
function igSwatches() {   // the pick buttons show when they are waiting for a click
  igEl('imgPick').setAttribute('aria-pressed', IG.pickMode === 'rec');
  igEl('imgPickBg').setAttribute('aria-pressed', IG.pickMode === 'bg');
  igEl('imgCan').style.cursor = IG.pickMode ? 'crosshair' : '';
}
function igSetSize(which) {   // width or height changed in inches; keep proportions when asked
  const w = parseFloat(igEl('imgW').value), h = parseFloat(igEl('imgH').value);
  if (igEl('imgKeep').checked) {
    if (which === 'w' && w > 0) { IG.inW = w; IG.inH = w * IG.ratio; igEl('imgH').value = IG.inH.toFixed(3); }
    if (which === 'h' && h > 0) { IG.inH = h; IG.inW = h / IG.ratio; igEl('imgW').value = IG.inW.toFixed(3); }
  } else {
    if (w > 0) IG.inW = w; if (h > 0) IG.inH = h;
  }
  igUpdate();
}
function igFillSize(srcW, srcH, inW, inH) {
  IG.srcW = srcW; IG.srcH = srcH; IG.origIn = { w: inW, h: inH }; IG.inW = inW; IG.inH = inH; IG.ratio = srcH / srcW;
  igEl('imgW').value = inW.toFixed(3); igEl('imgH').value = inH.toFixed(3);
}
// a canvas of the whole source, capped so that the work stays fast
function igSourceFrom(canvas) {
  const cw = canvas.width, ch = canvas.height, k = Math.min(1, MAX_PX / Math.max(cw, ch));
  const w = Math.max(1, Math.round(cw * k)), h = Math.max(1, Math.round(ch * k)), c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').drawImage(canvas, 0, 0, w, h);
  return { data: c.getContext('2d').getImageData(0, 0, w, h).data, w, h };
}
function igMakePreview() {
  const s = IG.src, k = Math.min(1, 900 / Math.max(s.w, s.h)), w = Math.max(1, Math.round(s.w * k)), h = Math.max(1, Math.round(s.h * k));
  IG.prev = { data: k === 1 ? new Uint8ClampedArray(s.data) : lanczosRGBA(s.data, s.w, s.h, w, h), w, h };
  IG.bgCol = C.edgeColour(s.data, s.w, s.h);
}
function igAfterLoad(name) {
  IG.name = name; igEl('imgName').textContent = name; igEl('imgDl').disabled = false;
  igMakePreview(); IG.picked = null; IG.pickMode = null; igSwatches();
  try { window.parent.postMessage({ p3iTab: name.replace(/\.[^.]+$/, '') }, '*'); } catch (e) {}
  igUpdate();
}
async function igLoadPage(bytes, page) {
  const doc = await pdfjsLib.getDocument({ data: bytes.slice(0), isEvalSupported: false }).promise;
  let inW, inH;
  try { const pg = await doc.getPage(page + 1), vp = pg.getViewport({ scale: 1 }); inW = vp.width / 72; inH = vp.height / 72; } finally { doc.destroy(); }
  const cv = await pdfPageCanvas(bytes, page, 300);
  IG.src = igSourceFrom(cv); igFillSize(IG.src.w, IG.src.h, inW, inH);
}
async function igLoad(f) {
  if (!f) return;
  rememberFolder(f);   // saved files go back to the folder this picture came from
  const busy = igEl('imgInfo'); busy.textContent = 'Reading…';
  try {
    const bytes = new Uint8Array(await f.arrayBuffer()), head = String.fromCharCode(...bytes.slice(0, 4));
    IG.bytes = bytes;
    if (head === '%PDF') {
      const doc = await pdfjsLib.getDocument({ data: bytes.slice(0), isEvalSupported: false }).promise;
      IG.pages = doc.numPages; doc.destroy();
      const sel = igEl('imgPage'); sel.innerHTML = Array.from({ length: IG.pages }, (_, i) => `<option value="${i}">${i + 1}</option>`).join('');
      igEl('imgPgF').hidden = IG.pages < 2; sel.value = '0'; IG.page = 0;
      await igLoadPage(bytes, 0);
    } else {
      const mime = bytes[0] === 0x89 && head.slice(1) === 'PNG' ? 'image/png' : bytes[0] === 0xFF && bytes[1] === 0xD8 ? 'image/jpeg' : head === 'RIFF' ? 'image/webp' : f.type || '';
      const im = await decodeImage(bytes, mime), cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight; cv.getContext('2d').drawImage(im, 0, 0);
      const dpi = mime === 'image/png' ? (pngDpi(bytes) || 300) : 300;
      IG.src = igSourceFrom(cv); igFillSize(im.naturalWidth, im.naturalHeight, im.naturalWidth / dpi, im.naturalHeight / dpi);
      igEl('imgPgF').hidden = true; IG.pages = 0;
    }
    igAfterLoad(f.name);
  } catch (e) { console.error(e); igEl('imgInfo').textContent = ''; toast('Could not open that file: ' + (e.message || e)); }
}
// The picture as a canvas at the chosen size (shared by Save and Print)
function igRenderPic(o, fmt) {
  let tw = Math.max(1, Math.round(IG.inW * o.dpi)), th = Math.max(1, Math.round(IG.inH * o.dpi));
  const k = Math.min(1, MAX_PX / Math.max(tw, th)); tw = Math.max(1, Math.round(tw * k)); th = Math.max(1, Math.round(th * k));
  const res = igProcess(IG.src.data, IG.src.w, IG.src.h, o, tw, th);
  const tmp = document.createElement('canvas'); tmp.width = tw; tmp.height = th; tmp.getContext('2d').putImageData(new ImageData(res.data, tw, th), 0, 0);
  const c = document.createElement('canvas'); c.width = tw; c.height = th; const x = c.getContext('2d');
  if (fmt === 'jpg') { x.fillStyle = '#fff'; x.fillRect(0, 0, tw, th); }
  x.drawImage(tmp, 0, 0);
  return c;
}
async function igDownload() {
  if (!IG.src || IG.busy) return;
  const btn = igEl('imgDl'), label = btn.textContent; IG.busy = true; btn.disabled = true; btn.textContent = 'Making…';
  try {
    const o = igOpts(), fmt = igEl('imgFmt').value, q = (parseFloat(igEl('imgQ').value) || 92) / 100;
    const c = igRenderPic(o, fmt);
    const base = (IG.name.replace(/\.[^.]+$/, '') || 'picture') + `_studio_${o.dpi}dpi`;
    const toBlob = type => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('the picture is too large to save')), type, q));
    if (fmt === 'pdf') {
      const png = new Uint8Array(await (await canvasPng(c)).arrayBuffer()), pdf = await PDFLib.PDFDocument.create();
      const img = await pdf.embedPng(png), pg = pdf.addPage([IG.inW * 72, IG.inH * 72]);
      pg.drawImage(img, { x: 0, y: 0, width: pg.getWidth(), height: pg.getHeight() });
      await saveFile(base + '.pdf', await pdf.save(), 'application/pdf');
    } else if (fmt === 'png') {
      await saveFile(base + '.png', new Uint8Array(await (await canvasPng(c)).arrayBuffer()), 'image/png');
    } else {
      const type = fmt === 'jpg' ? 'image/jpeg' : 'image/webp';
      await saveFile(base + '.' + fmt, new Uint8Array(await (await toBlob(type)).arrayBuffer()), type);
    }
  } catch (e) { console.error(e); toast('Could not make the file: ' + (e.message || e)); }
  finally { IG.busy = false; btn.disabled = false; btn.textContent = label; }
}
function igSetColour(hex) {
  const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
  const L = 0.299 * r + 0.587 * g + 0.114 * b;
  document.body.style.setProperty('--img', hex); document.body.style.setProperty('--imgink', L > 150 ? '#1b1a1a' : '#fff');
}
function igInit() {
  igEl('imgTint').innerHTML = IG_PAL.map((p, i) => `<option value="${i}">${p[0]}</option>`).join('');
  igEl('imgRecTo').innerHTML = IG_PAL.map((p, i) => `<option value="${i}">${p[0]}</option>`).join('');
  const reset = () => { for (const [id, v] of Object.entries(igDefaults)) { const el = igEl(id); if (el.type === 'checkbox') el.checked = v; else el.value = v; } igSetLabels(); igUpdate(); };
  for (const b of document.querySelectorAll('#imgRoot .ig-rb[data-p]')) b.addEventListener('click', () => {
    document.querySelectorAll('#imgRoot .ig-rb[data-p]').forEach(x => x.classList.toggle('on', x === b));
    document.querySelectorAll('#imgRoot .ig-p').forEach(p => { p.hidden = p.dataset.p !== b.dataset.p; });
  });
  igEl('imgReset').addEventListener('click', () => { reset(); if (IG.origIn) { IG.inW = IG.origIn.w; IG.inH = IG.origIn.h; igEl('imgW').value = IG.inW.toFixed(3); igEl('imgH').value = IG.inH.toFixed(3); igUpdate(); } });
  igEl('imgOpen').addEventListener('click', () => igEl('imgIn').click());
  igEl('imgIn').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; igLoad(f); });
  igEl('imgPage').addEventListener('change', async e => { IG.page = +e.target.value; igEl('imgInfo').textContent = 'Reading…'; try { await igLoadPage(IG.bytes, IG.page); igAfterLoad(IG.name); } catch (x) { toast('Could not open that page'); } });
  igEl('imgW').addEventListener('input', () => igSetSize('w'));
  igEl('imgH').addEventListener('input', () => igSetSize('h'));
  for (const id of ['imgDpi', 'imgSmooth', 'imgSharp', 'imgStyle', 'imgTint', 'imgBri', 'imgCon', 'imgSat', 'imgHue', 'imgRecOn', 'imgRecTo', 'imgRecTol', 'imgBgOn', 'imgBgTol', 'imgBgMode']) igEl(id).addEventListener('input', () => { igSetLabels(); igUpdate(); });
  igEl('imgFmt').addEventListener('change', igSetLabels); igEl('imgQ').addEventListener('input', igSetLabels);
  igEl('imgBefore').addEventListener('click', () => { IG.before = !IG.before; igEl('imgBefore').setAttribute('aria-pressed', IG.before); igRender(); });
  igEl('imgPick').addEventListener('click', () => { IG.pickMode = IG.pickMode === 'rec' ? null : 'rec'; igSwatches(); toast(IG.pickMode ? 'Click the colour to change in the picture' : 'Pick cancelled'); });
  igEl('imgPickBg').addEventListener('click', () => { IG.pickMode = IG.pickMode === 'bg' ? null : 'bg'; igSwatches(); toast(IG.pickMode ? 'Click the background colour in the picture' : 'Pick cancelled'); });
  igEl('imgCan').addEventListener('click', e => {
    if (!IG.pickMode || !IG.prev) return;
    const r = igEl('imgCan').getBoundingClientRect(), x = Math.min(IG.prev.w - 1, Math.max(0, Math.floor((e.clientX - r.left) / r.width * IG.prev.w))), y = Math.min(IG.prev.h - 1, Math.max(0, Math.floor((e.clientY - r.top) / r.height * IG.prev.h)));
    const p = (y * IG.prev.w + x) * 4; if (IG.prev.data[p + 3] < 128) { toast('Pick a solid part of the picture'); return; }
    const rgb = [IG.prev.data[p], IG.prev.data[p + 1], IG.prev.data[p + 2]];
    if (IG.pickMode === 'rec') { IG.picked = rgb; igEl('imgRecOn').checked = true; } else { IG.bgCol = rgb; igEl('imgBgOn').checked = true; }
    IG.pickMode = null; igSwatches(); igSetLabels(); igUpdate();
  });
  igEl('imgDl').addEventListener('click', igDownload);
  const dz = igEl('imgView');
  document.addEventListener('dragover', e => { if (MODE === 'image') e.preventDefault(); });
  document.addEventListener('drop', e => { if (MODE !== 'image') return; e.preventDefault(); const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) igLoad(f); });
  dz.addEventListener('dragover', e => e.preventDefault());
  addEventListener('message', e => { if (e.data && typeof e.data.p3iColour === 'string') igSetColour(e.data.p3iColour); });
  reset(); igSwatches(); igSetLabels();
  igEl('imgEmpty').hidden = false; igEl('imgCan').hidden = true;
}
if (MODE === 'image') igInit();

// ---- Right-side tools: icon rail, resizable width, cutter-offset reminder ----
const RI = {
  all: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
  art: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5.5-5.5L7 19"/>',
  layout: '<rect x="3" y="3" width="18" height="18" rx="2.5"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
  paper: '<path d="M6.5 3h7.5l4.5 4.5V21h-12z"/><path d="M14 3v4.5h4.5"/><path d="M9.5 13h5M9.5 17h5"/>',
  merge: '<ellipse cx="9" cy="6" rx="5.5" ry="2.5"/><path d="M3.5 6v5c0 1.4 2.5 2.5 5.5 2.5s5.5-1.1 5.5-2.5V6"/><path d="M3.5 11v5c0 1.4 2.5 2.5 5.5 2.5"/><path d="M16 15h5M18.5 12.5L21 15l-2.5 2.5"/>',
  spacing: '<rect x="3" y="7" width="5" height="10" rx="1.2"/><rect x="16" y="7" width="5" height="10" rx="1.2"/><path d="M11 12h2M9.5 10.5L8 12l1.5 1.5M14.5 10.5L16 12l-1.5 1.5"/>',
  marks: '<path d="M6 2.5V18h15.5"/><path d="M2.5 6H18v15.5"/>',
  bg: '<rect x="3.5" y="3.5" width="17" height="17" rx="2" stroke-dasharray="3 2.5"/><path d="M8 16.5l7.5-7.5 2.5 2.5-7.5 7.5H8z"/>',
  lines: '<circle cx="6" cy="6.5" r="2.8"/><circle cx="6" cy="17.5" r="2.8"/><path d="M8.3 8.3L20 20M8.3 15.7L20 4"/>',
  edge: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  out: '<path d="M12 3v12M7 10l5 5 5-5M4 19h16"/>',
  def: '<circle cx="12" cy="12" r="3"/>'
};
function railIcon(label) {
  const l = label.toLowerCase();
  if (/artwork|art\b/.test(l)) return RI.art;
  if (/layout/.test(l)) return RI.layout;
  if (/paper/.test(l)) return RI.paper;
  if (/merge/.test(l)) return RI.merge;
  if (/spacing|gap/.test(l)) return RI.spacing;
  if (/marks|finish/.test(l)) return RI.marks;
  if (/background/.test(l)) return RI.bg;
  if (/cut line|lines/.test(l)) return RI.lines;
  if (/edge/.test(l)) return RI.edge;
  if (/pdf|output|save|export/.test(l)) return RI.out;
  return RI.def;
}
const svgOf = inner => '<svg viewBox="0 0 24 24" aria-hidden="true">' + inner + '</svg>';

function modRailInit() {
  document.querySelectorAll('aside.ticket').forEach(t => {
    const host = t.parentElement;
    if (!host || host.querySelector(':scope > .mrail')) return;
    const nav = document.createElement('nav');
    nav.className = 'mrail';
    nav.setAttribute('aria-label', 'Sections');
    host.appendChild(nav);
    const label = sec => { const c = sec.querySelector('h2'); if (!c) return ''; const k = c.cloneNode(true); k.querySelectorAll('span').forEach(x => x.remove()); return k.textContent.trim(); };
    let last = '';
    let pairs = [], raf = 0;
    // the sections, captured before any of them moves into a floating panel
    const SECS = [...t.querySelectorAll(':scope > section.sec')];
    // Customizable look: each rail icon opens its section in its own floating panel that docks like the bars
    const open = new Map();   // section -> { ph, key, el, api }
    const pdfLook = () => document.body.dataset.look === 'pdf';
    const closePanel = s => {
      const o = open.get(s); if (!o) return;
      open.delete(s);
      o.ph.parentNode.insertBefore(s, o.ph); o.ph.remove();
      if (window.p3iPanels) window.p3iPanels.remove(o.api.key);
      build();
    };
    const openPanel = s => {
      if (open.has(s)) return closePanel(s);
      if (!window.p3iPanels) return;
      const key = s.id || s.dataset.railId;
      const el = document.createElement('aside');
      el.setAttribute('aria-label', label(s));
      const ph = document.createComment('section');
      s.parentNode.insertBefore(ph, s);
      el.appendChild(s);
      document.body.appendChild(el);
      const api = window.p3iPanels.add(key, label(s), el);
      if (!api) { el.remove(); ph.parentNode.insertBefore(s, ph); ph.remove(); return; }
      const x = document.createElement('button');
      x.type = 'button'; x.className = 'fbtn'; x.dataset.a = 'close';
      x.title = 'Close: the section returns to the options'; x.setAttribute('aria-label', x.title);
      x.innerHTML = '<span aria-hidden="true">\u2715</span>';
      x.addEventListener('click', e => { e.stopPropagation(); closePanel(s); });
      api.grip.querySelector('.gbtns').appendChild(x);
      open.set(s, { ph, key, el, api });
      build();
    };
    // leaving the Customizable look puts every section back in the options
    new MutationObserver(() => { if (!pdfLook()) [...open.keys()].forEach(closePanel); })
      .observe(document.body, { attributes: true, attributeFilter: ['data-look'] });
    // highlight the rail tile for the section that is at the top of the scrolled list
    const spy = () => {
      const tr = t.getBoundingClientRect();
      let best = null, bestD = Infinity;
      pairs.forEach(([s]) => {
        const r = s.getBoundingClientRect();
        if (s.offsetParent && r.bottom > tr.top && r.top < tr.bottom) { const d = Math.abs(r.top - tr.top); if (d < bestD) { bestD = d; best = s; } }
      });
      pairs.forEach(([s, b]) => b.classList.toggle('live', s === best));
    };
    t.addEventListener('scroll', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(spy); }, { passive: true });
    const build = () => {
      const secs = SECS.filter(s => label(s));
      const focus = t.dataset.focus || '';
      const sig = secs.map(s => s.id + ':' + (s.classList.contains('hide') ? 0 : 1)).join('|') + '#' + focus + '#' + [...open.keys()].map(s => s.id || s.dataset.railId).join(',') + '#' + pdfLook();
      if (sig === last) return; last = sig;
      nav.innerHTML = '';
      // 7.5.3: the rail shows icon + text, or icons only (set in Settings, one choice for every tab)
      const iconsOnly = (() => { try { return localStorage.getItem('p3i.railLab') === 'icons'; } catch (e) { return false; } })();
      nav.dataset.lab = iconsOnly ? 'icons' : 'text';
      const mk = (icon, title, on, fn) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'mrb'; b.title = title; b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.innerHTML = '<span class="mi">' + svgOf(icon) + '</span><span class="ml">' + esc(title) + '</span>';
        b.onclick = fn; nav.appendChild(b); return b;
      };
      pairs = [];
      mk(RI.all, 'All', pdfLook() ? open.size === 0 : !focus, () => { [...open.keys()].forEach(closePanel); delete t.dataset.focus; t.querySelectorAll('.sec.rf').forEach(x => x.classList.remove('rf')); build(); });
      secs.forEach((s, i) => {
        if (s.classList.contains('hide')) return;
        const name = label(s);
        if (!s.id) s.dataset.railId = 'sec' + i;
        const key = s.id || s.dataset.railId;
        const btn = mk(railIcon(name), name, pdfLook() ? open.has(s) : focus === key, () => {
          if (pdfLook()) { openPanel(s); return; }
          t.querySelectorAll('.sec.rf').forEach(x => x.classList.remove('rf'));
          if (focus === key) { delete t.dataset.focus; }
          else { t.dataset.focus = key; s.classList.add('rf'); }
          build();
        });
        pairs.push([s, btn]);
      });
      if (focus) { const f = [...t.querySelectorAll(':scope > section.sec')].find(s => (s.id || s.dataset.railId) === focus); if (f) f.classList.add('rf'); else delete t.dataset.focus; }
      spy();
    };
    let tm = 0;
    new MutationObserver(() => { clearTimeout(tm); tm = setTimeout(build, 60); })
      .observe(t, { subtree: true, attributes: true, attributeFilter: ['class'], childList: true });
    build();
    // the Settings window changes the rail labels: every open tab rebuilds its rail
    window.addEventListener('storage', e => { if (e.key === 'p3i.railLab') { last = ''; build(); } });
  });
}

// Drag the edge of the tools column to resize it (double-click resets)
function tkInit() {
  const TK_DEF = 400;
  const saved = store.get('p3i.tkw');
  if (saved) document.documentElement.style.setProperty('--tkw', saved + 'px');
  document.querySelectorAll('main, .cutapp').forEach(h => {
    const t = h.querySelector(':scope > aside.ticket');
    if (!t || h.querySelector(':scope > .tkgrip')) return;
    h.style.position = 'relative';
    const g = document.createElement('div');
    g.className = 'tkgrip';
    g.title = 'Drag to resize the tools (double-click to reset)';
    g.setAttribute('role', 'separator');
    g.setAttribute('aria-orientation', 'vertical');
    h.appendChild(g);
    const place = () => {
      const hr = h.getBoundingClientRect(), tr = t.getBoundingClientRect();
      if (!tr.width) { g.style.display = 'none'; return; }
      g.style.display = '';
      g.style.left = (tr.left - hr.left - 4) + 'px';
    };
    new ResizeObserver(place).observe(h);
    new ResizeObserver(place).observe(t);
    g.addEventListener('pointerdown', e => {
      e.preventDefault(); g.setPointerCapture(e.pointerId); g.classList.add('on');
      const move = ev => {
        const hr = h.getBoundingClientRect();
        const rail = h.querySelector(':scope > .mrail');
        const det = h.querySelector(':scope > .details');
        const rw = rail && rail.offsetParent ? rail.getBoundingClientRect().width : 0;
        const dw = det && det.offsetParent ? det.getBoundingClientRect().width : 0;
        const w = Math.max(280, Math.min(Math.min(760, hr.width * 0.6), hr.right - rw - dw - ev.clientX));
        document.documentElement.style.setProperty('--tkw', Math.round(w) + 'px');
        place();
      };
      const up = () => {
        g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', up);
        g.classList.remove('on');
        const cur = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--tkw')) || TK_DEF;
        store.set('p3i.tkw', Math.round(cur));
      };
      g.addEventListener('pointermove', move); g.addEventListener('pointerup', up);
    });
    g.addEventListener('dblclick', () => {
      document.documentElement.style.removeProperty('--tkw');
      store.set('p3i.tkw', null); place();
    });
    place();
  });
}

// Save step: show the cutter offset, then save (a reminder is set automatically)
function confirmSave(name) {
  return new Promise(res => {
    const off = $('cutterOffset') ? $('cutterOffset').value : '';
    const d = document.createElement('div');
    d.className = 'modal';
    d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'remT');
    d.innerHTML = '<div class="remcard"><h2 id="remT">Before you save</h2>'
      + '<p>Save <b>' + esc(name) + '</b>.</p>'
      + (off !== '' ? '<div class="remoff"><span>Cutter offset</span><b>' + esc(off) + '"</b></div>' : '')
      + '<div class="remact"><button type="button" id="remNo">Cancel</button><button type="button" class="go" id="remYes">Save PDF</button></div></div>';
    document.body.appendChild(d);
    const done = v => { d.remove(); res(v); };
    d.querySelector('#remNo').onclick = () => done(null);
    d.querySelector('#remYes').onclick = () => done({});
    d.addEventListener('keydown', e => { if (e.key === 'Escape') done(null); });
    d.querySelector('#remYes').focus();
  });
}
// Saving buttons move out of the top bar into an Export section (same look as Image Studio's Export)
function exportInit() {
  const mk = (id, title) => {
    const s = document.createElement('section'); s.className = 'sec'; s.id = id;
    const h = document.createElement('h2'); h.textContent = title; s.appendChild(h);
    const box = document.createElement('div'); box.className = 'exbtns'; s.appendChild(box);
    return [s, box];
  };
  const move = (box, ids) => ids.forEach(id => { const e = $(id); if (e) box.appendChild(e); });
  // Contour no longer has its own high-quality image or vectorize controls (Image Studio does those)
  ['cHiRes', 'cDpi', 'cVectorize', 'cVecCol'].forEach(id => { const e = $(id); if (e) e.remove(); });
  const mainT = document.querySelector('main > aside.ticket');
  if (mainT && !$('secExport')) {
    const [s, box] = mk('secExport', 'Export');
    const hs = $('saveDesign') && $('saveDesign').previousElementSibling;
    if (hs && hs.classList.contains('hsep')) hs.remove();
    const pb = $('printBtn'); if (pb) pb.classList.remove('hide');   // shown again inside the Export section
    move(box, ['savePreset', 'saveDesign', 'saveCover', 'saveOut', 'sendFiery', 'sendFuji', 'printBtn']);   // 7.5.3: Print is one of the export options
    mainT.appendChild(s);
  }
  const cutT = document.querySelector('#cutApp > aside.ticket');
  if (cutT && !$('cSecExport')) {
    const [s, box] = mk('cSecExport', 'Export');
    move(box, ['cSave', 'cSaveLines', 'cDownImg', 'cHiRes', 'cDpi', 'cVectorize', 'cVecCol']);
    document.querySelectorAll('header > .cgrp, header > .hsep.cutonly').forEach(x => x.remove());
    cutT.appendChild(s);
  }
}
// Unsaved-changes tracking: tells the shell when this tab has changes not yet saved
function dirtyInit() {
  let dirty = false;
  const set = v => {
    if (v === dirty) return; dirty = v;
    try { if (window.parent !== window) window.parent.postMessage({ p3iDirty: v }, '*'); } catch (e) {}
  };
  ['input', 'change', 'drop'].forEach(ev => document.addEventListener(ev, () => set(true), true));
  ['saveOut', 'saveDesign', 'saveCover', 'savePreset', 'cSave', 'cSaveLines', 'cDownImg', 'imgDl'].forEach(id => {
    const e = $(id); if (e) e.addEventListener('click', () => set(false), true);
  });
  // the shell asks for the main save of this tab before the window closes
  addEventListener('message', e => {
    if (!e.data || !e.data.p3iSave) return;
    const ids = MODE === 'image' ? ['imgDl'] : MODE === 'contour' ? ['cSave'] : ['saveOut', 'savePreset'];
    const b = ids.map($).find(x => x && !x.disabled && x.getClientRects().length);
    if (b) b.click();
  });
}
// the tools width is one setting for every module: a change in any open tab applies to all of them
function tkSync() {
  const apply = v => { if (v) document.documentElement.style.setProperty('--tkw', v + 'px'); else document.documentElement.style.removeProperty('--tkw'); };
  apply(store.get('p3i.tkw'));
  window.addEventListener('storage', e => { if (e.key === 'p3i.tkw') { let v = null; try { v = JSON.parse(e.newValue); } catch (x) {} apply(v); } });
}
tkSync();
if (MODE !== 'image') { exportInit(); modRailInit(); tkInit(); }
store.set('p3i.cutRemind', null);   // 7.5.20: no cutter-offset reminder after saving; clear any old one
dirtyInit();

// Pop-up windows can be moved by their title: drag the heading or header of the card
function p3iDragPop() {
  const CARDS = '.setcard,.closecard,.nxt,.mcard,.remcard,.orgcard,.extcard,.tplcard,.pdlg';
  document.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('button,input,select,textarea,a,label')) return;
    const card = e.target.closest(CARDS); if (!card) return;
    const h = e.target.closest('h1,h2,h3,header,.orghead'); if (!h || !card.contains(h)) return;
    const r = card.getBoundingClientRect(), ox = parseFloat(card.dataset.dx) || 0, oy = parseFloat(card.dataset.dy) || 0, x0 = e.clientX, y0 = e.clientY;
    const move = ev => {
      const dx = Math.max(-r.left, Math.min(innerWidth - r.right, ev.clientX - x0));
      const dy = Math.max(-r.top, Math.min(innerHeight - r.bottom, ev.clientY - y0));
      card.dataset.dx = ox + dx; card.dataset.dy = oy + dy;
      card.style.transform = `translate(${ox + dx}px,${oy + dy}px)`;
    };
    const up = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); };
    document.addEventListener('pointermove', move); document.addEventListener('pointerup', up);
  });
}
p3iDragPop();
