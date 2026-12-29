// Bridge for the small page-number input window (pdf-ask.html). Nothing else is exposed.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pdfAsk', {
  submit: (value) => ipcRenderer.send('pdf-ask-result', String(value)),
  cancel: () => ipcRenderer.send('pdf-ask-result', null),
});
