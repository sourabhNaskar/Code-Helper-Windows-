const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const director = require('../director');

const good = JSON.stringify({
  title: 'Test', cast: { mina: { name: 'Mina', look: 'girl', voice: 'female' } },
  scenes: [{ bg: 'day', who: ['mina'], lines: [{ by: 'mina', say: 'Hello' }] }]
});

test('clean accepts a usable script', () => {
  const out = director.clean(good);
  assert.equal(out.title, 'Test');
  assert.equal(out.scenes[0].lines[0].say, 'Hello');
});

test('clean returns null (never throws) on malformed AI JSON', () => {
  const bad = [
    null, undefined, '', 'no json here', '{broken', '[]', 'null', '42',
    '{"cast":null,"scenes":null}',
    '{"cast":[],"scenes":[]}',
    '{"cast":{"mina":null},"scenes":[{"lines":[{"say":"hi"}]}]}',
    '{"cast":{"mina":{}},"scenes":[null]}',
    '{"cast":{"mina":{}},"scenes":[{"lines":[null]}]}',
    '{"cast":{"mina":{}},"scenes":[{"lines":"hi"}]}',
    '{"cast":{"mina":{}},"scenes":{}}',
    '{"cast":{"mina":{}},"scenes":[{"who":"mina","lines":[{"say":"hi"}]}]}'
  ];
  for (const input of bad) assert.equal(director.clean(input), null, String(input));
  assert.equal(director.clean(good, null).title, 'Test'); // bad oldCast must not throw either
});

function folderWith(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'director-test-'));
  for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), content);
  return dir;
}
const storyJs = extra => 'window.STORY = ' + JSON.stringify({
  title: 'Old', lang: 'en-IN', parts: [], art: [],
  cast: { mina: { name: 'Mina', look: 'girl', voice: 'female' } },
  scenes: [{ bg: 'day', who: ['mina'], lines: [{ by: 'mina', say: 'Start' }] }], ...extra
}) + ';\n';

test('existing reads both addPart and addScenes parts, rejects bad shapes', () => {
  const dir = folderWith({
    'story.js': storyJs({ parts: ['part2.js', 'part3.js', '../secret.js', 'notes.txt'] }),
    'part2.js': 'addScenes([{"bg":"night","who":["mina"],"lines":[{"by":"mina","say":"Two"}]}]);\n',
    'part3.js': 'addPart({"cast":{"raj":{"name":"Raj","voice":"male"}},"scenes":[{"bg":"day","who":["raj"],"lines":[{"by":"raj","say":"Three"}]}]});\n'
  });
  try {
    const old = director.existing(dir);
    assert.equal(old.cast.raj.name, 'Raj');
    assert.equal(old.last[0].lines[0].say, 'Three');
    assert.deepEqual(old.story.parts, ['part2.js', 'part3.js']);
    assert.equal(old.nextPart, 4);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }

  for (const extra of [{ parts: 'part2.js' }, { cast: [] }, { scenes: [null] }, { scenes: [{ lines: [null] }] }]) {
    const bad = folderWith({ 'story.js': storyJs(extra) });
    try { assert.equal(director.existing(bad), null, JSON.stringify(extra)); }
    finally { fs.rmSync(bad, { recursive: true, force: true }); }
  }
});

test('next part updates lang and never reuses a part number', async () => {
  const dir = folderWith({
    'story.js': storyJs({ parts: ['part2.js'] }),
    'part2.js': 'addScenes([{"bg":"night","who":["mina"],"lines":[{"by":"mina","say":"Two"}]}]);\n',
    'part5.js': 'addScenes([]);\n' // orphan on disk: 3, 4 and 5 must not be reused
  });
  try {
    const ask = async role => role === 'Screenwriter' ? good : 'outline';
    const made = await director.make({ folder: dir, idea: 'more', style: 'drawn', lang: 'bn-IN', next: true, ask, log: () => {} });
    const paths = made.files.map(f => f.path);
    assert.ok(paths.includes('part6.js'), paths.join(','));
    const story = JSON.parse(made.files.find(f => f.path === 'story.js').content.replace(/^window\.STORY = /, '').replace(/;\n$/, ''));
    assert.equal(story.lang, 'bn-IN');
    assert.deepEqual(story.parts, ['part2.js', 'part6.js']);
    assert.match(made.message, /Part 6/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
