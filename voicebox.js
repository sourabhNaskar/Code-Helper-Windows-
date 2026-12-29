// Character voices from the Voicebox app (github.com/jamiepine/voicebox) running on this same PC.
const { session } = require('electron');
const fs = require('fs'), path = require('path');
const { lock, pick, safeWindow } = require('./appcheck');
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
async function story(folder) {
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
  const last = JSON.parse(status.trim().split('\n').filter(l => l.startsWith('data:')).pop().slice(5));
  if (last.status !== 'completed') throw new Error('Voicebox could not make the voice: ' + (last.error || last.status));
  const audio = Buffer.from(await (await call('/audio/' + made.id, null, 60000)).arrayBuffer());
  return 'data:audio/wav;base64,' + audio.toString('base64');
}

const saved = folder => { try { const t = fs.readFileSync(path.join(folder, 'voices.js'), 'utf8'); return JSON.parse(t.slice(t.indexOf('(') + 1, t.lastIndexOf(');'))); } catch { return { who: {}, clips: {} }; } };

async function make(folder, choice, log) {
  const s = await story(folder), old = saved(folder), known = await (await call('/profiles')).json();
  const data = { who: {}, clips: {} };
  const voices = {};
  let made = 0, problem = '', size = 0;
  for (const p of s.people) { data.who[p.id] = String(choice?.[p.id] || ''); if (data.who[p.id]) voices[p.id] = await profile(data.who[p.id], s.lang, known); }
  for (const [i, l] of s.lines.entries()) {
    const k = l.by + '|' + l.say;
    if (!voices[l.by] || data.clips[k]) continue;
    // keep voices already made with the same choice
    if (old.who?.[l.by] === data.who[l.by] && old.clips?.[k]) data.clips[k] = old.clips[k];
    else {
      log(`Voicebox: line ${i + 1} of ${s.lines.length}...`);
      try { data.clips[k] = await speak(voices[l.by], l.say, s.lang); made++; } catch (e) { problem = e.message; break; }
    }
    if ((size += data.clips[k].length) > 80e6) { delete data.clips[k]; problem = 'The story is too long for one voice file.'; break; }
  }
  if (!Object.keys(data.clips).length) throw new Error(problem || 'No voice was chosen.');
  return {
    files: [{ path: 'index.html', content: fs.readFileSync(path.join(__dirname, 'anime.html'), 'utf8') }, { path: 'voices.js', content: `addVoices(${JSON.stringify(data)});\n` }, ...extras(folder).filter(f => f.path !== 'voices.js')],
    message: `${made} new voice lines made, ${Object.keys(data.clips).length} ready.${problem ? ' Stopped: ' + problem + ' Press Make voices again to continue.' : ' Press Play.'}`
  };
}
module.exports = { list, make };
