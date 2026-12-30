// Finance window: offline calculators in their own window, locked like the preview window.
const { BrowserWindow, session, screen } = require('electron');
const path = require('path');
const { lock, safeWindow } = require('./appcheck');
let win = null;

function open(parent) {
  if (!win || win.isDestroyed()) {
    const ses = session.fromPartition('finance');
    lock(ses, () => __dirname, [], [], false);
    const area = parent ? screen.getDisplayMatching(parent.getBounds()).workArea : screen.getPrimaryDisplay().workArea;
    const w = Math.min(980, area.width), h = Math.min(760, area.height);
    win = safeWindow(ses, { x: area.x + Math.round((area.width - w) / 2), y: area.y + Math.round((area.height - h) / 2), width: w, height: h, title: 'Finance', autoHideMenuBar: true });
    win.on('page-title-updated', e => e.preventDefault());
    win.on('closed', () => { win = null; });
    parent?.once('closed', () => { if (win && !win.isDestroyed()) win.destroy(); });
  }
  win.loadFile(path.join(__dirname, 'finance.html')).catch(() => {});
  win.show();
  return 'Finance window is open.';
}
module.exports = { open };
