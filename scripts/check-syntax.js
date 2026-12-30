const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const root = path.resolve(__dirname, '..');
const skip = new Set(['node_modules', '.git', 'vendor', 'security-skills']);
const files = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.isFile() && entry.name.endsWith('.js')) files.push(full);
  }
}
walk(root);
let failed = false;
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) {
    failed = true;
    process.stderr.write('\nSYNTAX ERROR: ' + path.relative(root, file) + '\n' + result.stderr);
  }
}
console.log((failed ? 'Syntax validation failed.' : 'Syntax OK for ' + files.length + ' JavaScript files.') );
process.exit(failed ? 1 : 0);
