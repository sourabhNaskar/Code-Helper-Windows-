// The built-in free AI engine (FreeLLMAPI). Self-update is NOT allowed to change this file.
const { app, ipcMain, BrowserWindow, utilityProcess, shell } = require('electron');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const C = require('./core');
// names Code Helper uses -> names the engine uses
const NAMES = { gemini: 'google', groq: 'groq', openrouter: 'openrouter', nvidia: 'nvidia', cloudflare: 'cloudflare' };

module.exports = function (M) {
  let child = null, ready = null, info = null, win = null;
  const data = () => path.join(app.getPath('userData'), 'engine');

  function start() {
    if (ready) return ready;
    fs.mkdirSync(data(), { recursive: true });
    const env = { ...process.env, FREEAPI_ENV_PATH: path.join(data(), 'none.env') };
    for (const k of ['NODE_ENV', 'ENCRYPTION_KEY', 'FREEAPI_DB_PATH', 'HOST', 'PORT']) delete env[k];
    child = utilityProcess.fork(path.join(__dirname, 'engine-host.mjs'), [data(), path.join(__dirname, 'engine', 'web')], { env, stdio: 'pipe' });
    let errors = '';
    child.stdout?.resume();
    child.stderr?.on('data', d => { errors = (errors + d).slice(-600); });
    ready = new Promise((ok, no) => {
      const timer = setTimeout(() => no(new Error('The engine did not start in 60 seconds.')), 60000);
      child.once('message', async m => {
        clearTimeout(timer);
        if (m.error) return no(new Error(m.error));
        info = m; C.P.freellm.port = m.port;
        M.putKey('freellm', m.key);
        await share().catch(e => M.log('Engine: could not copy keys: ' + e.message));
        ok(m);
      });
      child.once('exit', () => {
        clearTimeout(timer);
        no(new Error('The engine stopped. ' + errors));
        child = ready = info = null;
        // the engine screen points at the old port/password: close it, do not leave it stale
        if (win && !win.isDestroyed()) win.destroy();
        win = null;
      });
    });
    ready.catch(e => { M.log('Engine: ' + e.message); child?.kill(); ready = null; });
    return ready;
  }

  const call = async (url, body) => {
    const r = await fetch(`http://127.0.0.1:${info.port}${url}`, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + info.token, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error?.message || 'Error ' + r.status);
    return r.json();
  };

  // keys already saved in Code Helper are added to the engine once (if you delete one there, it stays deleted)
  async function share() {
    if (!info) return;
    const file = path.join(data(), 'shared.json');
    let done = [];
    try { done = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
    const { keys } = M.ai.keys();
    for (const [id, platform] of Object.entries(NAMES)) {
      if (!keys[id]) continue;
      const mark = crypto.createHash('sha256').update(id + ':' + keys[id]).digest('hex');
      if (done.includes(mark)) continue;
      try { await call('/api/keys', { platform, key: keys[id], label: 'Code Helper' }); done.push(mark); }
      catch (e) { M.log(`Engine: ${C.P[id].name} key not added: ${e.message}`); }
    }
    fs.writeFileSync(file, JSON.stringify(done));
  }

  function fresh() {
    // never hang forever: time out, and reject at once if the engine stops
    return new Promise((ok, no) => {
      if (!child || !info) return no(new Error('The engine is not running.'));
      const c = child;
      const done = fn => v => { clearTimeout(timer); c.removeListener('message', onMsg); c.removeListener('exit', onExit); fn(v); };
      const onMsg = m => { if (m && typeof m.token === 'string' && m.token) done(ok)(info.token = m.token); };
      const onExit = () => done(no)(new Error('The engine stopped.'));
      const timer = setTimeout(() => done(no)(new Error('The engine did not answer in 10 seconds.')), 10000);
      c.on('message', onMsg);
      c.once('exit', onExit);
      try { c.postMessage('session'); } catch (e) { done(no)(e); }
    });
  }
  ipcMain.handle('engineSession', e => (win && !win.isDestroyed() && e.sender === win.webContents ? fresh().catch(() => '') : ''));

  ipcMain.handle('engine', async () => {
    try {
      await start(); M.putKey('freellm', info.key); await share(); await fresh();
      if (win && win.isDestroyed()) win = null;
      if (win) { win.show(); win.focus(); return 'Engine screen is open.'; }
      const origin = `http://127.0.0.1:${info.port}`;
      const outside = url => { try { const u = new URL(url); if (u.protocol === 'https:' && !u.username && !u.password) shell.openExternal(u.href); } catch {} };
      win = new BrowserWindow({ width: 1200, height: 800, title: 'Free AI engine', autoHideMenuBar: true, icon: path.join(__dirname, 'icon.png'),
        webPreferences: { preload: path.join(__dirname, 'engine-preload.js'), partition: 'persist:engine', additionalArguments: ['--engine-token=' + info.token] } });
      const wc = win.webContents;
      wc.session.setPermissionRequestHandler((_, __, done) => done(false));
      wc.setWindowOpenHandler(({ url }) => { outside(url); return { action: 'deny' }; });
      wc.on('will-navigate', (e, url) => { if (!url.startsWith(origin + '/')) { e.preventDefault(); outside(url); } });
      const close = () => win?.destroy();
      const others = BrowserWindow.getAllWindows().filter(w => w !== win);
      others.forEach(w => w.once('closed', close));
      win.on('closed', () => { others.forEach(w => !w.isDestroyed() && w.removeListener('closed', close)); win = null; });
      await win.loadURL(origin);
      return 'Engine screen is open. Add more free AI keys on its Keys page.';
    } catch (e) { return 'Engine failed: ' + e.message; }
  });

  app.whenReady().then(() => start().catch(() => {}));
  app.on('will-quit', () => child?.kill());
};
