// Anime maker: a ready cartoon player in your folder. The free AI only writes the story.
const fs = require('fs'), path = require('path');

const STORY = `window.STORY = {
  title: 'The Lost File',
  lang: 'en-IN',
  parts: [],
  cast: {
    mina: { name: 'Mina', style: 'long', hair: '#3b2a6b', clothes: '#d9486e', voice: 'female' },
    raj: { name: 'Raj', style: 'spiky', hair: '#2b1b12', clothes: '#2f7d6d', voice: 'male' }
  },
  scenes: [
    { bg: 'school', who: ['mina', 'raj'], lines: [
      { say: 'Monday morning. Something is missing.' },
      { by: 'mina', say: 'Raj, have you seen the blue file?', mood: 'surprised' },
      { by: 'raj', say: 'The blue one? I thought you had it!', mood: 'surprised' } ] },
    { bg: 'room', camera: 'close', who: ['mina', 'raj'], lines: [
      { by: 'mina', say: 'If we lose it, we are in big trouble.', mood: 'sad' },
      { by: 'raj', say: 'Wait. Look under your lunch box.', mood: 'happy' } ] },
    { bg: 'sunset', who: ['mina', 'raj'], lines: [
      { by: 'mina', say: 'You found it! Tea is on me today.', mood: 'happy' } ] }
  ]
};
`;
const RULES = `# Anime story rules

This folder is an anime cartoon. index.html is the finished player: never change it.
Write only the story. New story: replace story.js. Keep the same format as the old story.js.
- bg: day, sunset, night, room, school, rain. camera: close (optional).
- style: long, short, spiky, bun. voice: female or male. pitch: 0.5 to 2 (optional).
- lang: en-IN, hi-IN or bn-IN (the voice must be installed in Windows).
- mood: happy, sad, angry, surprised. A line without "by" is the narrator.
- Up to 4 characters in "who". Short lines, under 120 letters. Characters must be original.
- To make it longer, do not rewrite story.js scenes: add a new file part2.js containing addPart({"cast":{ ...only new characters... },"scenes":[ ...scenes ]}); and put 'part2.js' in the parts list of story.js. Then part3.js and so on, never reusing a part number. (The player also accepts the older addScenes([ ...scenes ]); shape.)
`;

// the player loads these; make the missing ones so it shows no errors
const EMPTY = { 'voices.js': 'addVoices({"who":{},"clips":{}});\n', 'faces.js': 'addFaces({});\n' };
const extras = folder => Object.entries(EMPTY).filter(([f]) => !fs.existsSync(path.join(folder, f))).map(([path, content]) => ({ path, content }));

// returns the files to write, or a message
function files(folder) {
  const read = f => { try { return fs.readFileSync(path.join(folder, f), 'utf8'); } catch { return null; } };
  if (read('SKILL.md')?.startsWith('# Anime story rules')) {
    // only say ready when everything the player loads is really there;
    // recreate the missing standard files, never overwrite what exists
    const missing = [];
    if (!read('index.html')) missing.push({ path: 'index.html', content: fs.readFileSync(path.join(__dirname, 'anime.html'), 'utf8') });
    const story = read('story.js');
    if (!story) missing.push({ path: 'story.js', content: STORY });
    missing.push(...extras(folder));
    const gone = story ? [...new Set([...story.matchAll(/["']((?:part|art)\d+\.js)["']/g)].map(m => m[1]))].filter(f => read(f) === null) : [];
    if (gone.length) return { message: 'This anime is missing ' + gone.join(', ') + ', which story.js still lists. Put the file back, or remove it from the parts/art list in story.js.' };
    return missing.length ? { files: missing, repaired: missing.map(f => f.path) } : { ready: true };
  }
  const taken = ['index.html', 'story.js', 'SKILL.md'].filter(f => read(f) !== null);
  if (taken.length) return { message: 'This folder already has ' + taken.join(', ') + '. Choose an empty folder for the anime.' };
  return { files: [{ path: 'index.html', content: fs.readFileSync(path.join(__dirname, 'anime.html'), 'utf8') }, { path: 'story.js', content: STORY }, ...extras(folder), { path: 'SKILL.md', content: RULES }] };
}
module.exports = { files, extras, RULES, STORY };
