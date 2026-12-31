// AI choosing and safe file handling (no Electron here, so it can be tested)
const fs = require('fs'), path = require('path');
const P = {
  gemini: { name: 'Gemini', limit: 200, url: 'https://aistudio.google.com/apikey' },
  openrouter: { name: 'OpenRouter', limit: 50, url: 'https://openrouter.ai/keys' },
  groq: { name: 'Groq', limit: 1000, url: 'https://console.groq.com/keys', base: 'https://api.groq.com/openai/v1' },
  nvidia: { name: 'NVIDIA', limit: 100, url: 'https://build.nvidia.com', base: 'https://integrate.api.nvidia.com/v1' },
  cloudflare: { name: 'Cloudflare', limit: 30, url: 'https://dash.cloudflare.com' },
  freellm: { name: 'FreeLLMAPI', limit: 1000, url: 'https://github.com/tashfeenahmed/freellmapi', base: 'http://127.0.0.1:3001/v1' },
  // open: answers without any key. The saved "key" is only a mark that it was added.
  kilo: { name: 'Kilo (no key)', limit: 200, open: true, url: 'https://kilo.ai', base: 'https://api.kilo.ai/api/gateway' },
  ovh: { name: 'OVH (no key)', limit: 50, open: true, url: 'https://www.ovhcloud.com/en/public-cloud/ai-endpoints/', base: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1' }
};
const ORDER = {
  build: ['gemini', 'freellm', 'openrouter', 'nvidia', 'cloudflare', 'groq', 'kilo', 'ovh'],
  fix: ['gemini', 'freellm', 'nvidia', 'openrouter', 'cloudflare', 'groq', 'kilo', 'ovh'],
  quick: ['freellm', 'groq', 'gemini', 'cloudflare', 'openrouter', 'nvidia', 'kilo', 'ovh']
};
// New AIs found in the public list. Only free, no-card, https services that we do not already have.
function newFrom(list) {
  const host = u => { try { const x = new URL(u); return x.protocol === 'https:' && !x.username && /\.[a-z]{2,}$/i.test(x.hostname) ? x.hostname : ''; } catch { return ''; } };
  const known = new Set(Object.values(P).map(p => host(p.base)).concat('generativelanguage.googleapis.com', 'ai-gateway.kilo.ai', 'openrouter.ai', 'api.cloudflare.com'));
  return (Array.isArray(list?.providers) ? list.providers : []).filter(p => p && p.category === 'ongoing' && p.card_required === false && p.openai_compatible === true
    && /^[a-z0-9-]{2,40}$/.test(p.slug) && host(p.openai_base_url) && !/[{}<>]/.test(p.openai_base_url) && !known.has(host(p.openai_base_url)) && Array.isArray(p.models_free) && p.models_free.length)
    .map(p => ({ id: 'x_' + p.slug, name: String(p.name).slice(0, 60), base: p.openai_base_url.replace(/\/+$/, ''), host: host(p.openai_base_url),
      url: [p.keys_url, p.docs_url].find(u => host(u)) || '', free: p.models_free.map(String).slice(0, 20), checked: String(p.last_verified || '').slice(0, 10) }));
}
// an added AI is tried last, after the built-in ones
function addAI(a) {
  P[a.id] = { name: a.name, limit: 100, url: a.url || a.base, base: a.base, free: a.free, open: !!a.open, custom: true };
  for (const job in ORDER) if (!ORDER[job].includes(a.id)) ORDER[job].push(a.id);
}

function jobType(t, hasFiles) {
  if (/\b(fix|error|bug|not working|broken|wrong|problem|crash)\b/i.test(t)) return 'fix';
  if (/\b(make|build|create|add|new)\b/i.test(t)) return 'build';
  return !hasFiles || t.length < 100 ? 'quick' : 'build';
}
function chain(job, size, s) {
  const limit = id => s.limits[id] || P[id].limit;
  const left = id => limit(id) - (s.used[id] || 0);
  const sees = id => !s.images || id === 'gemini' || id === 'openrouter';
  if (s.pick !== 'auto') return s.keys[s.pick] && sees(s.pick) ? [s.pick] : [];
  // lower score is tried first: job fit, then how much of the daily limit is left, then recent failures
  const fails = s.fails || {};
  const score = id => ORDER[job].indexOf(id) + (left(id) / limit(id) < .1 ? 3 : left(id) / limit(id) < .3 ? 1 : 0) + Math.min(3, fails[id] || 0);
  return ORDER[job]
    .filter(id => sees(id) && s.keys[id] && left(id) > 0 && (s.cool[id] || 0) < Date.now() && !(id === 'groq' && size > 20000))
    .sort((a, b) => score(a) - score(b));
}

const SKIP = /^(engine|platform-tools|_build_exe|_build_apk|\.git|node_modules|dist|build|venv|\.venv|__pycache__|\.codehelper_backup)$/i;
const SECRET = /^\.env|\.(pem|key|pfx|p12)$|secret|credential|password|apikey/i;
const TEXT = /\.(html?|css|js|jsx|ts|tsx|json|py|md|txt|csv|xml|bat|ps1|sql|java|c|cpp|h|cs|php|yml|yaml|ini|toml)$/i;
function readProject(root, max = 80000) {
  const names = [], parts = [], shown = new Set();
  let size = 0;
  (function walk(dir, depth) {
    if (depth > 5 || names.length > 300) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (SKIP.test(e.name) || SECRET.test(e.name) || e.isSymbolicLink()) continue;
      const full = path.join(dir, e.name), rel = path.relative(root, full).split(path.sep).join('/');
      if (e.isDirectory()) { walk(full, depth + 1); continue; }
      names.push(rel);
      if (!TEXT.test(e.name) || e.name === 'package-lock.json') continue;
      const len = fs.statSync(full).size;
      if (size + len > max) continue;
      size += len; shown.add(rel);
      parts.push(`=== FILE: ${rel} ===\n${fs.readFileSync(full, 'utf8')}\n=== END ===`);
    }
  })(root, 0);
  return { names, shown, text: parts.join('\n') };
}
// a path from the AI must stay inside the chosen folder
function safePath(root, rel) {
  const base = fs.realpathSync(root), full = path.resolve(base, rel);
  const inside = p => p.startsWith(base.endsWith(path.sep) ? base : base + path.sep);
  if (!inside(full) || rel.split(/[\\/]/).some(x => SECRET.test(x) || /^\.git$/i.test(x) || x.includes(':'))) throw new Error('Blocked path: ' + rel);
  let cur = full;
  while (!fs.existsSync(cur)) cur = path.dirname(cur);
  const real = fs.realpathSync(cur);
  if (real !== base && !inside(real)) throw new Error('Blocked link: ' + rel);
  return full;
}
function parseReply(text) {
  const files = [], cmds = [];
  let note = text.replace(/\r/g, '').replace(/^=== FILE: (.+?) ===\n([\s\S]*?)\n=== END ===$/gm, (_, p, body) => { const fenced = body.match(/^\s*```[\w+-]*\n([\s\S]*?)\n?```\s*$/); files.push({ path: p.trim(), content: (fenced ? fenced[1] : body) + '\n' }); return ''; });
  note = note.replace(/^=== RUN: (.+?) ===$/gm, (_, c) => { cmds.push(c.trim()); return ''; });
  const cut = /^=== FILE: /m.test(note);
  return { files, cmds, note: note.trim(), cut };
}
function writeFiles(root, files) {
  const list = files.map(f => ({ ...f, full: safePath(root, f.path) }));
  const undo = list.map(f => ({ full: f.full, old: fs.existsSync(f.full) ? fs.readFileSync(f.full) : null }));
  for (const f of list) { fs.mkdirSync(path.dirname(f.full), { recursive: true }); fs.writeFileSync(f.full, f.content); }
  return undo;
}
function undoWrite(undo) {
  for (const u of undo) u.old === null ? fs.rmSync(u.full, { force: true }) : fs.writeFileSync(u.full, u.old);
}
// find old messages about the same topic, without using any AI requests
const COMMON = new Set('this that with from have what when make please about your need want file code like also into them they will would could should there here some more'.split(' '));
const words = t => new Set((String(t).toLowerCase().match(/[\p{L}\p{M}\p{N}]{3,}/gu) || []).filter(w => !COMMON.has(w)));
function recall(all, currentId, text) {
  const want = words(text), hits = [];
  for (const c of all) {
    if (c.id === currentId) continue;
    c.msgs.forEach((m, i) => {
      if (m.role !== 'user') return;
      const have = words(c.title + ' ' + m.content);
      const score = [...want].filter(w => have.has(w)).length;
      if (score) hits.push({ score, text: `Chat "${c.title}"\nUser: ${m.content.slice(0, 300)}\nReply: ${(c.msgs[i + 1]?.content || '').slice(0, 500)}` });
    });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, 4).map(h => h.text).join('\n\n');
}
// only the user's own "remember ..." message is saved as a note
function noteFrom(text) {
  const m = String(text).match(/^\s*(?:please\s+)?remember(?:\s+that)?[\s:,]+([\s\S]{3,500})$/i);
  return m && !/password|api.?key|token|\botp\b|\bpin\b|\d{9,}/i.test(m[1]) ? m[1].trim() : null;
}
module.exports = { newFrom, addAI, recall, noteFrom, P, jobType, chain, readProject, safePath, parseReply, writeFiles, undoWrite };
