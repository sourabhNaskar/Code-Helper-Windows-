// Several chats in one window. Each chat tab is its own page with its own folder, chat and undo.
// Self-update is NOT allowed to change this file.
const { ipcMain, WebContentsView, shell } = require('electron');
const { AsyncLocalStorage } = require('async_hooks');
const path = require('path');
const MAX = 4, BAR = 40;
const who = new AsyncLocalStorage(), tabs = new Map();
let win, bar, shown, split = false, count = 0, opts;
const blank = () => ({ folder: null, chat: null, undo: [], busy: false, running: false, no: 0, docs: [], edits: [], proposals: [], send() {} });
const nobody = blank();

// Every request from a page remembers which tab it came from, and only a known
// app tab may use the IPC surface at all. A page that somehow ran script (or a
// stray window) cannot call apply/saveKeys/cyber/etc. The engine window has its
// own sender check in engine.js, so its one channel is exempt here.
const EXEMPT = new Set(['engineSession', 'ready']);
const handle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (name, fn) => handle(name, (e, ...a) => {
  if (!EXEMPT.has(name) && !tabs.has(e.sender.id)) throw new Error('Blocked: unknown sender.');
  return who.run(e.sender.id, () => fn(e, ...a));
});

const cur = () => tabs.get(who.getStore()) || nobody;
const list = () => [...tabs.values()];
const tabBusy = t => !!(t.busy || t.running);
function layout() {
  const [w, h] = win.getContentSize(), all = list();
  all.forEach((t, i) => {
    const on = split || t === shown;
    t.view.setVisible(on);
    if (!on) return;
    const each = Math.floor(w / (split ? all.length : 1));
    t.view.setBounds({ x: split ? i * each : 0, y: BAR, width: each, height: h - BAR });
  });
}
const js = (t, code) => t.view.webContents.executeJavaScript(code).catch(() => {});
function show(t) {
  shown = t; layout(); js(t, 'refresh()');
}
function add() {
  if (tabs.size >= MAX) return;
  const view = new WebContentsView({ webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false } });
  const t = { ...blank(), view, no: ++count };
  const id = view.webContents.id;
  t.send = (...a) => { if (!view.webContents.isDestroyed()) view.webContents.send(...a); };
  view.webContents.setWindowOpenHandler(({ url }) => {
    // only plain https links the app itself allows may leave the app
    let ok = false;
    try { const u = new URL(url); ok = u.protocol === 'https:' && !u.username && !u.password && opts.allow(url); } catch {}
    if (ok) shell.openExternal(url);
    return { action: 'deny' };
  });
  view.webContents.on('will-navigate', e => e.preventDefault());
  tabs.set(id, t);
  win.contentView.addChildView(view);
  // only the first tab greets you and loads the news
  view.webContents.loadFile(path.join(__dirname, 'index.html'), t.no > 1 ? { query: { extra: '1' } } : {});
  show(t);
}
function init(window, options) {
  win = window; opts = options;
  bar = win.webContents;
  bar.loadFile(path.join(__dirname, 'tabs.html'));
  win.on('resize', layout);
  add();
}
const fromBar = fn => (e, ...a) => e.sender === bar ? fn(...a) : null;
handle('tabs:list', fromBar(() => ({ split, full: tabs.size >= MAX, items: list().map(t => ({ no: t.no, name: t.chat?.title || 'New chat', busy: tabBusy(t), on: t === shown })) })));
handle('tabs:add', fromBar(add));
handle('tabs:show', fromBar(no => { const t = list().find(x => x.no === no); if (t) show(t); }));
handle('tabs:split', fromBar(() => { split = !split; layout(); }));
handle('tabs:close', fromBar(no => {
  const t = list().find(x => x.no === no);
  if (!t || tabs.size < 2) return 'Keep at least one chat tab open.';
  if (tabBusy(t)) return 'That tab is still working. Wait for it to finish, then close it.';
  const wasShown = shown === t;
  tabs.delete(t.view.webContents.id);
  win.contentView.removeChildView(t.view);
  t.view.webContents.close();
  // show() also refreshes the newly shown tab, so its folder/chat/limits are current
  if (wasShown) show(list()[0]); else layout();
  return '';
}));

module.exports = {
  init, cur,
  send: (...a) => list().forEach(t => t.send(...a)),
  // busy in some OTHER tab (kept for existing callers)
  anyBusy: () => list().some(t => t !== cur() && tabBusy(t)),
  // busy anywhere, including the tab that asked: updates/restarts must use this,
  // or an update can kill the very chat/build/command that started it
  anyBusyIncludingCurrent: () => list().some(tabBusy),
  isKnownTab: senderId => tabs.has(senderId),
  openElsewhere: id => list().some(t => t !== cur() && t.chat?.id === id)
};
