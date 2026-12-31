// Character voices from the Voicebox app (github.com/jamiepine/voicebox) running on this same PC.
let session = null;
try { session = require('electron').session || null; } catch {} // absent under plain node (tests)
const fs = require('fs'), path = require('path');
let lock, pick, safeWindow;
try { ({ lock, pick, safeWindow } = require('./appcheck')); } catch {} // needs Electron; story() checks
const { extras } = require('./anime');
const BASE = 'http://127.0.0.1:17493'; // only this PC, never the internet
const KOKORO = { en: [['af_bella', 'Bella', 'female'], ['af_heart', 'Heart', 'female'], ['af_sky', 'Sky', 'female'], ['am_adam', 'Adam', 'male'], ['am_michael', 'Michael', 'male'], ['am_puck', 'Puck', 'male']], hi: [['hf_alpha', 'Alpha', 'female'], ['hf_beta', 'Beta', 'female'], ['hm_omega', 'Omega', 'male'], ['hm_psi', 'Psi', 'male']] };

async function call(url, body, ms = 30000) {
  let r;
  try { r = await fetch(BASE + url, { method: body ? 'POST' : 'GET', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body), signal: AbortSignal.timeout(ms) }); }
  catch (e) { throw new Error(e.name === 'TimeoutError' ? 'Voicebox took too long.' : 'Voicebox is not running. Install and open Voicebox, then try again.'); }
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error('Voicebox: ' + (typeof j.detail === 'string' ? j.detail : 'error ' + r.status)); }
  return r;
}

// read the story the same way the player does, in a locked hidden window (no internet)
// clips are keyed by speaker + first 600 letters; anime.html looks them up the same way
const clipKey = (by, say) => String(by || '') + '|' + String(say || '').slice(0, 600);
// last usable "data: {...}" line of a Voicebox status stream, or null (never throws)
function parseStatus(text) {
  const lines = String(text || '').split(/\r?\n/).filter(l => l.startsWith('data:'));
  for (let i = lines.length - 1; i >= 0; i--) {
    try { const v = JSON.parse(lines[i].slice(5).trim()); if (v && typeof v === 'object') return v; } catch {}
  }
  return null;
}

async function story(folder) {
  if (!session) throw new Error('Voicebox voices can only be made inside the Code Helper app.');
  const file = folder && pick(folder, []);
  if (!file) throw new Error('Choose your anime folder first.');
  const ses = session.fromPartition('voices');
  lock(ses, () => folder, [], []);
  const win = safeWindow(ses, { show: false }, { disableDialogs: true });
  try {
    await win.loadFile(file);
    const text = await Promise.race([win.webContents.executeJavaScript('typeof S === "object" ? JSON.stringify({ lang: S.lang, cast: S.cast, lines: S.scenes.flatMap(s => s.lines || []) }) : ""'), new Promise((_, no) => setTimeout(() => no(new Error('The story does not load.')), 8000))]);
    if (!text) throw new Error('This folder is not an anime story.');
    const s = JSON.parse(text), lang = String(s.lang || 'en').slice(0, 2);
    const lines = (s.lines || []).map(l => ({ by: s.cast?.[l.by] ? String(l.by) : '', say: String(l.say || '').slice(0, 600) })).filter(l => l.say).slice(0, 400);
    const people = Object.entries(s.cast || {}).map(([id, p]) => ({ id, name: String(p.name || id).slice(0, 30), gender: p.voice === 'male' ? 'male' : 'female' }));
    if (lines.some(l => !l.by)) people.push({ id: '', name: 'Narrator', gender: 'male' });
    return { lang, lines, people };
  } finally { win.destroy(); }
}

async function list(folder) {
  const s = await story(folder);
  if (s.lang === 'bn') throw new Error('Voicebox does not list Bengali. Use the Windows voices for this story.');
  const profiles = await (await call('/profiles')).json();
  const options = [
    ...profiles.filter(p => !String(p.name).startsWith('Code Helper ')).map(p => ({ value: 'p:' + p.id, label: 'My voice: ' + p.name })),
    ...(KOKORO[s.lang] || []).map(([id, name, gender]) => ({ value: 'k:' + id, label: `${name} (${gender})`, gender }))
  ];
  if (!options.length) throw new Error('Make a voice in Voicebox first (it has no ready voice for this language).');
  // a different ready voice for each character
  const taken = new Set();
  for (const p of s.people) {
    const o = options.find(o => o.gender === p.gender && !taken.has(o.value)) || options.find(o => o.gender === p.gender) || options[0];
    p.value = o.value; taken.add(o.value);
  }
  return { people: s.people, options };
}

// ready voices become a profile in Voicebox, once
async function profile(value, lang, known) {
  if (value.startsWith('p:')) {
    const p = known.find(x => x.id === value.slice(2));
    if (!p) throw new Error('That voice is no longer in Voicebox.');
    return { id: p.id, engine: lang === 'hi' && p.voice_type === 'cloned' ? 'chatterbox' : undefined };
  }
  const id = value.slice(2), found = (KOKORO[lang] || []).find(v => v[0] === id);
  if (!found) throw new Error('Unknown voice.');
  const name = `Code Helper ${found[1]} ${id}`;
  const have = known.find(p => p.name === name) || await (await call('/profiles', { name, language: lang, voice_type: 'preset', preset_engine: 'kokoro', preset_voice_id: id, default_engine: 'kokoro' })).json();
  if (!known.includes(have)) known.push(have);
  return { id: have.id, engine: 'kokoro' };
}

async function speak(voice, text, lang) {
  const made = await (await call('/generate', { profile_id: voice.id, text, language: lang, ...(voice.engine ? { engine: voice.engine } : {}) })).json();
  if (!/^[\w-]{1,64}$/.test(made.id)) throw new Error('Voicebox sent an unexpected answer.');
  // the status page stays open until the voice is ready (the first time it downloads a model)
  const status = await (await call(`/generate/${made.id}/status`, null, 900000)).text();
  const last = parseStatus(status);
  if (!last) throw new Error('Voicebox sent an unreadable status. Press Make voices again.');
  if (last.status !== 'completed') throw new Error('Voicebox could not make the voice: ' + (last.error || last.status));
  const audio = Buffer.from(await (await call('/audio/' + made.id, null, 60000)).arrayBuffer());
  return 'data:audio/wav;base64,' + audio.toString('base64');
}

const saved = folder => { try { const t = fs.readFileSync(path.join(folder, 'voices.js'), 'utf8'); return JSON.parse(t.slice(t.indexOf('(') + 1, t.lastIndexOf(');'))); } catch { return { who: {}, clips: {} }; } };

async function make(folder, choice, log) {
  const s = await story(folder), old = saved(folder), known = await (await call('/profiles')).json();
  // start from what is saved: characters with no new choice keep their voice and clips
  const data = { who: { ...(old.who || {}) }, clips: { ...(old.clips || {}) } };
  const voices = {};
  let made = 0, problem = '', size = 0;
  const chosen = new Set();
  for (const p of s.people) {
    const want = choice && typeof choice === 'object' ? String(choice[p.id] || '') : '';
    if (!want) continue; // partial choice: leave this character as saved
    chosen.add(p.id);
    if (old.who?.[p.id] !== want) for (const k of Object.keys(data.clips)) if (k.startsWith(p.id + '|')) delete data.clips[k];
    data.who[p.id] = want;
    voices[p.id] = await profile(want, s.lang, known);
  }
  // drop stale clips only for characters being (re)made; others keep theirs
  const current = new Set(s.lines.map(l => clipKey(l.by, l.say)));
  for (const k of Object.keys(data.clips)) if (chosen.has(k.slice(0, k.indexOf('|'))) && !current.has(k)) delete data.clips[k];
  size = Object.values(data.clips).reduce((n, v) => n + String(v).length, 0);
  for (const [i, l] of s.lines.entries()) {
    const k = clipKey(l.by, l.say);
    if (!voices[l.by] || data.clips[k]) continue; // already saved (same voice, or not chosen this time)
    log(`Voicebox: line ${i + 1} of ${s.lines.length}...`);
    try { data.clips[k] = await speak(voices[l.by], l.say, s.lang); made++; } catch (e) { problem = e.message; break; }
    if ((size += data.clips[k].length) > 80e6) { delete data.clips[k]; problem = 'The story is too long for one voice file.'; break; }
  }
  if (!Object.keys(data.clips).length) throw new Error(problem || 'No voice was chosen.');
  return {
    files: [{ path: 'index.html', content: fs.readFileSync(path.join(__dirname, 'anime.html'), 'utf8') }, { path: 'voices.js', content: `addVoices(${JSON.stringify(data)});\n` }, ...extras(folder).filter(f => f.path !== 'voices.js')],
    message: `${made} new voice lines made, ${Object.keys(data.clips).length} ready.${problem ? ' Stopped: ' + problem + ' Press Make voices again to continue.' : ' Press Play.'}`
  };
}
module.exports = { list, make, clipKey, parseStatus };
