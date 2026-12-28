// signs the built-in FreeLLMAPI screen in, the same way FreeLLMAPI's own desktop app does
const { contextBridge, ipcRenderer } = require('electron');
const arg = process.argv.find(a => a.startsWith('--engine-token='));
if (arg) { try { localStorage.setItem('freellmapi_dashboard_token', arg.slice(15)); } catch {} }
contextBridge.exposeInMainWorld('__FREEAPI_DESKTOP__', true);
contextBridge.exposeInMainWorld('__FREEAPI_SESSION__', () => ipcRenderer.invoke('engineSession'));
