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

module.exports = async function check(folder, saved = []) {
  const file = folder && pick(folder, saved);
  if (!file) return { skipped: 'No HTML page to test.' };
  const root = pathToFileURL(fs.realpathSync(folder) + path.sep).href;
  const errors = [], offline = [];
  const ses = session.fromPartition('appcheck');
  // only files inside the project folder may load
  ses.webRequest.onBeforeRequest((d, done) => {
    let ok = /^(data|blob):/.test(d.url);
    if (d.url.startsWith('file:')) {
      try { const f = fs.realpathSync(fileURLToPath(d.url)); ok = pathToFileURL(f).href.startsWith(root) && !SECRET.test(path.basename(f)); }
      catch { errors.push('Missing file: ' + decodeURIComponent(d.url.split('/').pop())); }
    }
    if (/^(https?|wss?):/.test(d.url)) offline.push(d.url.slice(0, 100));
    done({ cancel: !ok });
  });
  ses.setPermissionRequestHandler((_, __, done) => done(false));
  ses.on('will-download', e => e.preventDefault());
  const win = new BrowserWindow({ show: false, width: 1000, height: 700, webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, disableDialogs: true } });
  const wc = win.webContents;
  wc.setAudioMuted(true);
  wc.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', e => e.preventDefault());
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
