// PDF tools for the File menu: merge, split, reorder and compress.
// The work is done by the pdf-engine addon; if it is not in this build, the menu says so.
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

// Read "1-3, 5, 7-8" into 0-based page groups: one group per comma item when `oneGroupPerItem`,
// otherwise a single flat list in the order typed. Returns { groups } or { error }.
function parsePages(text, total, oneGroupPerItem) {
  const items = String(text || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!items.length) return { error: 'Type at least one page number.' };
  const groups = [];
  for (const item of items) {
    const m = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(item);
    if (!m) return { error: `"${item}" is not a page or a page range such as 2 or 4-6.` };
    const a = Number(m[1]), b = m[2] !== undefined ? Number(m[2]) : a;
    if (a < 1 || b < a || b > total) return { error: `"${item}" is outside pages 1 to ${total}.` };
    const pages = [];
    for (let p = a; p <= b; p++) pages.push(p - 1);
    if (oneGroupPerItem) groups.push(pages);
    else groups.push(...pages.map(p => [p]));
  }
  if (oneGroupPerItem) return { groups };
  return { groups: [groups.flat()] };
}

// A small modal input window. Resolves with the typed text, or null when cancelled.
function askText(parent, { title, label, value }) {
  return new Promise(resolve => {
    const win = new BrowserWindow({
      parent: parent && !parent.isDestroyed() ? parent : undefined,
      modal: !!(parent && !parent.isDestroyed()),
      width: 460, height: 180, resizable: false, minimizable: false, maximizable: false,
      show: false, autoHideMenuBar: true, title,
      webPreferences: { preload: path.join(__dirname, 'pdf-ask-preload.js'), contextIsolation: true, nodeIntegration: false },
    });
    let done = false;
    const finish = v => { if (done) return; done = true; ipcMain.removeListener('pdf-ask-result', onResult); resolve(v); if (!win.isDestroyed()) win.close(); };
    const onResult = (e, v) => finish(typeof v === 'string' ? v : null);
    ipcMain.on('pdf-ask-result', onResult);
    win.on('closed', () => finish(null));
    win.once('ready-to-show', () => win.show());
    win.loadFile(path.join(__dirname, 'pdf-ask.html')).then(() =>
      win.webContents.executeJavaScript(`window.pdfAskSetup(${JSON.stringify({ title, label, value: value || '' })})`)
    ).catch(() => finish(null));
  });
}

async function readPdf(file) {
  return fs.promises.readFile(file);
}

async function openPdfs(parent, multi, title) {
  const r = await dialog.showOpenDialog(parent && !parent.isDestroyed() ? parent : null, {
    title, filters: [{ name: 'PDF files', extensions: ['pdf'] }],
    properties: multi ? ['openFile', 'multiSelections'] : ['openFile'],
  });
  return r.canceled ? [] : r.filePaths;
}

async function saveAs(parent, defaultName, title) {
  const r = await dialog.showSaveDialog(parent && !parent.isDestroyed() ? parent : null, {
    title, defaultPath: defaultName, filters: [{ name: 'PDF files', extensions: ['pdf'] }],
  });
  return r.canceled || !r.filePath ? null : r.filePath;
}

// Each tool takes the main window and a message function (the app's themed dialog).
function makeTools({ getWindow, message }) {
  const parentWin = () => getWindow();
  const report = (title, text) => message({ type: 'error', title, message: text, buttons: ['OK'] });
  const unavailable = () => report('PDF tools', 'PDF tools are not in this build.' + (engineError ? '\n\nReason: ' + engineError : ''));
  const baseName = f => path.basename(f, path.extname(f));

  async function merge() {
    const eng = loadEngine(); if (!eng) return unavailable();
    const files = await openPdfs(parentWin(), true, 'Choose the PDFs to merge, in order');
    if (files.length < 2) { if (files.length) report('Merge PDFs', 'Choose at least two PDF files.'); return; }
    const out = await saveAs(parentWin(), 'Merged.pdf', 'Save merged PDF');
    if (!out) return;
    try {
      const inputs = await Promise.all(files.map(readPdf));
      await fs.promises.writeFile(out, await eng.merge(inputs));
    } catch (e) { report('Merge PDFs', String((e && e.message) || e)); }
  }

  async function split() {
    const eng = loadEngine(); if (!eng) return unavailable();
    const [file] = await openPdfs(parentWin(), false, 'Choose the PDF to split');
    if (!file) return;
    const bytes = await readPdf(file);
    const total = eng.pageCount(bytes);
    if (!total) return report('Split PDF', 'This file could not be read.');
    const text = await askText(parentWin(), { title: 'Split PDF', label: `Pages to save, one file for each item (1 to ${total}). Example: 1-3, 4, 5-7`, value: '' });
    if (text === null) return;
    const { groups, error } = parsePages(text, total, true);
    if (error) return report('Split PDF', error);
    const dir = await dialog.showOpenDialog(parentWin(), { title: 'Choose the folder for the split files', properties: ['openDirectory', 'createDirectory'] });
    if (dir.canceled || !dir.filePaths[0]) return;
    try {
      const outs = await eng.split(bytes, groups);
      outs.forEach((b, i) => fs.writeFileSync(path.join(dir.filePaths[0], `${baseName(file)} part ${i + 1}.pdf`), b));
    } catch (e) { report('Split PDF', String((e && e.message) || e)); }
  }

  async function reorder() {
    const eng = loadEngine(); if (!eng) return unavailable();
    const [file] = await openPdfs(parentWin(), false, 'Choose the PDF to reorder');
    if (!file) return;
    const bytes = await readPdf(file);
    const total = eng.pageCount(bytes);
    if (!total) return report('Reorder pages', 'This file could not be read.');
    const text = await askText(parentWin(), { title: 'Reorder pages', label: `New page order, pages 1 to ${total}, in the order you want them. Example: 3, 1, 2 or 2-4, 1`, value: '' });
    if (text === null) return;
    const { groups, error } = parsePages(text, total, false);
    if (error) return report('Reorder pages', error);
    const out = await saveAs(parentWin(), `${baseName(file)} reordered.pdf`, 'Save reordered PDF');
    if (!out) return;
    try { await fs.promises.writeFile(out, await eng.reorder(bytes, groups[0])); }
    catch (e) { report('Reorder pages', String((e && e.message) || e)); }
  }

  async function compress() {
    const eng = loadEngine(); if (!eng) return unavailable();
    const [file] = await openPdfs(parentWin(), false, 'Choose the PDF to compress');
    if (!file) return;
    const pick = await message({ type: 'question', title: 'Compress PDF', message: 'Choose a size preset.', detail: 'Standard keeps images sharp for printing. Mobile makes a much smaller file for screens and phones.', buttons: ['Standard', 'Mobile', 'Cancel'], defaultId: 0, cancelId: 2 });
    if (pick === 2) return;
    const out = await saveAs(parentWin(), `${baseName(file)} compressed.pdf`, 'Save compressed PDF');
    if (!out) return;
    try {
      await fs.promises.writeFile(out, await eng.compress(await readPdf(file), pick === 1 ? 'mobile' : 'standard'));
    } catch (e) { report('Compress PDF', String((e && e.message) || e)); }
  }

  return { merge, split, reorder, compress };
}

module.exports = { makeTools, parsePages, loadEngine };
