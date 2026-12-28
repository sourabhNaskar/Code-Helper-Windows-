// Several chats in one window. Each chat tab is its own page with its own folder, chat and undo.
// Self-update is NOT allowed to change this file.
const { ipcMain, WebContentsView, shell } = require('electron');
const { AsyncLocalStorage } = require('async_hooks');
const path = require('path');
const MAX = 4, BAR = 40;
const who = new AsyncLocalStorage(), tabs = new Map();
let win, bar, shown, split = false, count = 0, opts;
const blank = () => ({ folder: null, chat: null, undo: [], busy: false, running: false, no: 0, send() {} });
const nobody = blank();

// every request from a page remembers which tab it came from
const handle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (name, fn) => handle(name, (e, ...a) => who.run(e.sender.id, () => fn(e, ...a)));

const cur = () => tabs.get(who.getStore()) || nobody;
const list = () => [...tabs.values()];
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
  view.webContents.setWindowOpenHandler(({ url }) => { if (opts.allow(url)) shell.openExternal(url); return { action: 'deny' }; });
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
handle('tabs:list', fromBar(() => ({ split, full: tabs.size >= MAX, items: list().map(t => ({ no: t.no, name: t.chat?.title || 'New chat', busy: t.busy || t.running, on: t === shown })) })));
handle('tabs:add', fromBar(add));
handle('tabs:show', fromBar(no => { const t = list().find(x => x.no === no); if (t) show(t); }));
handle('tabs:split', fromBar(() => { split = !split; layout(); }));
handle('tabs:close', fromBar(no => {
  const t = list().find(x => x.no === no);
  if (!t || tabs.size < 2 || t.busy || t.running) return;
  tabs.delete(t.view.webContents.id);
  win.contentView.removeChildView(t.view);
  t.view.webContents.close();
  if (shown === t) shown = list()[0];
  layout();
}));

module.exports = {
  init, cur,
  send: (...a) => list().forEach(t => t.send(...a)),
  anyBusy: () => list().some(t => t !== cur() && (t.busy || t.running)),
  openElsewhere: id => list().some(t => t !== cur() && t.chat?.id === id)
};
