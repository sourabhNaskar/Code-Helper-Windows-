// Finds the eyes and mouth on painted characters, so the player can blink and talk.
const fs = require('fs'), path = require('path');
const PROMPT = 'This is an anime character picture. Reply with ONE JSON object only: {"left":{"x":0,"y":0,"w":0},"right":{"x":0,"y":0,"w":0},"mouth":{"x":0,"y":0,"w":0}}. "left" is the eye on the left side of the picture, "right" the other eye. x and y are the centre, w the width, all as fractions of the picture from 0 to 1.';

// accept only a believable face
function clean(face) {
  const out = {};
  for (const part of ['left', 'right', 'mouth']) {
    const p = face?.[part];
    if (!p) return null;
    let { x, y, w } = { x: Number(p.x), y: Number(p.y), w: Number(p.w) };
    if (x > 1 || y > 1 || w > 1) { x /= 1000; y /= 1000; w /= 1000; } // some AIs count to 1000
    if (!(x > .03 && x < .97 && y > .03 && y < .97)) return null;
    out[part] = { x: +x.toFixed(4), y: +y.toFixed(4), w: +Math.min(.16, Math.max(.025, w || .06)).toFixed(4) };
  }
  const { left, right, mouth } = out;
  return left.x < right.x && Math.abs(left.y - right.y) < .15 && mouth.y > Math.max(left.y, right.y) ? out : null;
}
const parse = text => { try { const t = String(text); return clean(JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1))); } catch { return null; } };

const data = (folder, file, start) => { try { const t = fs.readFileSync(path.join(folder, file), 'utf8'); return t.startsWith(start) ? JSON.parse(t.slice(start.length, t.lastIndexOf(');'))) : {}; } catch { return {}; } };
const saved = folder => data(folder, 'faces.js', 'addFaces(');
// painted characters in the folder
function characters(folder) {
  const art = {};
  for (const f of fs.readdirSync(folder).filter(f => /^art\d+\.js$/.test(f))) Object.assign(art, data(folder, f, 'addArt('));
  return Object.entries(art).filter(([id, v]) => /^c_[a-z0-9]+$/.test(id) && /^data:image\/(png|jpeg);base64,/.test(v)).map(([id, image]) => ({ id, name: id.slice(2), image }));
}
const file = faces => ({ path: 'faces.js', content: `addFaces(${JSON.stringify(faces)});\n` });

// see(prompt, image) -> text from an AI that can look at pictures
async function find(list, see, log) {
  const found = {};
  for (const c of list) {
    log(`Looking for the face of ${c.name}...`);
    const face = parse(await see(PROMPT, c.image));
    if (face) found[c.id] = face; else log(`Face of ${c.name} not found. Use Fix face.`);
  }
  return found;
}
module.exports = { PROMPT, clean, parse, saved, characters, file, find };
