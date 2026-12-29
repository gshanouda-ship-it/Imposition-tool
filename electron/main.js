const { app, BrowserWindow, Menu, shell, ipcMain, dialog, nativeTheme, clipboard } = require('electron');
// 7.0.8: draw without the graphics card (avoids white screens when the GPU driver resets)
app.disableHardwareAcceleration();
// keep the saved templates and settings from earlier versions (their data folder kept its old name)
{ const p = require('path'), f = require('fs'), was = p.join(app.getPath('appData'), 'Print Three Imposition Tool'); try { if (f.existsSync(was)) app.setPath('userData', was); } catch (e) {} }
const path = require('path');
const fs = require('fs');
// the offline license check (8.1.8): see license.js
const lic = require('./license');

// the folder the artwork was opened from, per window: Save dialogs start there
const saveDirs = new Map();
// documents the page cannot read itself are converted with Office / LibreOffice / Ghostscript on this PC
const { convert, toCSV } = require('./convert');
const pdfTools = require('./pdf-tools');
const pdf = pdfTools.makeTools({ getWindow: () => win, message: (o) => themedMsg(o) });
ipcMain.handle('p3i-convert', async (e, filePath) => {
  const script = path.join(process.resourcesPath || __dirname, 'convert.ps1');
  const s = fs.existsSync(script) ? script : path.join(__dirname, 'convert.ps1');
  try { return await convert(filePath, s); } catch (x) { return { ok: false, error: x.message }; }
});
ipcMain.handle('p3i-tocsv', async (e, filePath) => {
  const script = path.join(process.resourcesPath || __dirname, 'convert.ps1');
  const s = fs.existsSync(script) ? script : path.join(__dirname, 'convert.ps1');
  try { return await toCSV(filePath, s); } catch (x) { return { ok: false, error: x.message }; }
});
// Printing: the page sends the sheet as HTML (one image per page, sized to the paper);
// a hidden window with that HTML is printed to the chosen printer (or the Windows print dialog)
ipcMain.handle('p3i-printers', async (e) => {
  try { const l = await e.sender.getPrintersAsync(); return l.map(p => ({ name: p.name, display: p.displayName || p.name, isDefault: !!p.isDefault })); } catch (x) { return []; }
});
// Printer properties (/p) and printing preferences (/e): the driver's own Windows dialogs
ipcMain.handle('p3i-printer-props', (e, name, kind) => new Promise(resolve => {
  if (process.platform !== 'win32') return resolve({ ok: false, error: 'Printer properties open on Windows only.' });
  const cp = require('child_process');
  const args = ['printui.dll,PrintUIEntry', kind === 'defaults' ? '/e' : '/p'];
  if (name && typeof name === 'string') args.push('/n', name);
  try {
    const child = cp.spawn('rundll32.exe', args, { detached: true, stdio: 'ignore', windowsHide: false });
    child.on('error', x => resolve({ ok: false, error: x.message }));
    child.unref();
    resolve({ ok: true });
  } catch (x) { resolve({ ok: false, error: x.message }); }
}));
// Electron ignores the printer name when the Windows print dialog is shown, and the dialog opens on the
// system default printer. So for the dialog only, the chosen printer is made the default while the dialog
// is open, and the previous default is put back when the job is sent or cancelled.
const cp = require('child_process');
function psRun(cmd, env) {
  return new Promise(res => cp.execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd],
    { windowsHide: true, env: { ...process.env, ...env } }, (err, out) => res(err ? null : String(out || '').trim())));
}
const setDefaultPrinter = name => psRun('(New-Object -ComObject WScript.Network).SetDefaultPrinter($env:P3I_PRN)', { P3I_PRN: name });
ipcMain.handle('p3i-print', (e, job) => new Promise(resolve => {
  if (!job || typeof job.html !== 'string') return resolve({ ok: false, error: 'nothing to print' });
  const file = path.join(app.getPath('temp'), `p3i-print-${Date.now()}.html`);
  let w = null, restore = null;
  const done = r => {
    try { if (w && !w.isDestroyed()) w.destroy(); } catch (x) {}
    fs.unlink(file, () => {});
    if (restore) restore().then(() => resolve(r)); else resolve(r);
  };
  try {
    fs.writeFileSync(file, job.html, 'utf8');
    w = new BrowserWindow({ show: false, width: 1200, height: 900, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, javascript: false } });
    w.loadFile(file).then(async () => {
      if (!job.silent && job.deviceName && process.platform === 'win32') {
        const list = await e.sender.getPrintersAsync();
        const cur = list.find(p => p.isDefault);
        if (!cur || cur.name !== job.deviceName) {
          if (await setDefaultPrinter(job.deviceName) !== null && cur) restore = () => setDefaultPrinter(cur.name);
        }
      }
      w.webContents.print({
        silent: !!job.silent, deviceName: job.deviceName || undefined,
        copies: Math.max(1, Math.min(999, +job.copies || 1)), collate: !!job.collate, color: job.color !== false,
        printBackground: true, margins: { marginType: 'none' },
        // the sheet's own size (inches to microns); the page's CSS size only when none is given
        ...(job.pageW > 0 && job.pageH > 0
          ? { pageSize: { width: Math.round(job.pageW * 25400), height: Math.round(job.pageH * 25400) } }
          : { preferCSSPageSize: true }),
      }, (ok, reason) => done(ok ? { ok: true } : { ok: false, error: reason || 'failed' }));
    }).catch(x => done({ ok: false, error: x.message }));
  } catch (x) { done({ ok: false, error: x.message }); }
}));
// Fiery hot folder: choose the folder, and copy a finished file into it
ipcMain.handle('p3i-pick-dir', async (e) => {
  const w = BrowserWindow.fromWebContents(e.sender) || undefined;
  const r = await dialog.showOpenDialog(w, { title: 'Choose the Fiery hot folder', properties: ['openDirectory'] });
  return r.canceled || !r.filePaths || !r.filePaths[0] ? '' : r.filePaths[0];
});
ipcMain.handle('p3i-write-to-dir', (e, dir, name, bytes) => {
  try {
    let isDir = false; try { isDir = typeof dir === 'string' && path.isAbsolute(dir) && fs.statSync(dir).isDirectory(); } catch (x) {}
    if (!isDir)
      return { ok: false, missing: true, error: 'The Fiery hot folder cannot be found. Choose it again with Fiery folder.' };
    const base = path.basename(String(name || 'job.pdf')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') || 'job.pdf';
    const full = path.join(dir, base);
    fs.writeFileSync(full, Buffer.from(bytes));
    return { ok: true, path: full };
  } catch (x) {
    const denied = x && (x.code === 'EPERM' || x.code === 'EACCES');
    return { ok: false, error: denied ? 'Windows would not let the app write to the Fiery hot folder. Check the folder permissions.' : 'Could not send the file to the Fiery hot folder: ' + (x && x.message ? x.message : x) };
  }
});
ipcMain.on('p3i-save-dir', (e, dir) => { try { if (typeof dir === 'string' && path.isAbsolute(dir) && fs.statSync(dir).isDirectory()) saveDirs.set(e.sender.id, dir); } catch (x) {} });

if (!app.requestSingleInstanceLock()) app.quit();
let win;
// Preferences from the app's Preferences window (saved on this PC)
const prefsFile = () => path.join(app.getPath('userData'), 'prefs.json');
function readPrefs() { try { return JSON.parse(fs.readFileSync(prefsFile(), 'utf8')) || {}; } catch (e) { return {}; } }
ipcMain.handle('p3i-set-prefs', (e, p) => {
  try { fs.writeFileSync(prefsFile(), JSON.stringify(p || {})); } catch (x) {}
  if (win && !win.isDestroyed()) { win.setFullScreen(!!(p && p.fullscreen)); win.setMenuBarVisibility(true); }
  return { ok: true };
});

// closing asks the page first (unsaved changes); allowClose is set once the user has chosen
let allowClose = false;
// Theme: Match Windows, Light or Dark. Every window (including Settings and Help) follows this.
ipcMain.on('p3i-theme', (e, v) => { nativeTheme.themeSource = (v === 'light' || v === 'dark') ? v : 'system'; });
ipcMain.on('p3i-close-now', () => { allowClose = true; if (win && !win.isDestroyed()) win.close(); });

function openSettings() {
  const w = BrowserWindow.getFocusedWindow() || win;
  if (w) w.webContents.executeJavaScript('window.p3iOpenSettings && window.p3iOpenSettings()').catch(() => {});
}
function create() {
  win = new BrowserWindow({
    width: 1440, height: 940, minWidth: 900, minHeight: 600,
    title: 'Imposition Tool',
    icon: path.join(__dirname, 'app', 'icon.png'),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#121315' : '#f4f3ef',
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, preload: path.join(__dirname, 'preload.js') },
  });
  win.once('ready-to-show', () => {
    const p = readPrefs();
    if (p.resize) { win.setSize(1440, 940); win.center(); }
    else if (p.center) { win.unmaximize(); win.center(); }
    else win.maximize();
    win.show();
    win.setMenuBarVisibility(true);   // the menu bar (File, View, Help) always stays visible
    if (p.fullscreen) win.setFullScreen(true);
  });
  win.on('close', e => { if (allowClose) return; e.preventDefault(); win.webContents.send('p3i-close-request'); });
  win.on('closed', () => { if (installWhenClosed && updater) { installWhenClosed = false; updater.quitAndInstall(); } });
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  // 7.0.8: if the page process dies, reload the window so it doesn't stay white
  win.webContents.on('render-process-gone', (e, d) => { if (d.reason !== 'clean-exit' && win && !win.isDestroyed()) setTimeout(() => { if (win && !win.isDestroyed()) win.loadFile(path.join(__dirname, 'app', 'index.html')); }, 300); });

  // keep the app on its own page; open real web links in the browser
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });

  // let the tool list and embed the fonts installed on this computer (Data merge fields)
  const ses = win.webContents.session;
  ses.setPermissionRequestHandler((wc, permission, cb) => cb(['local-fonts', 'clipboard-sanitized-write'].includes(permission)));
  ses.setPermissionCheckHandler((wc, permission) => ['local-fonts', 'clipboard-sanitized-write'].includes(permission));

  // "Save imposed PDF" opens a normal Windows Save As dialog
  // the dialog opens in the folder the artwork came from (or Documents)
  win.webContents.session.on('will-download', (e, item, wc) => {
    let dir = (wc && saveDirs.get(wc.id)) || app.getPath('documents');
    try { if (!fs.statSync(dir).isDirectory()) dir = app.getPath('documents'); } catch (x) { dir = app.getPath('documents'); }
    item.setSaveDialogOptions({
      title: /\.html?$/i.test(item.getFilename()) ? 'Save HTML' : 'Save PDF',
      defaultPath: path.join(dir, item.getFilename()),
      filters: (() => { const ext = (path.extname(item.getFilename()) || '.pdf').slice(1).toLowerCase(); return [{ name: ext === 'html' ? 'Web page (HTML)' : ext.toUpperCase(), extensions: [ext] }]; })(),
    });
  });
}

// File > Print: press the Print button of the open job (the job is inside the page's frame)
function printFromMenu() {
  const w = BrowserWindow.getFocusedWindow() || win;
  if (!w) return;
  w.webContents.mainFrame.framesInSubtree.forEach(f => {
    if (/app\.html/.test(f.url)) f.executeJavaScript("(()=>{const b=document.getElementById('printBtn'); if (b && !b.disabled) b.click();})()").catch(() => {});
  });
}
// About: a two-pane help window (features on the left, how to use them on the right)
let helpWin = null;
function openHelp() {
  if (helpWin && !helpWin.isDestroyed()) { helpWin.focus(); return; }
  helpWin = new BrowserWindow({ width: 1080, height: 720, minWidth: 780, minHeight: 500, title: 'About Imposition Tool', autoHideMenuBar: true, icon: path.join(__dirname, 'app', 'app-icon.png'),
    parent: win && !win.isDestroyed() ? win : undefined, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
  helpWin.loadFile(path.join(__dirname, 'app', 'help.html'), { query: { v: app.getVersion() } });
  helpWin.on('closed', () => { helpWin = null; });
}
// License (8.1.8). A signed license file unlocks the program; without one, a 30-day trial runs from the first start.
const licenseFile = () => path.join(app.getPath('userData'), 'license.json');
const trialFile = () => path.join(app.getPath('userData'), 'trial.json');
let machineIdCache = '';
function thisMachineId() { if (!machineIdCache) machineIdCache = lic.machineId(path.join(app.getPath('userData'), 'machine-fallback.txt')); return machineIdCache; }
function licenseState() { return lic.status({ licenseFile: licenseFile(), trialFile: trialFile(), machineId: thisMachineId() }); }
async function showMachineId() {
  const id = thisMachineId();
  const r = await themedMsg({ type: 'info', title: 'Activation', message: 'Machine ID: ' + id, detail: 'Send this ID to get a license for this computer. A license made for this ID works only on this computer.', buttons: ['Copy ID', 'Close'], defaultId: 0, cancelId: 1 });
  if (r === 0) clipboard.writeText(id);
}
async function installLicense() {
  const r = await dialog.showOpenDialog(win && !win.isDestroyed() ? win : null, { title: 'Choose the license file', filters: [{ name: 'License file', extensions: ['json'] }], properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return false;
  let text = '';
  try { text = fs.readFileSync(r.filePaths[0], 'utf8'); } catch (e) { text = ''; }
  const v = lic.verify(text, { machineId: thisMachineId() });
  if (!v.ok) { await themedMsg({ type: 'error', title: 'License', message: 'This license file cannot be used.', detail: v.reason, buttons: ['OK'] }); return false; }
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(licenseFile(), text);
  } catch (e) {
    await themedMsg({ type: 'error', title: 'License', message: 'The license could not be saved.', detail: String(e && e.message || e), buttons: ['OK'] });
    return false;
  }
  await themedMsg({ type: 'info', title: 'License', message: 'Licensed to ' + v.data.licensee, detail: v.data.expires ? 'Valid until ' + v.data.expires + '.' : 'No end date.', buttons: ['OK'] });
  return true;
}
async function checkLicense() {
  const st = licenseState();
  if (st.state === 'unenforced' || st.state === 'licensed') return;
  if (st.state === 'trial') {
    if (st.daysLeft <= 7) themedMsg({ type: 'info', title: 'Trial', message: 'Trial: ' + st.daysLeft + (st.daysLeft === 1 ? ' day' : ' days') + ' left.', detail: 'Help > Install license file unlocks the program.', buttons: ['OK'] });
    return;
  }
  const r = await themedMsg({ type: 'warning', title: 'License', message: 'Imposition Tool needs a license.', detail: st.reason + '\n\nChoose Install license to load the license file you were sent.', buttons: ['Install license…', 'Exit'], defaultId: 0, cancelId: 1 });
  if (r === 0 && await installLicense()) return;
  app.quit();
}
function showLicenseStatus() {
  const st = licenseState();
  let message, detail = '';
  if (st.state === 'unenforced') message = 'This build has no license check.';
  else if (st.state === 'licensed') { message = 'Licensed to ' + st.licensee; detail = st.expires ? 'Valid until ' + st.expires + '.' : 'No end date.'; }
  else if (st.state === 'trial') message = 'Trial: ' + st.daysLeft + (st.daysLeft === 1 ? ' day' : ' days') + ' left.';
  else { message = 'Not licensed.'; detail = st.reason; }
  themedMsg({ type: 'info', title: 'License', message, detail, buttons: ['OK'] });
}

const menu = Menu.buildFromTemplate([
  { label: 'File', submenu: [{ label: 'New window', accelerator: 'Ctrl+N', click: create }, { label: 'Print…', accelerator: 'Ctrl+P', click: printFromMenu }, { type: 'separator' }, { label: 'PDF tools', submenu: [{ label: 'Merge PDFs…', click: pdf.merge }, { label: 'Split PDF…', click: pdf.split }, { label: 'Reorder pages…', click: pdf.reorder }, { label: 'Compress PDF…', click: pdf.compress }] }, { type: 'separator' }, { label: 'Preferences…', accelerator: 'Ctrl+,', click: openSettings }, { type: 'separator' }, { role: 'quit', label: 'Exit' }] },
  { label: 'View', submenu: [{ role: 'reload' }, { type: 'separator' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
  { label: 'Help', submenu: [{ label: 'About', click: openHelp }, { label: 'Check for Updates…', click: checkForUpdatesNow }, { type: 'separator' }, { label: 'License status…', click: showLicenseStatus }, { label: 'Install license file…', click: installLicense }, { label: 'Machine ID for activation…', click: showMachineId }] },
]);

// Updates: the app checks GitHub for a newer version each time it opens. If one is found, it downloads,
// the app restarts to install it, and the new version opens. Help > Check for Updates… does the same on demand,
// and also tells you when you are already up to date.
// Only runs in the installed app, not during development.
let updater = null, manualCheck = false;
// set when the user chooses Install: the update starts only after the window has closed, so unsaved work is handled first
let installWhenClosed = false;
// Release notes for every version after the installed one, up to and including the new one.
function releaseNotesBetween(fromVer, toVer) {
  const num = v => String(v || '').replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
  const cmp = (a, b) => { const x = num(a), y = num(b); for (let k = 0; k < 3; k++) { if ((x[k] || 0) !== (y[k] || 0)) return (x[k] || 0) - (y[k] || 0); } return 0; };
  return new Promise(resolve => {
    const req = require('https').get({ host: 'api.github.com', path: '/repos/gshanouda-ship-it/Imposition-tool/releases?per_page=40', headers: { 'User-Agent': 'Imposition-Tool', Accept: 'application/vnd.github+json' } }, res => {
      let body = '';
      res.on('data', c => { body += c; });
      res.on('end', () => {
        try {
          const list = JSON.parse(body);
          if (!Array.isArray(list)) return resolve('');
          const picked = list.filter(r => !r.draft && cmp(r.tag_name, fromVer) > 0 && (!toVer || cmp(r.tag_name, toVer) <= 0))
            .sort((a, b) => cmp(a.tag_name, b.tag_name));
          resolve(picked.map(r => `${r.tag_name.replace(/^v/, '')}\n${(r.body || '').trim() || '• (no notes)'}`).join('\n\n'));
        } catch (e) { resolve(''); }
      });
    });
    req.on('error', () => resolve(''));
    req.setTimeout(8000, () => { req.destroy(); resolve(''); });
  });
}
function setupUpdates() {
  if (!app.isPackaged) return;
  try {
    updater = require('electron-updater').autoUpdater;
    updater.autoDownload = true;
    updater.autoInstallOnAppQuit = false;  // a downloaded update installs only when the user chooses Install; Later asks again next time
    updater.setFeedURL({ provider: 'github', owner: 'gshanouda-ship-it', repo: 'Imposition-tool' });
    updater.on('update-not-available', () => {
      if (!manualCheck) return; manualCheck = false;
      themedMsg({ type: 'info', message: 'You have the latest version.', detail: `Imposition Tool ${app.getVersion()} is up to date.`, buttons: ['OK'] });
    });
    updater.on('update-downloaded', async info => {
      const ver = info && info.version ? info.version : '';
      manualCheck = false;
      const w = BrowserWindow.getFocusedWindow() || win;
      let dirty = false;
      try { dirty = !!(w && !w.isDestroyed() && await w.webContents.executeJavaScript('!!(window.p3iHasUnsaved && window.p3iHasUnsaved())')); } catch (e) {}
      const notes = await releaseNotesBetween(app.getVersion(), ver);
      const parts = [];
      if (dirty) parts.push('You have unsaved work in open tabs. Install and restart only after you have saved it: the app will ask about unsaved work before it closes.');
      parts.push(notes ? 'What is new:\n\n' + notes : 'What is new: no notes were published for this version.');
      parts.push('Install and restart closes the app first, so you can save. The update installs after the app has closed. Choose Later to keep working. The update stays ready, and this message appears again the next time you open the app.');
      const r = await themedMsg({ type: dirty ? 'warning' : 'info', title: 'Update ready', message: `Imposition Tool ${ver || ''} is ready to install.`.replace('  ', ' '), detail: parts.join('\n\n'), buttons: ['Install and restart', 'Later'], defaultId: 0, cancelId: 1 });
      if (r === 0) {
        // close the window first (this asks about unsaved work); the update installs once it has closed
        installWhenClosed = true;
        if (win && !win.isDestroyed()) win.close(); else if (updater) { installWhenClosed = false; updater.quitAndInstall(); }
      }
    });
    updater.on('error', err => {
      if (!manualCheck) return; manualCheck = false;
      showUpdateError(err);
    });
    updater.checkForUpdates().catch(() => {});
  } catch (e) { updater = null; }
}
function showUpdateError(err) {
  const why = String((err && err.message) || err || '').split('\n')[0].slice(0, 300);
  themedMsg({ type: 'error', message: 'Could not check for updates.', detail: 'Check your internet connection and try again.' + (why ? `\n\nReason: ${why}` : ''), buttons: ['OK'] });
}
// every message box in the app uses the themed dialog of the main window, so it follows the chosen theme (7.18.7)
// returns the index of the button pressed; falls back to the Windows box only if the main window is not there
async function themedMsg(o) {
  if (win && !win.isDestroyed()) {
    try {
      const r = await win.webContents.executeJavaScript(`window.p3iAsk ? window.p3iAsk(${JSON.stringify(o)}) : -1`);
      if (typeof r === 'number' && r >= 0) return r;
    } catch (e) {}
  }
  const btns = o.buttons && o.buttons.length ? o.buttons : ['OK'];
  const r = await dialog.showMessageBox(win && !win.isDestroyed() ? win : null, { type: o.type || 'info', title: o.title || 'Imposition Tool', message: o.message || '', detail: o.detail || '', buttons: btns, defaultId: o.defaultId != null ? o.defaultId : 0, cancelId: o.cancelId != null ? o.cancelId : btns.length - 1, noLink: true });
  return r.response;
}
function checkForUpdatesNow() {
  if (!updater) { themedMsg({ type: 'info', message: 'Updates work in the installed app only.', buttons: ['OK'] }); return; }
  manualCheck = true;
  updater.checkForUpdates().catch(err => { manualCheck = false; showUpdateError(err); });
}
app.whenReady().then(() => { Menu.setApplicationMenu(menu); create(); win.webContents.once('did-finish-load', () => setTimeout(() => checkLicense().catch(() => {}), 600)); setupUpdates(); });
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
