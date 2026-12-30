const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const skills = require('../security-skills');

test('catalogue contains 79 unique skills in 23 categories', () => {
  const list = skills.list();
  assert.equal(list.length, 79);
  assert.equal(new Set(list.map(s => s.name)).size, 79);
  assert.equal(new Set(list.map(s => s.category)).size, 23);
});

test('all 79 skill documents exist and contain readable Markdown', () => {
  for (const skill of skills.list()) {
    const result = skills.get(skill.name);
    assert.equal(result.name, skill.name);
    assert.ok(result.content.length > 40, skill.name + ' is empty or truncated');
    assert.match(result.content, /^(---|\s*#)/);
  }
});

test('ordinary prompts do not select security skills', () => {
  assert.deepEqual(skills.pick('Please help me write a birthday card.'), []);
});

test('security prompts select a bounded set of defensive references', () => {
  const selected = skills.pick('Please perform a security audit of my API.');
  assert.ok(selected.length > 0);
  assert.ok(selected.length <= 4);
  const enabledNames = new Set(skills.list().filter(s => s.enabled).map(s => s.name));
  assert.ok(selected.every(s => enabledNames.has(s.name)));
  const prompt = skills.prompt(selected);
  assert.match(prompt, /written permission/);
  assert.match(prompt, /Do not provide credential theft/);
  assert.match(prompt, /Never execute tools or commands without the app approval flow/);
});

test('unknown skill names are rejected', () => {
  assert.match(skills.get('not-a-real-skill').error, /Unknown skill/);
});

test('renderer has a searchable catalogue and one-time permission is implemented', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  const preload = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');
  assert.match(html, /id="securitySk"/);
  assert.match(html, /id="securityFind"/);
  assert.match(html, /api\.getSecuritySkills\(\)/);
  assert.match(html, /api\.getSecuritySkill\(s\.name\)/);
  assert.match(main, /buttons: \['Continue without these skills', 'Allow once'\]/);
  assert.match(main, /if \(permission\.response !== 1\)/);
  assert.match(preload, /getSecuritySkills/);
  assert.match(preload, /getSecuritySkill/);
});

test('saved API keys are not returned by the renderer key-list IPC', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  const keyHandler = main.split('\n').find(line => line.includes("ipcMain.handle('getKeys'"));
  assert.ok(keyHandler, 'getKeys IPC handler must exist');
  assert.match(keyHandler, /saved: !!s\.keys\[id\]/);
  assert.doesNotMatch(keyHandler, /dec\(|decryptString|keys:/);
});
