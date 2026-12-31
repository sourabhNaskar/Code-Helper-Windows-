const { contextBridge, ipcRenderer } = require('electron');
const api = {};
for (const n of ['ask', 'addDoc', 'dropDoc', 'listDocs', 'saveDoc', 'preview', 'appUpdate', 'appVersion', 'anime', 'direct', 'faceList', 'faceSave', 'faceFind', 'voiceList', 'voiceMake', 'searchChats', 'getSkills', 'getSecuritySkills', 'getSecuritySkill', 'cyberList', 'cyberInstall', 'cyberRun', 'cyberCancel', 'cyberGetReport', 'saveSkills', 'projectSkill', 'projectNotes', 'pcCheck', 'pcFixList', 'pcFix', 'checkApp', 'folder', 'apply', 'undo', 'run', 'open', 'getKeys', 'saveKeys', 'chats', 'openChat', 'ready', 'selfFix', 'selfApply', 'research', 'deleteChat', 'getMemory', 'setMemory', 'runAdmin', 'check', 'checks', 'testKey', 'checkFree', 'findNew', 'addNew', 'build', 'link', 'engine', 'exportKeys', 'greet', 'news', 'projects']) api[n] = (...a) => ipcRenderer.invoke(n, ...a);
api.onLog = f => ipcRenderer.on('log', (_, t) => f(t));
api.onCyberEvent = f => ipcRenderer.on('cyberEvent', (_, data) => f(data));
api.onDelta = f => ipcRenderer.on('delta', (_, t) => f(t));
api.onAppError = f => ipcRenderer.on('appError', f);
contextBridge.exposeInMainWorld('api', api);
