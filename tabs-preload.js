const { contextBridge, ipcRenderer } = require('electron');
const api = {};
for (const n of ['list', 'add', 'show', 'split', 'close']) api[n] = (...a) => ipcRenderer.invoke('tabs:' + n, ...a);
contextBridge.exposeInMainWorld('tabs', api);
