// Bridge for the page: the real path of a file the user opened (so Save dialogs open in the artwork's folder)
const { contextBridge, webUtils, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('p3iDesktop', {
  pathForFile: (file) => { try { return webUtils.getPathForFile(file) || ''; } catch (e) { return ''; } },
  convert: (filePath) => ipcRenderer.invoke('p3i-convert', filePath),
  toCSV: (filePath) => ipcRenderer.invoke('p3i-tocsv', filePath),
  onCloseRequest: (cb) => { ipcRenderer.on('p3i-close-request', () => cb()); },
  closeNow: () => ipcRenderer.send('p3i-close-now'),
  setTheme: v => ipcRenderer.send('p3i-theme', v),
  printers: () => ipcRenderer.invoke('p3i-printers'),
  print: (job) => ipcRenderer.invoke('p3i-print', job),
  printerProps: (name, kind) => ipcRenderer.invoke('p3i-printer-props', name, kind),
  setPrefs: (p) => ipcRenderer.invoke('p3i-set-prefs', p),
  setSaveDir: (dir) => { if (typeof dir === 'string' && dir.length < 1024) ipcRenderer.send('p3i-save-dir', dir); },
  pickDir: () => ipcRenderer.invoke('p3i-pick-dir'),
  writeToDir: (dir, name, bytes) => ipcRenderer.invoke('p3i-write-to-dir', dir, name, bytes),
  pdfAvailable: () => ipcRenderer.invoke('p3i-pdf-available'),
  pdfMerge: (inputs) => ipcRenderer.invoke('p3i-pdf-merge', inputs),
  pdfSplit: (bytes, groups, base) => ipcRenderer.invoke('p3i-pdf-split', bytes, groups, base),
  pdfReorder: (bytes, order, base) => ipcRenderer.invoke('p3i-pdf-reorder', bytes, order, base),
  pdfCompress: (bytes, preset, base) => ipcRenderer.invoke('p3i-pdf-compress', bytes, preset, base),
});
