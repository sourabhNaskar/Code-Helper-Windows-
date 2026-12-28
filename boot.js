// Safety starter. Self-update is NOT allowed to change this file or self.js.
const { app, ipcMain } = require('electron');
const fs = require('fs'), path = require('path');
// the bundled adb folder, so commands can just say "adb"
process.env.PATH = path.join(__dirname, 'platform-tools') + path.delimiter + (process.env.PATH || '');
// Node.js installed while the app was set up is found without restarting Windows
if (process.platform === 'win32') process.env.PATH += path.delimiter + path.join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs');
const flag = path.join(__dirname, '.starting'), bak = path.join(__dirname, 'app_backup');
function restore() {
  if (!fs.existsSync(bak)) return false;
  for (const f of fs.readdirSync(bak)) fs.copyFileSync(path.join(bak, f), path.join(__dirname, f));
  fs.rmSync(bak, { recursive: true, force: true }); fs.rmSync(flag, { force: true });
  return true;
}
// a new update that never started properly is rolled back
const updated = path.join(__dirname, '.updated');
if (fs.existsSync(updated) && fs.existsSync(flag)) { restore(); fs.rmSync(updated, { force: true }); }
fs.writeFileSync(flag, '1');
let ok = false;
ipcMain.handle('ready', () => { ok = true; fs.rmSync(flag, { force: true }); fs.rmSync(updated, { force: true }); });
function failed(e) {
  console.error(e);
  if (fs.existsSync(updated) && restore()) { fs.rmSync(updated, { force: true }); app.relaunch(); }
  app.exit(1);
}
try {
  const main = require('./main');
  require('./admin')(main);
  require('./news');
  require('./build')(main);
  require('./bridge')(main);
  require('./engine')(main);
  require('./self')(main);
  app.whenReady().then(() => setTimeout(() => { if (!ok && fs.existsSync(updated)) failed('New version did not start'); }, 15000));
} catch (e) { failed(e); }
