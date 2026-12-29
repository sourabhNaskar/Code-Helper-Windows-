// Opens the made app in a hidden, locked window (no internet, no access to this app) and collects its errors.
const { app, BrowserWindow, session } = require('electron');
const fs = require('fs'), path = require('path'), { pathToFileURL, fileURLToPath } = require('url');
const wait = ms => new Promise(ok => setTimeout(ok, ms));
const SECRET = /^(\.env.*|.*\.(pem|key|pfx|p12|jks)|settings\.json)$/i;

function pick(folder, saved) {
  const html = saved.filter(f => /\.html?$/i.test(f));
  return [...html.filter(f => /(^|[\\/])index\.html?$/i.test(f)), ...html, 'index.html'].map(f => path.resolve(folder, f))
    .find(f => f.startsWith(path.resolve(folder) + path.sep) && fs.existsSync(f));
}

// only files inside the project folder may load; nothing from the internet
function lock(ses, folder, errors, offline, video) {
  ses.webRequest.onBeforeRequest((d, done) => {
    let ok = /^(data|blob):/.test(d.url);
    if (d.url.startsWith('file:')) {
      try {
        const root = pathToFileURL(fs.realpathSync(folder()) + path.sep).href;
        const f = fs.realpathSync(fileURLToPath(d.url)); ok = pathToFileURL(f).href.startsWith(root) && !SECRET.test(path.basename(f));
      } catch { errors.push('Missing file: ' + decodeURIComponent(d.url.split('/').pop())); }
    }
    if (/^(https?|wss?):/.test(d.url)) offline.push(d.url.slice(0, 100));
    done({ cancel: !ok });
  });
  ses.setPermissionRequestHandler((_, __, done) => done(false));
  // the preview may save the recorded anime (Windows asks where); nothing else is downloaded
  if (!ses.listenerCount('will-download')) ses.on('will-download', (e, item) => { if (!(video && item.getURL().startsWith('blob:') && item.getFilename() === 'anime.webm')) e.preventDefault(); });
}
function safeWindow(ses, options, web = {}) {
  const win = new BrowserWindow({ ...options, webPreferences: { ...web, session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false } });
  win.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  return win;
}

module.exports = async function check(folder, saved = []) {
  const file = folder && pick(folder, saved);
  if (!file) return { skipped: 'No HTML page to test.' };
  const errors = [], offline = [];
  const ses = session.fromPartition('appcheck');
  lock(ses, () => folder, errors, offline);
  const win = safeWindow(ses, { show: false, width: 1000, height: 700 }, { disableDialogs: true });
  const wc = win.webContents;
  wc.setAudioMuted(true);
  wc.on('console-message', (e, level, message) => { if (e.level === 'error' || level === 3) errors.push(String(e.message || message).slice(0, 300)); });
  wc.on('render-process-gone', () => errors.push('The page crashed.'));
  let frozen = false;
  const within = (p, ms) => Promise.race([p, wait(ms).then(() => { frozen = true; })]);
  try {
    await within(win.loadFile(file).catch(e => errors.push('Could not open: ' + e.message)), 8000);
    await wait(800);
    // press the buttons once, like a first tester would
    if (!frozen) await within(wc.executeJavaScript(`(async () => { for (const b of [...document.querySelectorAll('button, input[type=button], input[type=submit]')].slice(0, 15)) { b.click(); await new Promise(r => setTimeout(r, 80)); } })()`).catch(() => {}), 6000);
    await wait(500);
    if (frozen) errors.push('The page stopped responding (possibly an endless loop).');
  } finally { if (!win.isDestroyed()) win.destroy(); }
  return { page: path.relative(folder, file), errors: [...new Set(errors)].slice(0, 8), offline: offline.length > 0 };
};
Object.assign(module.exports, { lock, pick, safeWindow });
