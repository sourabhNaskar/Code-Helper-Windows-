// Live preview: shows the made app beside the chat, locked like the test window (no internet, no access to this app).
const { BrowserWindow, session, screen } = require('electron');
const fs = require('fs'), path = require('path');
const { lock, pick, safeWindow } = require('./appcheck');
let win = null, folder = null, root = '';

function open(dir, parent) {
  const file = dir && pick(dir, []);
  if (!file) return 'No HTML page in this folder yet. Ask the AI to make a web page first.';
  folder = dir;
  if (!win || win.isDestroyed()) {
    const ses = session.fromPartition('preview');
    lock(ses, () => root, [], [], true);
    const area = parent ? screen.getDisplayMatching(parent.getBounds()).workArea : screen.getPrimaryDisplay().workArea;
    const w = Math.round(area.width * .4);
    if (parent) { parent.unmaximize(); parent.setBounds({ x: area.x, y: area.y, width: area.width - w, height: area.height }); }
    win = safeWindow(ses, { x: area.x + area.width - w, y: area.y, width: w, height: area.height, title: 'Live preview', autoHideMenuBar: true });
    win.on('page-title-updated', e => e.preventDefault());
    win.on('closed', () => { win = null; });
    // closing the app also closes the preview
    parent?.once('closed', () => { if (win && !win.isDestroyed()) win.destroy(); });
  }
  root = dir;
  win.loadFile(file).catch(() => {});
  win.showInactive();
  return 'Live preview is open. It updates when you save files.';
}
function refresh(dir) {
  if (win && !win.isDestroyed() && dir === folder) { const file = pick(dir, []); if (file) win.loadFile(file).catch(() => {}); }
}
module.exports = { open, refresh };
