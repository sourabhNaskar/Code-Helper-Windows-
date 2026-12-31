// "Check my build": runs REA only on program files inside the chosen project folder.
// Nothing outside that folder is read or passed to REA.
const fs = require('fs'), path = require('path');
const { execFile } = require('child_process');
const EXTS = ['.exe', '.dll', '.so', '.bin'];
const MAX_FILES = 20;

function findBuilds(root, depth = 3, out = []) {
  if (depth < 0) return out;
  for (const e of fs.readdirSync(root, { withFileTypes: true })) {
    if (out.length >= MAX_FILES) break;
    if (e.name.startsWith('.') || e.name === 'node_modules') continue;
    const full = path.join(root, e.name);
    if (e.isDirectory()) findBuilds(full, depth - 1, out);
    else if (e.isFile() && EXTS.includes(path.extname(e.name).toLowerCase())) out.push(full);
  }
  return out;
}

// runs the REA program that is on the PC's PATH (rea or rea.exe)
function run(file, cwd) {
  return new Promise((resolve, reject) => {
    execFile('rea', [file], { cwd, timeout: 300000, windowsHide: true }, (err, stdout) => {
      if (err && err.code === 'ENOENT') return reject(new Error('REA is not installed on this PC. Install REA first, then try again.'));
      if (err) return reject(new Error(String(stdout || err.message).slice(0, 300)));
      resolve(stdout);
    });
  });
}

module.exports = { findBuilds, run, EXTS, MAX_FILES };
