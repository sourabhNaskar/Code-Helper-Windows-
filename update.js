// One-press update from the official GitHub copy of this app. Nothing is installed without your OK.
const { app, dialog } = require('electron');
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const { spawnSync } = require('child_process');
const REPO = 'sourabhNaskar/Code-Helper-Windows-';
// .md files (README etc.) DO update now. Skipped: dotfiles, downloaded/generated
// folders and zips, which are not part of the app source.
const SKIP = /(^|\/)\.|^(node_modules|app_backup|update_staging|platform-tools|_build_|dist)(\/|$)|\.zip$/i;
const here = f => path.join(__dirname, f);
// Flags, staging and backups live beside the code in the loose ZIP layout, but in
// userData when packaged (the ASAR folder is read-only; writing there crashes).
const stateDir = () => app.isPackaged ? app.getPath('userData') : __dirname;
const blob = data => crypto.createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex');
const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
const safeRel = rel => typeof rel === 'string' && rel && !path.isAbsolute(rel) && !/[\\:]/.test(rel) &&
  !rel.split('/').some(x => x === '..' || x === '' || x.startsWith('.'));
async function get(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'Code-Helper' }, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error('GitHub answered ' + r.status + '. Try again later.');
  return Buffer.from(await r.arrayBuffer());
}
// syntax-check a staged file before it is allowed near the real app
function checkStaged(rel, file, data) {
  const text = data.toString('utf8');
  if (rel.endsWith('.json')) { JSON.parse(text); return; }
  if (rel.endsWith('.js')) { new vm.Script('(function(){' + text + '\n})', { filename: rel }); return; }
  if (rel.endsWith('.mjs')) {
    // vm.Script cannot parse modules; ask Node (Electron as Node) to check the staged copy
    const r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
    if (r.status !== 0) throw new Error('Syntax error in ' + rel + ': ' + String(r.stderr || '').slice(0, 300));
    return;
  }
  if (/\.html?$/i.test(rel)) {
    for (const m of text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      if (/\bsrc\s*=/.test(m[1]) || /type\s*=\s*["'](?!text\/javascript|module)/.test(m[1])) continue;
      if (/type\s*=\s*["']module/.test(m[1])) {
        const tmp = file + '.inline.mjs';
        fs.writeFileSync(tmp, m[2]);
        try {
          const r = spawnSync(process.execPath, ['--check', tmp], { encoding: 'utf8', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
          if (r.status !== 0) throw new Error('Syntax error in a script in ' + rel);
        } finally { fs.rmSync(tmp, { force: true }); }
      } else new vm.Script(m[2], { filename: rel });
    }
  }
}
// full backup: every touched file (nested included), remembering which ones
// did not exist before, so rollback can also remove files the update added
function makeBackup(bak, relPaths) {
  fs.rmSync(bak, { recursive: true, force: true });
  fs.mkdirSync(path.join(bak, 'files'), { recursive: true });
  const manifest = relPaths.map(rel => {
    const existed = fs.existsSync(here(rel));
    if (existed) {
      const dest = path.join(bak, 'files', rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(here(rel), dest);
    }
    return { path: rel, existed };
  });
  fs.writeFileSync(path.join(bak, 'manifest.json'), JSON.stringify(manifest));
  return manifest;
}
function restoreBackup(bak) {
  const manifest = JSON.parse(fs.readFileSync(path.join(bak, 'manifest.json'), 'utf8'));
  for (const entry of manifest) {
    if (!entry || !safeRel(entry.path)) continue;
    const target = here(entry.path);
    if (entry.existed) {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(path.join(bak, 'files', entry.path), target);
    } else fs.rmSync(target, { force: true });
  }
}
const stateFile = () => path.join(stateDir(), 'update-state.json');
function readState() { try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')); } catch { return {}; } }
function writeState(s) {
  try { fs.mkdirSync(stateDir(), { recursive: true }); fs.writeFileSync(stateFile(), JSON.stringify(s)); } catch {}
}

module.exports = async function update(busy) {
  const staging = path.join(stateDir(), 'update_staging');
  try {
    if (busy()) return 'A chat, command or build is still working. Update after it finishes.';
    const api = `https://api.github.com/repos/${REPO}`;
    const sha = JSON.parse(await get(api + '/commits/main')).sha;
    if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error('Unexpected answer from GitHub.');
    const raw = f => get(`https://raw.githubusercontent.com/${REPO}/${sha}/${f.split('/').map(encodeURIComponent).join('/')}`);
    const now = JSON.parse(fs.readFileSync(here('package.json'), 'utf8')).version;
    const next = JSON.parse(await raw('package.json')).version;
    if (newer(now, next)) return `You already have the latest version (${now}).`;
    const tree = JSON.parse(await get(`${api}/git/trees/${sha}?recursive=1`));
    if (tree.truncated) throw new Error('The file list is too long.');
    const remote = tree.tree.filter(f => f.type === 'blob' && !SKIP.test(f.path) && safeRel(f.path));
    const remotePaths = new Set(remote.map(f => f.path));
    const changed = remote.filter(f => !fs.existsSync(here(f.path)) || blob(fs.readFileSync(here(f.path))) !== f.sha);
    // files the new copy deleted: only ones a previous update put here (from its
    // manifest), so the user's own files in the folder are never deleted
    const state = readState();
    const deleted = (Array.isArray(state.files) ? state.files : [])
      .filter(rel => safeRel(rel) && !remotePaths.has(rel) && fs.existsSync(here(rel)));
    const sameVersion = !newer(next, now);
    if (!changed.length && !deleted.length) {
      writeState({ sha, version: now, files: [...remotePaths] });
      return `You already have the latest version (${now}).`;
    }
    // Same version but a newer/different commit on GitHub also updates (compared
    // by commit SHA and by actual file contents above).
    if (sameVersion && state.sha === sha) return `You already have the latest version (${now}).`;
    if (app.isPackaged) {
      return `Version ${next} is available, but this packaged EXE cannot update itself in place. ` +
        'Download the new Code_Helper_Windows.zip from the GitHub Releases page, extract it, and run START.bat.';
    }
    // download everything into staging first; the real app is untouched until
    // every file is present, hash-checked and syntax-checked
    fs.rmSync(staging, { recursive: true, force: true });
    fs.mkdirSync(staging, { recursive: true });
    const files = [];
    for (const f of changed) {
      const data = await raw(f.path);
      if (blob(data) !== f.sha) throw new Error('A download was damaged: ' + f.path);
      const staged = path.join(staging, f.path);
      fs.mkdirSync(path.dirname(staged), { recursive: true });
      fs.writeFileSync(staged, data);
      checkStaged(f.path, staged, data);
      files.push(f.path);
    }
    const all = [...files, ...deleted.map(rel => rel + ' (deleted)')];
    // the full list, inspectable in a file, not silently cut at 20
    const listFile = path.join(stateDir(), 'update-files.txt');
    try { fs.writeFileSync(listFile, all.join('\n') + '\n'); } catch {}
    const heading = sameVersion
      ? `Update Code Helper ${now} to the newer copy of ${next} on GitHub?`
      : `Update Code Helper ${now} to ${next}?`;
    const r = await dialog.showMessageBox({
      type: 'question', buttons: ['Cancel', 'Update'], defaultId: 0, cancelId: 0,
      message: heading,
      detail: `From github.com/${REPO} (commit ${sha.slice(0, 7)})\n${all.length} changed file(s):\n${all.join('\n')}\n\n` +
        `The full list is also saved in ${listFile}\n\nThe old files are fully backed up (including nested, added and deleted files). The app will restart.`
    });
    if (r.response !== 1) { fs.rmSync(staging, { recursive: true, force: true }); return 'Update cancelled.'; }
    if (busy()) { fs.rmSync(staging, { recursive: true, force: true }); return 'A chat, command or build is still working. Update after it finishes.'; }
    const bak = path.join(stateDir(), 'app_backup');
    makeBackup(bak, [...files, ...deleted]);
    try {
      fs.writeFileSync(path.join(stateDir(), '.updated'), '1');
      for (const rel of files) {
        const target = here(rel);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.copyFileSync(path.join(staging, rel), target);
      }
      for (const rel of deleted) fs.rmSync(here(rel), { force: true });
    } catch (e) {
      // put everything back exactly as it was, then report
      try { restoreBackup(bak); } catch {}
      fs.rmSync(path.join(stateDir(), '.updated'), { force: true });
      throw new Error('Installing failed and the old version was restored: ' + e.message);
    }
    writeState({ sha, version: next, files: [...remotePaths] });
    fs.rmSync(staging, { recursive: true, force: true });
    app.relaunch(); app.exit(0);
  } catch (e) {
    try { fs.rmSync(staging, { recursive: true, force: true }); } catch {}
    return 'Update failed: ' + e.message;
  }
};
