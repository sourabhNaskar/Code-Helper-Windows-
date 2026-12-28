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
  const remember = v => fs.writeFileSync(file(), JSON.stringify(v));

  const fail = (res, status, message) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: { message } })); };
  const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

  async function chat(body, res) {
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
    const { token } = saved();
    const s = http.createServer((req, res) => {
      // only programs on this PC that know the password; web pages are refused
      if (req.headers.origin || ![`127.0.0.1:${PORT}`, `localhost:${PORT}`].includes(req.headers.host)) return fail(res, 403, 'Refused');
      if (!same(String(req.headers.authorization || ''), 'Bearer ' + token)) return fail(res, 401, 'Wrong password. Press Link OpenCode again.');
      if (req.method === 'GET' && req.url === '/v1/models') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ object: 'list', data: [{ id: 'auto', object: 'model' }] })); }
      if (req.method !== 'POST' || req.url !== '/v1/chat/completions') return fail(res, 404, 'Not found');
      const parts = []; let n = 0;
      req.on('data', d => { n += d.length; if (n > 2e7) req.destroy(); else parts.push(d); });
      req.on('end', () => {
        let body;
        try { body = JSON.parse(Buffer.concat(parts)); if (!Array.isArray(body.messages)) throw 0; } catch { return fail(res, 400, 'Bad request'); }
        chat(body, res).catch(e => res.headersSent ? res.destroy() : fail(res, 500, e.message));
      });
    });
    return new Promise((ok, no) => { s.once('error', no); s.listen(PORT, '127.0.0.1', () => { server = s; ok(); }); });
  }
  const stopServer = () => { server?.closeAllConnections(); server?.close(); server = null; };

  // adds or removes only our own entry in OpenCode's settings file
  function writeConfig(token) {
    const dir = path.join(os.homedir(), '.config', 'opencode');
    const target = ['opencode.jsonc', 'opencode.json'].map(f => path.join(dir, f)).find(f => fs.existsSync(f)) || path.join(dir, 'opencode.json');
    let cfg = { $schema: 'https://opencode.ai/config.json' };
    if (fs.existsSync(target)) {
      try { cfg = JSON.parse(fs.readFileSync(target, 'utf8')); }
      catch { throw new Error('I did not change ' + target + ' because it has comments or an error. Rename that file, then press Link OpenCode again.'); }
      fs.copyFileSync(target, target + '.backup');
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
    fs.writeFileSync(target, JSON.stringify(cfg, null, 2));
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
    try {
      if (r.response === 2) { stopServer(); remember({ on: false }); writeConfig(null); return 'OpenCode unlinked. Close and reopen OpenCode.'; }
      if (r.response !== 1) return 'Cancelled.';
      remember({ on: true, token: saved().token || crypto.randomBytes(24).toString('hex') });
      await start();
      const target = writeConfig(saved().token);
      return 'Linked. Keep Code Helper open, fully close and reopen OpenCode, then pick the model "Code Helper > Auto".\nSettings added to: ' + target;
    } catch (e) { return 'Link failed: ' + (e.code === 'EADDRINUSE' ? `port ${PORT} is busy. Is Code Helper already open twice?` : e.message); }
  });

  app.whenReady().then(() => { if (saved().on) start().catch(e => M.log('OpenCode link could not start: ' + e.message)); });
};
