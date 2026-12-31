// Lets another coding app on this PC (OpenCode) use your AI keys THROUGH Code Helper.
// The keys stay encrypted here: the other app gets only a local password. Self-update is NOT allowed to change this file.
const { app, ipcMain, dialog, clipboard } = require('electron');
const fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto'), os = require('os');
const C = require('./core');
const PORT = 8765;
const BASE = { gemini: 'https://generativelanguage.googleapis.com/v1beta/openai', openrouter: 'https://openrouter.ai/api/v1', groq: C.P.groq.base, nvidia: C.P.nvidia.base, freellm: C.P.freellm.base, kilo: C.P.kilo.base, ovh: C.P.ovh.base };

function lock(text, pass) {
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', crypto.pbkdf2Sync(pass, salt, 200000, 32, 'sha256'), iv);
  return 'CH1.' + Buffer.concat([salt, iv, c.update(text, 'utf8'), c.final(), c.getAuthTag()]).toString('base64');
}

module.exports = function (M) {
  let server = null;
  const file = () => path.join(app.getPath('userData'), 'bridge.json');
  const saved = () => { try { return JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { return {}; } };
  const remember = v => { const tmp = file() + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(v)); fs.renameSync(tmp, file()); };

  const fail = (res, status, message) => { if (!res.headersSent) res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: { message } })); };
  const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length > 0 && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  // check the request shape before any provider is chosen or counted
  const validBody = body => body && typeof body === 'object' && Array.isArray(body.messages) && body.messages.length > 0 && body.messages.length <= 500
    && (body.model === undefined || typeof body.model === 'string')
    && body.messages.every(m => m && typeof m === 'object' && ['system', 'user', 'assistant', 'tool'].includes(m.role)
      && (typeof m.content === 'string' || (Array.isArray(m.content) && m.content.every(p => p && typeof p === 'object' && typeof p.type === 'string'))));

  async function chat(body, res) {
    if (!validBody(body)) return fail(res, 400, 'Bad request: messages must be a list of {role, content}');
    const stop = new AbortController();
    res.on('close', () => stop.abort());
    const { keys, s, cool } = M.ai.keys();
    const size = JSON.stringify(body.messages).length;
    const images = /"type":"image_url"/.test(JSON.stringify(body.messages)) ? 1 : 0;
    const list = C.chain('build', size, { keys, limits: s.limits, used: s.used, cool, pick: 'auto', images });
    let last = 'No AI available: add a key in Code Helper, or wait for limits to reset.';
    for (const id of list) {
      try {
        let key = keys[id], base = BASE[id] || C.P[id].base;
        if (id === 'cloudflare') {
          const [account, token] = key.split(':').map(x => x.trim());
          if (!/^[a-f0-9]{32}$/i.test(account) || !token) continue;
          base = `https://api.cloudflare.com/client/v4/accounts/${account}/ai/v1`; key = token;
        }
        // only Google understands its own extra field
        const messages = id === 'gemini' ? body.messages : body.messages.map(m => m.tool_calls ? { ...m, tool_calls: m.tool_calls.map(({ extra_content, ...t }) => t) } : m);
        const model = await M.ai.model(id, keys[id]);
        if (id === 'freellm') base = C.P.freellm.base;
        M.ai.count(id);
        const r = await fetch(base + '/chat/completions', { method: 'POST', headers: { ...(C.P[id].open ? {} : { Authorization: 'Bearer ' + key }), 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...body, model, messages }), signal: AbortSignal.any([stop.signal, AbortSignal.timeout(300000)]) });
        if (!r.ok) {
          last = C.P[id].name + ' error ' + r.status + ': ' + (await r.text()).slice(0, 300);
          // 400 and 413 are about this one request, so the AI stays usable
          if (![400, 413].includes(r.status)) cool[id] = Date.now() + (r.status === 429 ? 600000 : [401, 403].includes(r.status) ? 3600000 : 60000);
          M.log('OpenCode: ' + last);
          continue;
        }
        M.log('OpenCode is using ' + C.P[id].name);
        res.writeHead(200, { 'Content-Type': r.headers.get('content-type') || 'application/json' });
        for await (const part of r.body) res.write(part);
        return res.end();
      } catch (e) {
        if (stop.signal.aborted || res.headersSent) return res.destroy();
        last = C.P[id].name + ': ' + e.message; cool[id] = Date.now() + 60000;
      }
    }
    fail(res, 503, last);
  }

  function start() {
    if (server) return Promise.resolve();
    // fail closed: no saved password, no server
    if (!saved().on || !saved().token || String(saved().token).length < 16) return Promise.reject(new Error('OpenCode is not linked.'));
    const s = http.createServer((req, res) => {
      // only programs on this PC that know the password; web pages are refused
      if (req.headers.origin || ![`127.0.0.1:${PORT}`, `localhost:${PORT}`].includes(req.headers.host)) return fail(res, 403, 'Refused');
      // read the password fresh each time, so a rotated/unlinked one takes effect at once
      const token = saved().on ? saved().token : '';
      if (!token || !same(String(req.headers.authorization || ''), 'Bearer ' + token)) return fail(res, 401, 'Wrong password. Press Link OpenCode again.');
      if (req.method === 'GET' && req.url === '/v1/models') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ object: 'list', data: [{ id: 'auto', object: 'model' }] })); }
      if (req.method !== 'POST' || req.url !== '/v1/chat/completions') return fail(res, 404, 'Not found');
      const parts = []; let n = 0, tooBig = false;
      req.on('data', d => {
        n += d.length;
        if (n > 2e7) { if (!tooBig) { tooBig = true; fail(res, 413, 'Request too large'); } req.destroy(); }
        else parts.push(d);
      });
      req.on('end', () => {
        if (tooBig) return;
        let body;
        try { body = JSON.parse(Buffer.concat(parts)); } catch { return fail(res, 400, 'Bad request'); }
        if (!validBody(body)) return fail(res, 400, 'Bad request: messages must be a list of {role, content}');
        chat(body, res).catch(e => res.headersSent ? res.destroy() : fail(res, 500, e.message));
      });
    });
    return new Promise((ok, no) => { s.once('error', no); s.listen(PORT, '127.0.0.1', () => { server = s; ok(); }); });
  }
  const stopServer = () => { server?.closeAllConnections(); server?.close(); server = null; };

  // our password must not linger in plaintext backups
  const redact = cfg => {
    const copy = JSON.parse(JSON.stringify(cfg || {}));
    for (const map of ['provider', 'providers']) {
      const entry = copy[map]?.codehelper;
      if (entry) { if (entry.options) delete entry.options.apiKey; if (entry.settings) delete entry.settings.apiKey; }
    }
    return copy;
  };
  const cleanBackup = target => { try { fs.rmSync(target + '.backup', { force: true }); } catch {} };

  // adds or removes only our own entry in OpenCode's settings file
  function writeConfig(token) {
    const dir = path.join(os.homedir(), '.config', 'opencode');
    const target = ['opencode.jsonc', 'opencode.json'].map(f => path.join(dir, f)).find(f => fs.existsSync(f)) || path.join(dir, 'opencode.json');
    let cfg = { $schema: 'https://opencode.ai/config.json' };
    if (fs.existsSync(target)) {
      try { cfg = JSON.parse(fs.readFileSync(target, 'utf8')); }
      catch { throw new Error('I did not change ' + target + ' because it has comments or an error. Rename that file, then press Link OpenCode again.'); }
      fs.writeFileSync(target + '.backup', JSON.stringify(redact(cfg), null, 2));
    }
    const v2 = !!cfg.providers, map = v2 ? 'providers' : 'provider';
    if (!token) { delete cfg[map]?.codehelper; }
    else {
      const settings = { baseURL: `http://127.0.0.1:${PORT}/v1`, apiKey: token };
      const models = { auto: { name: 'Auto (your free AIs)', limit: { context: 128000, output: 8192 } } };
      cfg[map] = { ...cfg[map], codehelper: v2
        ? { name: 'Code Helper', package: 'aisdk:@ai-sdk/openai-compatible', settings, models }
        : { name: 'Code Helper', npm: '@ai-sdk/openai-compatible', options: settings, models } };
    }
    fs.mkdirSync(dir, { recursive: true });
    const tmp = target + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2));
    fs.renameSync(tmp, target);
    if (!token) cleanBackup(target);
    return target;
  }

  // your keys, locked with a new password, to paste into the phone app
  ipcMain.handle('exportKeys', async () => {
    const all = M.ai.keys().keys, keys = {};
    for (const id of Object.keys(C.P)) if (id !== 'freellm' && !C.P[id].open && !C.P[id].custom && all[id]) keys[id] = all[id];
    if (!Object.keys(keys).length) return 'No keys saved yet. Add them in Keys first.';
    const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const pass = Array.from({ length: 12 }, () => ABC[crypto.randomInt(ABC.length)]).join('');
    const r = await dialog.showMessageBox({ type: 'warning', buttons: ['Cancel', 'Copy code'], defaultId: 0, cancelId: 0,
      message: 'Phone password: ' + pass.match(/.{4}/g).join('-'),
      detail: 'Write this password down, then press Copy code.\n\nSend the CODE to your own phone only (for example a message to yourself). Never send the password with it, and never share a photo of this window.' });
    if (r.response !== 1) return 'Cancelled.';
    clipboard.writeText(lock(JSON.stringify(keys), pass));
    return 'Code copied. In the phone app open Keys, paste it under "Get keys from PC" and type the password.';
  });

  ipcMain.handle('link', async () => {
    const on = !!saved().on;
    const r = await dialog.showMessageBox({ type: 'question', buttons: on ? ['Cancel', 'Link again', 'Unlink'] : ['Cancel', 'Link'], defaultId: 0, cancelId: 0,
      message: on ? 'OpenCode is linked.' : 'Link OpenCode to Code Helper?',
      detail: 'OpenCode will use your AI keys through Code Helper. The keys are not copied: OpenCode gets a password that works only on this PC, while Code Helper is open.\n\nWhat you type in OpenCode goes to those AI services, and uses the same free limits.' });
    const prev = saved();
    try {
      if (r.response === 2) {
        // config first: if that fails we are still linked and running, as before
        writeConfig(null);
        try { remember({ on: false }); }
        catch (e) { try { if (prev.token) writeConfig(prev.token); } catch {} throw e; }
        stopServer();
        return 'OpenCode unlinked. Close and reopen OpenCode.';
      }
      if (r.response !== 1) return 'Cancelled.';
      // a fresh password every link, so an old copied one stops working
      const token = crypto.randomBytes(24).toString('hex');
      const target = writeConfig(token);
      try { remember({ on: true, token }); }
      catch (e) { try { writeConfig(prev.on && prev.token ? prev.token : null); } catch {} throw e; }
      try { await start(); }
      catch (e) {
        // roll back to the previous consistent state
        try { writeConfig(prev.on && prev.token ? prev.token : null); } catch {}
        remember(prev.on && prev.token ? prev : { on: false });
        throw e;
      }
      return 'Linked. Keep Code Helper open, fully close and reopen OpenCode, then pick the model "Code Helper > Auto".\nSettings added to: ' + target;
    } catch (e) { return 'Link failed: ' + (e.code === 'EADDRINUSE' ? `port ${PORT} is busy. Is Code Helper already open twice?` : e.message); }
  });

  app.whenReady().then(() => { if (saved().on) start().catch(e => M.log('OpenCode link could not start: ' + e.message)); });
};
