// PC troubleshooter. Checks are read-only. Fixes are a short fixed list, and each one needs your approval first.
const { execFile, spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { shell, dialog } = require('electron');

// Fixed PowerShell script. The app name is never put into this text; it is only used to filter results in JavaScript.
const SCRIPT = `
$out = [ordered]@{}
$out.disk = @(Get-PSDrive -PSProvider FileSystem | ForEach-Object { [pscustomobject]@{ name=$_.Name; freeGB=[math]::Round($_.Free/1GB,1) } })
$out.errors = @(Get-WinEvent -FilterHashtable @{LogName='Application'; Level=1,2; StartTime=(Get-Date).AddDays(-7)} -MaxEvents 200 -ErrorAction SilentlyContinue | ForEach-Object { [pscustomobject]@{ time=$_.TimeCreated.ToString('s'); source=[string]$_.ProviderName; message=([string]$_.Message -replace '\\s+',' ') } })
$out.installed = @(Get-ItemProperty 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName } | ForEach-Object { [pscustomobject]@{ name=$_.DisplayName; version=$_.DisplayVersion } })
$out.startup = @(Get-CimInstance Win32_StartupCommand -ErrorAction SilentlyContinue | ForEach-Object { [pscustomobject]@{ name=$_.Name; command=$_.Command } })
$out.lastUpdate = [string](Get-HotFix -ErrorAction SilentlyContinue | Sort-Object InstalledOn -Descending | Select-Object -First 1).InstalledOn
$out | ConvertTo-Json -Depth 4 -Compress
`;

function run(script, env = {}) {
  return new Promise((resolve, reject) => execFile('powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
    { windowsHide: true, timeout: 120000, maxBuffer: 20 * 1024 * 1024, env: { ...process.env, ...env } },
    (err, stdout, stderr) => err ? reject(new Error(String(stderr || err.message).slice(0, 300))) : resolve(stdout)));
}
const arr = x => Array.isArray(x) ? x : (x ? [x] : []);
const cut = (s, n) => String(s || '').slice(0, n);

// Turns the raw Windows data into plain-language lines. Pure function, so it can be tested without Windows.
function summarize(data, appName) {
  const low = appName.toLowerCase();
  const errs = arr(data.errors).filter(e => (e.source || '').toLowerCase().includes(low) || (e.message || '').toLowerCase().includes(low));
  const apps = arr(data.installed).filter(a => (a.name || '').toLowerCase().includes(low));
  const low_disk = arr(data.disk).filter(d => d.freeGB < 5);
  const lines = ['App: ' + appName];
  lines.push(apps.length ? 'Installed: ' + apps.slice(0, 3).map(a => a.name + ' ' + (a.version || '')).join(', ')
    : 'Installed: not in the Windows list. It may be a portable app or a Microsoft Store app.');
  lines.push(errs.length
    ? 'Errors in the last 7 days: ' + errs.length + '. Latest (' + cut(errs[0].time, 19) + '): ' + cut(errs[0].source, 60) + ' - ' + cut(errs[0].message, 200)
    : 'Errors in the last 7 days: none found for this app.');
  lines.push(low_disk.length ? 'Low disk space: ' + low_disk.map(d => d.name + ': ' + d.freeGB + ' GB free').join(', ') + '. Free some space, then try again.'
    : 'Disk space: OK (5 GB or more free on each drive).');
  lines.push('Startup programs: ' + arr(data.startup).length + '. Too many can slow the PC down.');
  lines.push('Last Windows update: ' + (cut(data.lastUpdate, 30) || 'unknown') + '.');
  lines.push('Next: if errors show up, try Restart app first, then Windows Update. Ask me if you want the error explained.');
  return lines.join('\n');
}

async function check(appName) {
  const name = String(appName || '').trim().slice(0, 80);
  if (!name) return 'Type the name of the app first, for example Chrome.';
  if (process.platform !== 'win32') return 'This check works only on Windows.';
  try { return summarize(JSON.parse(await run(SCRIPT)), name); }
  catch (e) { return 'Could not read Windows information: ' + e.message; }
}

const SAFE_NAME = /^[A-Za-z0-9 _.\-]{1,60}$/;
// "chrome.exe", "Chrome.EXE" and "chrome" all mean the chrome process
const restartName = name => String(name || '').trim().replace(/\.exe$/i, '');
// never close Windows itself, the shell, or Code Helper
const PROTECTED = new Set(['explorer', 'csrss', 'winlogon', 'lsass', 'svchost', 'services', 'smss', 'wininit', 'dwm', 'registry', 'system', 'idle', 'code helper', 'codehelper', 'electron']);
const FIXES = {
  'open-update': { label: 'Open Windows Update', needsApproval: false, run: async () => { await shell.openExternal('ms-settings:windowsupdate'); return 'Windows Update is open.'; } },
  'open-events': { label: 'Open Event Viewer (to read errors yourself)', needsApproval: false, run: async () => { spawn('eventvwr.msc', { detached: true, stdio: 'ignore', shell: true }).unref(); return 'Event Viewer is open.'; } },
  'disk-cleanup': { label: 'Open Disk Cleanup', needsApproval: true, run: async () => { spawn('cleanmgr.exe', { detached: true, stdio: 'ignore' }).unref(); return 'Disk Cleanup is open. Choose what to delete there.'; } },
  'clear-temp': { label: 'Clear old Temp files (only items older than 7 days)', needsApproval: true, run: async () => {
      const dir = os.tmpdir();
      if (!dir || path.parse(dir).root === dir || path.resolve(dir) === path.resolve(os.homedir())) return 'Temp folder looks wrong, so nothing was deleted.';
      const cutoff = Date.now() - 7 * 24 * 3600 * 1000;
      let gone = 0, kept = 0, recent = 0;
      for (const n of fs.readdirSync(dir)) {
        const full = path.join(dir, n);
        try {
          const st = fs.lstatSync(full);
          if (st.isSymbolicLink()) { kept++; continue; }
          if (st.mtimeMs > cutoff) { recent++; continue; }
          fs.rmSync(full, { recursive: true, force: false }); gone++;
        } catch { kept++; }
      }
      return 'Removed ' + gone + ' old items from Temp. Kept ' + recent + ' recent items and ' + kept + ' that are still in use.'; } },
  'restart-app': { label: 'Close an app now (open it again yourself)', needsApproval: true, needsArg: true, run: async (name) => {
      const app = restartName(name);
      if (!SAFE_NAME.test(app)) return 'Type the app process name, for example chrome or chrome.exe. Nothing was closed.';
      const self = path.basename(process.execPath).replace(/\.exe$/i, '').toLowerCase();
      if (PROTECTED.has(app.toLowerCase()) || app.toLowerCase() === self)
        return 'Refusing to close ' + app + ': it is part of Windows or Code Helper itself. Nothing was closed.';
      const out = await run(`$p = Get-Process -Name $env:CH_APP -ErrorAction SilentlyContinue; if (-not $p) { 'NOTRUNNING'; exit }; $p | Stop-Process -Force -ErrorAction SilentlyContinue; for ($i = 0; $i -lt 25; $i++) { if (-not (Get-Process -Name $env:CH_APP -ErrorAction SilentlyContinue)) { 'STOPPED'; exit }; Start-Sleep -Milliseconds 200 }; 'STILL'`, { CH_APP: app });
      if (out.includes('NOTRUNNING')) return app + ' was not running, so nothing was closed.';
      if (out.includes('STOPPED')) return 'Closed ' + app + '. Open it again yourself.';
      return 'Could not close ' + app + '; it is still running. It may need administrator rights, or close it yourself.'; } },
};

function list() { return Object.entries(FIXES).map(([id, f]) => ({ id, label: f.label, needsApproval: f.needsApproval, needsArg: !!f.needsArg })); }

async function fix(action, arg, parent) {
  const f = FIXES[action];
  if (!f) return 'Unknown fix. Nothing was changed.';
  if (process.platform !== 'win32') return 'Fixes work only on Windows.';
  if (f.needsApproval) {
    const r = await dialog.showMessageBox(parent, { type: 'warning', buttons: ['Cancel', 'Run fix'], defaultId: 0, cancelId: 0,
      message: 'Run this fix?', detail: f.label + '\n\nYou approve this one time only.' });
    if (r.response !== 1) return 'Cancelled. Nothing was changed.';
  }
  try { return await f.run(arg); } catch (e) { return 'The fix did not work: ' + cut(e.message, 200); }
}

module.exports = { check, fix, list, summarize, restartName };
