// PDF engine bridge for the PDF editor's Tools menu (web/docs.js).
// The page sends the file bytes and the choices; this side runs the pdf-engine addon and asks where to save.
const { BrowserWindow, dialog, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

let engine;          // undefined = not tried yet, null = not available
let engineError = '';
function loadEngine() {
  if (engine !== undefined) return engine;
  try {
    engine = require(path.join(__dirname, 'pdf-engine', 'pdf_engine.node'));
  } catch (e) {
    engine = null;
    engineError = String((e && e.message) || e);
  }
  return engine;
}
function needEngine() {
  const eng = loadEngine();
  if (!eng) throw new Error('PDF tools are not in this build.' + (engineError ? ' Reason: ' + engineError : ''));
  return eng;
}
const toBuf = b => Buffer.from(b);
const winOf = e => BrowserWindow.fromWebContents(e.sender) || undefined;
const pdfFilter = [{ name: 'PDF files', extensions: ['pdf'] }];

async function saveDialog(e, name) {
  const r = await dialog.showSaveDialog(winOf(e), { defaultPath: name, filters: pdfFilter });
  return r.canceled || !r.filePath ? null : r.filePath;
}
// Every call answers with { saved } (the file or folder written, or null when cancelled) or { error }.
function handle(channel, fn) {
  ipcMain.handle(channel, async (e, ...args) => {
    try { return { saved: await fn(e, ...args) }; }
    catch (err) { return { error: String((err && err.message) || err) }; }
  });
}

ipcMain.handle('p3i-pdf-available', () => !!loadEngine());

handle('p3i-pdf-merge', async (e, inputs) => {
  const eng = needEngine();
  const out = await saveDialog(e, 'Merged.pdf');
  if (!out) return null;
  await fs.promises.writeFile(out, await eng.merge(inputs.map(toBuf)));
  return out;
});

handle('p3i-pdf-split', async (e, bytes, groups, base) => {
  const eng = needEngine();
  const r = await dialog.showOpenDialog(winOf(e), { title: 'Choose the folder for the split files', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  const dir = r.filePaths[0];
  const outs = await eng.split(toBuf(bytes), groups);
  outs.forEach((b, i) => fs.writeFileSync(path.join(dir, `${base} part ${i + 1}.pdf`), b));
  return dir;
});

handle('p3i-pdf-reorder', async (e, bytes, order, base) => {
  const eng = needEngine();
  const out = await saveDialog(e, `${base} reordered.pdf`);
  if (!out) return null;
  await fs.promises.writeFile(out, await eng.reorder(toBuf(bytes), order));
  return out;
});

handle('p3i-pdf-compress', async (e, bytes, preset, base) => {
  const eng = needEngine();
  const out = await saveDialog(e, `${base} compressed.pdf`);
  if (!out) return null;
  await fs.promises.writeFile(out, await eng.compress(toBuf(bytes), preset));
  return out;
});
