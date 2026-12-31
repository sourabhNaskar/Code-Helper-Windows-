const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');
const root = path.resolve(__dirname, '..');
const skip = new Set(['node_modules', '.git', 'vendor', 'security-skills', 'app_backup', 'update_staging', 'dist', 'platform-tools']);
const files = [];
const htmlFiles = ['index.html', 'anime.html', 'tabs.html'].map(f => path.join(root, f)).filter(f => fs.existsSync(f));
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.isFile() && (entry.name.endsWith('.js') || entry.name.endsWith('.mjs'))) files.push(full);
  }
}
walk(root);
let failed = false;
const fail = (label, detail) => {
  failed = true;
  process.stderr.write('\nSYNTAX ERROR: ' + label + '\n' + detail);
};
// .js and .mjs files (engine-host.mjs, engine/server.mjs included)
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) fail(path.relative(root, file), result.stderr);
}
// inline <script> blocks in the HTML pages (previously unchecked)
let inline = 0;
for (const file of htmlFiles) {
  const html = fs.readFileSync(file, 'utf8');
  const rel = path.relative(root, file);
  let n = 0;
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = m[1], code = m[2];
    if (/\bsrc\s*=/.test(attrs)) continue; // external file, checked as a .js file
    const type = (attrs.match(/type\s*=\s*["']([^"']+)/i) || [])[1];
    if (type && !/^(text\/javascript|module)$/i.test(type)) continue; // e.g. JSON blocks
    n++; inline++;
    if (type && /^module$/i.test(type)) {
      const tmp = path.join(os.tmpdir(), 'code-helper-inline-' + process.pid + '-' + n + '.mjs');
      fs.writeFileSync(tmp, code);
      try {
        const result = spawnSync(process.execPath, ['--check', tmp], { encoding: 'utf8' });
        if (result.status !== 0) fail(rel + ' inline module script #' + n, result.stderr);
      } finally { fs.rmSync(tmp, { force: true }); }
    } else {
      try { new vm.Script(code, { filename: rel + ' inline script #' + n }); }
      catch (e) { fail(rel + ' inline script #' + n, e.stack || e.message); }
    }
  }
}
console.log(failed
  ? 'Syntax validation failed.'
  : 'Syntax OK for ' + files.length + ' JavaScript files and ' + inline + ' inline scripts in ' + htmlFiles.length + ' HTML files.');
process.exit(failed ? 1 : 0);
