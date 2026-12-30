// Colour reader (8.2.5 draft). Opens the computer camera, reads the colour in the centre square and shows its HEX, RGB and
// approximate CMYK. A camera reading depends on the light, so "Set white" first, with a sheet of white paper under the same light.
// The maths below is pure (no page code) so it can be tested on its own.

// Centre square as a share of the shorter side of the picture.
const CR_SQUARE = 0.2;

// Average colour of the centre square. data is RGBA bytes, w and h the picture size.
function crAverage(data, w, h, frac) {
  const s = Math.max(2, Math.round(Math.min(w, h) * frac));
  const x0 = Math.floor((w - s) / 2), y0 = Math.floor((h - s) / 2);
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = y0; y < y0 + s; y++) {
    for (let x = x0; x < x0 + s; x++) {
      const i = (y * w + x) * 4;
      r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
    }
  }
  return [r / n, g / n, b / n];
}

// White balance: white is the raw reading of a white sheet under the same light. Each channel is scaled so that sheet reads 255.
function crBalance(rgb, white) {
  if (!white) return rgb.map(v => Math.round(v));
  return rgb.map((v, i) => Math.min(255, Math.round(v * 255 / Math.max(1, white[i]))));
}

function crHex(rgb) {
  return '#' + rgb.map(v => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('').toUpperCase();
}

// Simple RGB to CMYK (percent). This is not a printer profile: it is a close first guess for screen-like colours.
function crCmyk(rgb) {
  const [r, g, b] = rgb.map(v => Math.max(0, Math.min(255, v)) / 255);
  const k = 1 - Math.max(r, g, b);
  if (k >= 1) return { c: 0, m: 0, y: 0, k: 100 };
  const pct = v => Math.round(v * 100);
  return {
    c: pct((1 - r - k) / (1 - k)),
    m: pct((1 - g - k) / (1 - k)),
    y: pct((1 - b - k) / (1 - k)),
    k: pct(k),
  };
}

// Browser side: camera, live reading, Set white, Freeze. Uses the converter's $ helper.
let crStream = null, crTimer = 0, crWhite = null, crRawNow = null, crFrozen = false;
const crCanvas = document.createElement('canvas');

function crNote(text) { $('crNote').textContent = text; }

function crShow(rgb, cmyk) {
  $('crSw').style.background = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
  $('crHex').textContent = crHex(rgb);
  $('crRgb').textContent = rgb.join(', ');
  $('crCmyk').textContent = `${cmyk.c}, ${cmyk.m}, ${cmyk.y}, ${cmyk.k}`;
}

function crTick() {
  const v = $('crVideo');
  if (!v.videoWidth || crFrozen) return;
  crCanvas.width = v.videoWidth; crCanvas.height = v.videoHeight;
  const ctx = crCanvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(v, 0, 0);
  const d = ctx.getImageData(0, 0, crCanvas.width, crCanvas.height).data;
  crRawNow = crAverage(d, crCanvas.width, crCanvas.height, CR_SQUARE).map(x => Math.round(x));
  const rgb = crBalance(crRawNow, crWhite);
  crShow(rgb, crCmyk(rgb));
}

async function crStart() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    crNote('This window cannot use the camera.');
    return;
  }
  try {
    crStream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  } catch (e) {
    crNote('The camera is not available. Check that a camera is connected and that this app is allowed to use it (Windows Settings > Privacy & security > Camera).');
    return;
  }
  if ($('crM').classList.contains('hide')) { crStop(); return; } // closed while the camera was starting
  const v = $('crVideo');
  v.srcObject = crStream;
  await v.play().catch(() => {});
  crNote('Hold a print colour inside the square. Camera colour is approximate; for an exact match use your printer profile or a Pantone guide.');
  crTimer = setInterval(crTick, 250);
}

function crStop() {
  clearInterval(crTimer); crTimer = 0;
  if (crStream) crStream.getTracks().forEach(t => t.stop());
  crStream = null;
  $('crVideo').srcObject = null;
}

function openColour() {
  crFrozen = false; $('crFreeze').textContent = 'Freeze';
  $('crM').classList.remove('hide');
  crStart();
}
function closeColour() {
  $('crM').classList.add('hide');
  crStop();
}

$('crOpen').addEventListener('click', openColour);
$('crX').addEventListener('click', closeColour);
$('crM').addEventListener('click', e => { if (e.target.id === 'crM') closeColour(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('crM').classList.contains('hide')) closeColour(); });
$('crWhite').addEventListener('click', () => {
  if (!crRawNow) { crNote('Wait for the camera to show the picture, then press Set white with white paper in the square.'); return; }
  crWhite = crRawNow.slice();
  crNote('White set. Readings now use this light. Press Clear white to go back.');
});
$('crClear').addEventListener('click', () => { crWhite = null; crNote('White cleared. Press Set white again for a white sheet under this light.'); });
$('crFreeze').addEventListener('click', () => {
  crFrozen = !crFrozen;
  $('crFreeze').textContent = crFrozen ? 'Resume' : 'Freeze';
});
