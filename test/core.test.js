const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const core = require('../core');

test('parseReply extracts files, commands and the note', () => {
  const out = core.parseReply([
    'Here you go.',
    '=== FILE: app.js ===',
    'console.log(1);',
    '=== END ===',
    '=== RUN: node app.js ===',
    'Done.'
  ].join('\n'));
  assert.deepEqual(out.files, [{ path: 'app.js', content: 'console.log(1);\n' }]);
  assert.deepEqual(out.cmds, ['node app.js']);
  assert.match(out.note, /Here you go\./);
  assert.match(out.note, /Done\./);
  assert.equal(out.cut, false);
});

test('parseReply unwraps a fenced file body and flags a cut-off reply', () => {
  const fenced = core.parseReply('=== FILE: a.txt ===\n```text\nhello\n```\n=== END ===');
  assert.deepEqual(fenced.files, [{ path: 'a.txt', content: 'hello\n' }]);
  const cut = core.parseReply('=== FILE: a.txt ===\nnever finished');
  assert.equal(cut.files.length, 0);
  assert.equal(cut.cut, true);
});

test('safePath keeps AI paths inside the chosen folder', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'core-test-'));
  try {
    assert.equal(core.safePath(root, 'sub/app.js'), path.join(fs.realpathSync(root), 'sub', 'app.js'));
    for (const bad of ['../outside.js', 'sub/../../outside.js', '.env', 'sub/.env.local', '.git/config', 'C:/Windows/x.js', 'a:b.js'])
      assert.throws(() => core.safePath(root, bad), /Blocked/, bad);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

// isSecretFile is worker B's export (shared secret-file deny-list); guard until it lands
test('isSecretFile flags common secret files, not ordinary code',
  { skip: typeof core.isSecretFile !== 'function' && 'pending worker B: core.isSecretFile not exported yet' }, () => {
    for (const name of ['.env', 'prod.env', 'settings.json', 'keys.json', 'token.txt', '.npmrc', 'auth.json', 'id_rsa', 'cert.pem'])
      assert.equal(core.isSecretFile(name), true, name);
    for (const name of ['index.html', 'main.js', 'README.md', 'package.json'])
      assert.equal(core.isSecretFile(name), false, name);
  });
