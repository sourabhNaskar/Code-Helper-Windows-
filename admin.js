// System admin tools. Self-update is NOT allowed to change this file.
const { ipcMain, dialog } = require('electron');
const fs = require('fs'), os = require('os'), path = require('path'), { exec, execFile } = require('child_process');
const { verdict, CHECKS } = require('./rules');
const b64 = s => Buffer.from(s, 'utf16le').toString('base64');
const PS = ['-NoProfile', '-NonInteractive', '-EncodedCommand'];
const run = (file, args, opt) => new Promise(done => execFile(file, args, { timeout: 180000, windowsHide: true, maxBuffer: 1e6, ...opt },
  (e, out, err) => done({ failed: !!e, out: (out + err).slice(-6000) || (e ? e.message.slice(0, 600) : 'Done.') })));

module.exports = function (M) {
  // fixed read-only checks
  ipcMain.handle('check', (_, id) => CHECKS[id] ? run('powershell.exe', [...PS, b64("$ProgressPreference='SilentlyContinue'; " + CHECKS[id].cmd + ' | Out-String -Width 160')]) : { out: 'Unknown check.' });
  ipcMain.handle('checks', () => Object.entries(CHECKS).map(([id, c]) => ({ id, name: c.name })));

  async function confirm(cmd, admin) {
    const v = verdict(cmd);
    if (v === 'block') return 'Blocked: this command can destroy data or switch off protection.';
    const r = await dialog.showMessageBox({ type: 'warning', buttons: ['Cancel', admin ? 'Run as administrator' : 'Run'], defaultId: 0, cancelId: 0,
      message: 'Chat ' + M.chatNo() + ': ' + (v === 'danger' ? 'DANGER, this command changes or deletes things' : 'run this command?'), detail: cmd + (admin ? '\n\nIt gets FULL control of this PC.' : '') + '\n\nIts output is sent to the AI in Agent mode.\nRun only if you understand it.' });
    return r.response === 1 ? null : 'Cancelled.';
  }
  ipcMain.handle('run', async (_, cmd, from) => {
    if (from !== M.folder()) return { out: 'The folder changed. Ask again.' };
    const no = await confirm(cmd, false); if (no) return { out: no };
    M.running(true);
    return new Promise(done => {
      const child = exec(cmd, { cwd: from || os.homedir(), timeout: 900000, windowsHide: true, maxBuffer: 1e6 },
        (e, out, err) => { M.running(false); done({ failed: !!e, out: (out + err + (e ? '\n' + e.message : '')).slice(-6000) || 'Done.' }); });
      // no keyboard input: a command that asks a question ends instead of waiting
      child.stdin.end();
      // a helper left running in the background (adb does this) must not keep us waiting
      child.on('exit', () => setTimeout(() => { child.stdout.destroy(); child.stderr.destroy(); }, 2000));
    });
  });
  // one command at a time, each with the Windows admin prompt
  ipcMain.handle('runAdmin', async (_, cmd, from) => {
    if (process.platform !== 'win32') return { out: 'Admin commands work only on Windows.' };
    if (from !== M.folder()) return { out: 'The folder changed. Ask again.' };
    const no = await confirm(cmd, true); if (no) return { out: no };
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-')), out = path.join(dir, 'out.txt');
    const q = s => "'" + s.replace(/['\u2018\u2019\u201a\u201b]/g, '$&$&') + "'";
    const inner = `Set-Location -LiteralPath ${q(from || os.homedir())}; $(cmd.exe /d /c ${q(cmd)} 2>&1) | Out-File -Encoding utf8 -FilePath ${q(out)}`;
    const outer = `$p = Start-Process powershell.exe -Verb RunAs -Wait -PassThru -WindowStyle Hidden -ArgumentList '-NoProfile','-EncodedCommand','${b64(inner)}'; exit $p.ExitCode`;
    M.running(true);
    const r = await run('powershell.exe', [...PS, b64(outer)], { timeout: 600000 });
    M.running(false);
    let text = '';
    try { text = fs.readFileSync(out, 'utf8').slice(-6000); } catch {}
    fs.rmSync(dir, { recursive: true, force: true });
    return { failed: r.failed, out: text || (r.failed ? 'Not run, or admin permission was refused.' : 'Done.') };
  });
};
