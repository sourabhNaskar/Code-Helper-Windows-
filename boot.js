// Safety starter. Self-update is NOT allowed to change this file or self.js.
const { app, ipcMain } = require('electron');
const fs = require('fs'), path = require('path');
// Only one copy of the app may run: two copies would fight over settings,
// chats and ports. The second copy just exits (the first is focused by main.js).
if (!app.requestSingleInstanceLock()) { app.exit(0); return; }
// the bundled adb folder, so commands can just say "adb"
// (loose ZIP layout: beside the code; packaged: beside the EXE / in resources)
const adbDirs = [path.join(__dirname, 'platform-tools')];
if (process.resourcesPath) adbDirs.push(path.join(process.resourcesPath, 'platform-tools'), path.join(path.dirname(process.execPath), 'platform-tools'));
process.env.PATH = adbDirs.join(path.delimiter) + path.delimiter + (process.env.PATH || '');
// Node.js installed while the app was set up is found without restarting Windows
if (process.platform === 'win32') process.env.PATH += path.delimiter + path.join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs');
// Flags and backups must never be written beside the app code when packaged:
// inside an ASAR archive that folder is read-only and writing would crash.
// Loose ZIP layout keeps them beside the code, so rollback still works there.
const stateDir = app.isPackaged ? app.getPath('userData') : __dirname;
try { fs.mkdirSync(stateDir, { recursive: true }); } catch {}
const flag = path.join(stateDir, '.starting'), bak = path.join(stateDir, 'app_backup');
const updated = path.join(stateDir, '.updated');
const safeRel = rel => typeof rel === 'string' && rel && !path.isAbsolute(rel) && !rel.split(/[\\/]/).includes('..');
function restore() {
  // A packaged app cannot rewrite its own ASAR; there is nothing to restore into.
  if (app.isPackaged || !fs.existsSync(bak)) return false;
  try {
    const manifestFile = path.join(bak, 'manifest.json');
    if (fs.existsSync(manifestFile)) {
      // manifest lists every touched file, including nested, added and deleted ones
      for (const entry of JSON.parse(fs.readFileSync(manifestFile, 'utf8'))) {
        if (!entry || !safeRel(entry.path)) continue;
        const target = path.join(__dirname, entry.path);
        if (entry.existed) {
          fs.mkdirSync(path.dirname(target), { recursive: true });
          fs.copyFileSync(path.join(bak, 'files', entry.path), target);
        } else fs.rmSync(target, { force: true }); // file was added by the update
      }
    } else {
      // old flat backup format (top-level files only)
      for (const f of fs.readdirSync(bak)) fs.copyFileSync(path.join(bak, f), path.join(__dirname, f));
    }
  } catch (e) { console.error('Rollback failed:', e); return false; }
  fs.rmSync(bak, { recursive: true, force: true }); fs.rmSync(flag, { force: true });
  return true;
}
// a new update that never started properly is rolled back
if (fs.existsSync(updated) && fs.existsSync(flag)) { restore(); fs.rmSync(updated, { force: true }); }
try { fs.writeFileSync(flag, '1'); } catch {}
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
