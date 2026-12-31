// The anime team: Writer -> Director -> Screenwriter (different AIs), then the Painter (Cloudflare).
// The AIs send only data. The app checks it and writes the files itself.
const fs = require('fs'), path = require('path');
const { extras } = require('./anime'), Faces = require('./faces');
const MAX_PAINT = 14, PAINT_MODEL = '@cf/black-forest-labs/flux-1-schnell';

const WRITER = 'You are the Writer of an original anime. Write a short story outline with a hook, a problem, a turning point and an ending. 2 to 4 original characters with a clear look and personality. Never use characters or names from existing anime, films or games. No blood or gore. Maximum 250 words.';
const DIRECTOR = 'You are the Director. Turn the outline into 6 to 8 shots. For each shot say: place, time of day, who is seen (maximum 3), camera (wide or close), camera movement, effect, and what each person does. Vary the shots: open wide, use close-ups for feelings, build to one strong moment. Maximum 300 words.';
const SCREEN = `You are the Screenwriter. Turn the outline and shot plan into data. Reply with ONE JSON object only, no other text:
{"title":"...","cast":{"mina":{"name":"Mina","look":"16 year old girl, long violet hair, blue eyes, red school jacket","style":"long","hair":"#3b2a6b","clothes":"#d9486e","voice":"female","pitch":1.3}},
"scenes":[{"place":"old school rooftop at sunset, orange sky, city far below","bg":"sunset","camera":"wide","move":"zoomin","effect":"leaves","who":["mina"],"lines":[{"by":"mina","say":"...","mood":"happy","act":"jump"},{"say":"narrator line"}]}]}
Allowed: style long|short|spiky|bun; voice female|male; bg day|sunset|night|room|school|rain; camera wide|close; move zoomin|zoomout|panleft|panright; effect none|rain|leaves|sparks|flash|speed|shake|dust; mood happy|sad|angry|surprised; act none|jump|shake|step|lean.
"look" and "place" are in English and describe a picture. Lines are under 120 letters. 6 to 8 scenes, 2 to 4 lines each.`;

const LISTS = { style: ['long', 'short', 'spiky', 'bun'], voice: ['female', 'male'], bg: ['day', 'sunset', 'night', 'room', 'school', 'rain'], camera: ['wide', 'close'], move: ['zoomin', 'zoomout', 'panleft', 'panright'], effect: ['none', 'rain', 'leaves', 'sparks', 'flash', 'speed', 'shake', 'dust'], mood: ['happy', 'sad', 'angry', 'surprised'], act: ['none', 'jump', 'shake', 'step', 'lean'] };
const one = (list, v) => LISTS[list].includes(v) ? v : LISTS[list][0];
const words = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const colour = (v, d) => /^#[0-9a-f]{6}$/i.test(v) ? v : d;
const key = v => String(v).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20);

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
// accept only the fields the player knows; returns null if unusable (never throws,
// so malformed AI JSON just makes the caller ask once more)
function clean(text, oldCast = {}) {
  try {
    const raw = String(text ?? '');
    const data = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
    if (!isObj(data)) return null;
    if (data.cast !== undefined && !isObj(data.cast)) return null;
    if (!Array.isArray(data.scenes)) return null;
    const old = isObj(oldCast) ? oldCast : {};
    const cast = Object.assign(Object.create(null), old);
    for (const [k, p] of Object.entries(data.cast || {}).slice(0, 6)) {
      if (!isObj(p)) return null;
      const id = key(k);
      if (!id || ['proto', 'constructor', 'prototype'].includes(id) || old[id]) continue;
      cast[id] = { name: words(p.name, 30) || id, look: words(p.look, 200), style: one('style', p.style), hair: colour(p.hair, '#33284f'), clothes: colour(p.clothes, '#4a6fd8'), voice: one('voice', p.voice), pitch: Math.min(2, Math.max(.5, Number(p.pitch) || (p.voice === 'male' ? .85 : 1.25))) };
    }
    const scenes = [];
    for (const s of data.scenes.slice(0, 12)) {
      if (!isObj(s) || !Array.isArray(s.lines)) return null;
      if (s.who !== undefined && !Array.isArray(s.who)) return null;
      const lines = [];
      for (const l of s.lines.slice(0, 6)) {
        if (!isObj(l)) return null;
        const say = words(l.say, 160);
        if (say) lines.push({ by: cast[key(l.by || '')] ? key(l.by) : undefined, say, mood: l.mood && one('mood', l.mood), act: one('act', l.act) });
      }
      if (lines.length) scenes.push({
        place: words(s.place, 200), bg: one('bg', s.bg), camera: one('camera', s.camera), move: one('move', s.move), effect: one('effect', s.effect),
        who: [...new Set((s.who || []).map(key))].filter(k => cast[k]).slice(0, 3),
        lines
      });
    }
    return scenes.length && Object.keys(cast).length ? { title: words(data.title, 80) || 'My anime', cast: { ...cast }, scenes } : null;
  } catch { return null; }
}

// Cloudflare's free image model; key is saved as AccountID:Token
async function paint(cloudflareKey, prompt) {
  const [account, token] = String(cloudflareKey).split(':').map(x => x.trim());
  if (!/^[a-f0-9]{32}$/i.test(account) || !token) throw new Error('Cloudflare key must be AccountID:APIToken');
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${PAINT_MODEL}`, {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: prompt.slice(0, 1500), steps: 4 }), signal: AbortSignal.timeout(90000)
  });
  const j = await r.json().catch(() => ({}));
  const image = j.result?.image;
  if (!r.ok || !/^[A-Za-z0-9+/=]{100,}$/.test(image || '')) throw Object.assign(new Error(j.errors?.[0]?.message || 'Cloudflare answered ' + r.status), { status: r.status });
  return `data:image/${image.startsWith('iVBOR') ? 'png' : 'jpeg'};base64,${image}`;
}

const readData = (file, start) => { try { const t = fs.readFileSync(file, 'utf8'); return t.startsWith(start) ? JSON.parse(t.slice(start.length, t.lastIndexOf(start === 'window.STORY = ' ? ';' : ');'))) : null; } catch { return null; } };
// a part file may use either shape: addPart({cast, scenes}) or addScenes([...])
function readPart(folder, name) {
  if (!/^part\d+\.js$/.test(name)) return null;
  const part = readData(path.join(folder, name), 'addPart(');
  if (part !== null) return isObj(part) && (part.cast === undefined || isObj(part.cast)) && Array.isArray(part.scenes) ? { cast: part.cast || {}, scenes: part.scenes } : null;
  const scenes = readData(path.join(folder, name), 'addScenes(');
  return Array.isArray(scenes) ? { cast: {}, scenes } : null;
}
const validScenes = scenes => Array.isArray(scenes) && scenes.every(s => isObj(s) && Array.isArray(s.lines) && s.lines.every(l => isObj(l) && typeof l.say === 'string'));
// what is already in the folder, for "add the next part"
function existing(folder) {
  const story = readData(path.join(folder, 'story.js'), 'window.STORY = ');
  if (!isObj(story)) return null;
  if (story.parts !== undefined && !Array.isArray(story.parts)) return null;
  if (story.cast !== undefined && !isObj(story.cast)) return null;
  if (story.scenes !== undefined && !validScenes(story.scenes)) return null;
  story.parts = (story.parts || []).filter(p => typeof p === 'string' && /^part\d+\.js$/.test(p));
  story.cast = story.cast || {};
  story.scenes = story.scenes || [];
  const parts = story.parts.map(p => readPart(folder, p)).filter(p => p && validScenes(p.scenes));
  // never reuse a part number, even if a part/art file was dropped from the lists
  let highest = 1;
  const seen = [...story.parts, ...(Array.isArray(story.art) ? story.art : [])];
  try { seen.push(...fs.readdirSync(folder)); } catch {}
  for (const name of seen) { const m = /^(?:part|art)(\d+)\.js$/.exec(String(name)); if (m) highest = Math.max(highest, +m[1]); }
  return { story, cast: Object.assign({}, story.cast, ...parts.map(p => p.cast)), last: parts.at(-1)?.scenes || story.scenes, nextPart: highest + 1 };
}

// ask(role, system, content) -> text; returns the files to write
async function make({ folder, idea, style, lang, next, ask, painter, see, log }) {
  const old = next ? existing(folder) : null;
  if (next && !old) throw new Error('There is no story to continue here. Untick "next part" first.');
  const before = old ? `This is the NEXT PART of "${old.story.title}". Keep the same characters: ${Object.entries(old.cast).filter(([, p]) => isObj(p)).map(([k, p]) => `${k} (${p.name || k}, ${p.look || ''})`).join('; ')}. It ended with: ${old.last.at(-1)?.lines.map(l => l.say).join(' ')}\n` : '';
  const language = { 'en-IN': 'simple English', 'hi-IN': 'Hindi', 'bn-IN': 'Bengali' }[lang] || 'simple English';
  const outline = await ask('Writer', WRITER, `${before}Idea: ${idea}`);
  const shots = await ask('Director', DIRECTOR, `${before}Outline:\n${outline || idea}`);
  const brief = `${before}Idea: ${idea}\nSpoken lines and title in ${language}.\n\nOutline:\n${outline}\n\nShot plan:\n${shots}`;
  let story = clean(await ask('Screenwriter', SCREEN, brief), old?.cast);
  if (!story) { log('The script was not readable, asking once more...'); story = clean(await ask('Screenwriter', SCREEN, brief + '\n\nReply with valid JSON only.'), old?.cast); }
  if (!story) throw new Error('The AIs did not send a usable script. Try again.');

  const n = old ? old.nextPart : 1;
  const art = {};
  let note = '';
  if (style !== 'drawn') {
    const look = 'high quality Japanese anime film style, cel shading, clean line art, cinematic lighting';
    const jobs = [];
    // characters first: the same picture is used in every scene and later part
    for (const k of new Set(story.scenes.flatMap(s => s.who))) if (!old?.cast[k]) jobs.push({ id: 'c_' + k, prompt: `${look}. One original character, ${story.cast[k].look}. Waist up, front view, facing the viewer, whole head inside the picture. Plain solid bright green background, nothing else, no text.` });
    story.scenes.forEach((s, i) => { s.img = `bg${n}_${i}`; jobs.push({ id: s.img, prompt: `${look}, detailed painted background scenery: ${s.place || s.bg}. No people, no text.` }); });
    if (jobs.length > MAX_PAINT) note += `Painted the first ${MAX_PAINT} pictures only. `;
    for (const [i, job] of jobs.slice(0, MAX_PAINT).entries()) {
      log(`Painter: picture ${i + 1} of ${Math.min(jobs.length, MAX_PAINT)}...`);
      try { art[job.id] = await painter(job.prompt); }
      catch (e) {
        log('Painter failed: ' + e.message);
        if (!Object.keys(art).length || [401, 403, 429].includes(e.status)) { note += 'Painting stopped: ' + e.message + '. Missing pictures are shown drawn. '; break; }
      }
    }
  }
  const files = [{ path: 'index.html', content: fs.readFileSync(path.join(__dirname, 'anime.html'), 'utf8') }];
  const people = Object.keys(art).filter(id => id.startsWith('c_')).map(id => ({ id, name: story.cast[id.slice(2)].name, image: art[id] }));
  const faces = people.length && see ? await Faces.find(people, see, log) : {};
  const missing = extras(folder);
  if (Object.keys(faces).length) files.push(Faces.file({ ...Faces.saved(folder), ...faces }), ...missing.filter(f => f.path !== 'faces.js'));
  else files.push(...missing);
  if (Object.keys(art).length) files.push({ path: `art${n}.js`, content: `addArt(${JSON.stringify(art)});\n` });
  const arts = Object.keys(art).length ? [`art${n}.js`] : [];
  if (old) {
    const added = Object.fromEntries(Object.entries(story.cast).filter(([k]) => !old.cast[k]));
    files.push({ path: `part${n}.js`, content: `addPart(${JSON.stringify({ cast: added, scenes: story.scenes })});\n` });
    if (!old.story.parts.includes(`part${n}.js`)) old.story.parts.push(`part${n}.js`);
    old.story.art = [...new Set([...(Array.isArray(old.story.art) ? old.story.art : []), ...arts])];
    if (lang) old.story.lang = lang; // voices follow the language chosen for this part
    files.push({ path: 'story.js', content: `window.STORY = ${JSON.stringify(old.story, null, 1)};\n` });
  } else files.push({ path: 'story.js', content: `window.STORY = ${JSON.stringify({ title: story.title, lang, parts: [], art: arts, cast: story.cast, scenes: story.scenes }, null, 1)};\n` });
  return { files, note, message: `${old ? 'Part ' + n + ' of ' : ''}"${old ? old.story.title : story.title}" is ready: ${story.scenes.length} scenes, ${Object.keys(art).length} painted pictures.` };
}
module.exports = { make, clean, paint, existing, MAX_PAINT };
