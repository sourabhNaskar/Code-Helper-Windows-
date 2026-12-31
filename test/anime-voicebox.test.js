const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const anime = require('../anime');
const voicebox = require('../voicebox');
const news = require('../news');
const securitySkills = require('../security-skills');
const cyber = require('../cybersecurity-tools');

test('anime sample is only ready when the player files exist, missing ones are recreated', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anime-test-'));
  try {
    fs.writeFileSync(path.join(dir, 'SKILL.md'), anime.RULES);
    const repair = anime.files(dir);
    assert.notEqual(repair.ready, true);
    assert.deepEqual(repair.files.map(f => f.path).sort(), ['faces.js', 'index.html', 'story.js', 'voices.js']);
    for (const f of repair.files) fs.writeFileSync(path.join(dir, f.path), f.content);
    assert.deepEqual(anime.files(dir), { ready: true });
    // a part listed in story.js but missing on disk is reported, not "ready"
    fs.writeFileSync(path.join(dir, 'story.js'), "window.STORY = { title:'x', parts:['part2.js'], cast:{}, scenes:[] };\n");
    assert.match(anime.files(dir).message, /missing part2\.js/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  assert.match(anime.RULES, /addPart\(/); // rules match the director format
});

test('voicebox clip key truncates at 600 letters like the player lookup', () => {
  const long = 'x'.repeat(700);
  assert.equal(voicebox.clipKey('mina', long), 'mina|' + 'x'.repeat(600));
  assert.equal(voicebox.clipKey('', 'hi'), '|hi');
  const player = fs.readFileSync(path.join(__dirname, '..', 'anime.html'), 'utf8');
  assert.match(player, /slice\(0, 600\)/);
});

test('voicebox status parsing never crashes on empty or malformed streams', () => {
  assert.equal(voicebox.parseStatus(''), null);
  assert.equal(voicebox.parseStatus('data: not json\ndata: [DONE]\n'), null);
  assert.deepEqual(voicebox.parseStatus('data: {"status":"running"}\r\ndata: {"status":"completed"}\n'), { status: 'completed' });
  assert.deepEqual(voicebox.parseStatus('data: {"status":"completed"}\ndata: garbage\n'), { status: 'completed' });
});

test('news cleanChats guards malformed entries', () => {
  assert.deepEqual(news.cleanChats('nope'), []);
  assert.deepEqual(news.cleanChats([null, 42, { msgs: 'x' }]).map(c => c.msgs), [[]]);
  const [chat] = news.cleanChats([{ title: 5, msgs: [null, { role: 'user', content: 'hi' }, { content: 3 }] }]);
  assert.equal(chat.title, 'Chat');
  assert.deepEqual(chat.msgs, [{ role: 'user', content: 'hi' }]);
});

test('security skills match vulnerability and vulnerabilities', () => {
  assert.ok(securitySkills.pick('Explain this vulnerability in my code').length > 0);
  assert.ok(securitySkills.pick('List the vulnerabilities you found').length > 0);
});

test('SQLmap is flagged manual-only and installed is a real boolean', () => {
  const sqlmap = cyber.list().find(t => t.id === 'sqlmap');
  assert.equal(sqlmap.manualOnly, true);
  assert.equal(sqlmap.installer, 'manual');
  assert.equal(typeof sqlmap.installed, 'boolean');
  assert.equal(cyber.isInstalled('definitely-not-a-real-tool-xyz.exe', { PATH: os.tmpdir() }), false);
  assert.equal(cyber.isInstalled(path.basename(process.execPath), { PATH: path.dirname(process.execPath) }), true);
});
