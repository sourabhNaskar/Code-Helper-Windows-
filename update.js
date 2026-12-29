// One-press update from the official GitHub copy of this app. Nothing is installed without your OK.
const { app, dialog } = require('electron');
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const REPO = 'sourabhNaskar/Code-Helper-Windows-';
const SKIP = /(^|\/)\.|^(node_modules|app_backup|platform-tools|_build_)|\.md$|\.zip$/i;
const here = f => path.join(__dirname, f);
const blob = data => crypto.createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex');
const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
async function get(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'Code-Helper' }, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error('GitHub answered ' + r.status + '. Try again later.');
  return Buffer.from(await r.arrayBuffer());
}

module.exports = async function update(busy) {
  try {
    if (busy()) return 'A chat is still working. Update after it finishes.';
    const api = `https://api.github.com/repos/${REPO}`;
    const sha = JSON.parse(await get(api + '/commits/main')).sha;
    if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error('Unexpected answer from GitHub.');
    const raw = f => get(`https://raw.githubusercontent.com/${REPO}/${sha}/${f.split('/').map(encodeURIComponent).join('/')}`);
    const now = JSON.parse(fs.readFileSync(here('package.json'), 'utf8')).version;
    const next = JSON.parse(await raw('package.json')).version;
    if (!newer(next, now)) return `You already have the latest version (${now}).`;
    const tree = JSON.parse(await get(`${api}/git/trees/${sha}?recursive=1`));
    if (tree.truncated) throw new Error('The file list is too long.');
    const changed = tree.tree.filter(f => f.type === 'blob' && !SKIP.test(f.path) && !f.path.split('/').includes('..') && !/[\\:]/.test(f.path))
      .filter(f => !fs.existsSync(here(f.path)) || blob(fs.readFileSync(here(f.path))) !== f.sha);
    const files = [];
    for (const f of changed) {
      const data = await raw(f.path);
      if (blob(data) !== f.sha) throw new Error('A download was damaged: ' + f.path);
      if (!f.path.includes('/') && f.path.endsWith('.js')) new vm.Script('(function(){' + data + '\n})', { filename: f.path });
      files.push({ path: f.path, data });
    }
    const r = await dialog.showMessageBox({ type: 'question', buttons: ['Cancel', 'Update'], defaultId: 0, cancelId: 0, message: `Update Code Helper ${now} to ${next}?`, detail: `From github.com/${REPO}\n${files.length} files: ${files.map(f => f.path).slice(0, 20).join(', ')}\n\nThe old files are backed up. The app will restart.` });
    if (r.response !== 1) return 'Update cancelled.';
    if (busy()) return 'A chat is still working. Update after it finishes.';
    fs.rmSync(here('app_backup'), { recursive: true, force: true });
    fs.mkdirSync(here('app_backup'));
    for (const f of files) if (!f.path.includes('/') && fs.existsSync(here(f.path))) fs.copyFileSync(here(f.path), here('app_backup/' + f.path));
    fs.writeFileSync(here('.updated'), '1');
    for (const f of files) { fs.mkdirSync(path.dirname(here(f.path)), { recursive: true }); fs.writeFileSync(here(f.path), f.data); }
    app.relaunch(); app.exit(0);
  } catch (e) { return 'Update failed, nothing may be changed: ' + e.message; }
};
