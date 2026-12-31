'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

async function inspect({ dialog, win, shell }) {
  const exe = path.join(__dirname, 'tools', 'rea', 'rea.exe');
  if (process.platform !== 'win32') return 'REA integration currently supports the Windows build only.';
  if (!fs.existsSync(exe)) {
    const answer = await dialog.showMessageBox(win, {
      type: 'info',
      buttons: ['Open official REA project', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      message: 'REA is not installed in this app folder.',
      detail: 'For safety, Code Helper does not download or install executable tools automatically. Review the official source and build instructions first. If you approve it, place the reviewed Windows binary at tools\\rea\\rea.exe.'
    });
    if (answer.response === 0) await shell.openExternal('https://github.com/mytechnotalent/rea');
    return 'No files were changed. Add a reviewed rea.exe to tools\\rea\\rea.exe, then try again.';
  }
  const picked = await dialog.showOpenDialog(win, {
    title: 'Choose a file to analyse with REA',
    properties: ['openFile'],
    filters: [{ name: 'All files', extensions: ['*'] }]
  });
  if (picked.canceled || !picked.filePaths[0]) return 'Cancelled. No analysis was started.';
  const target = path.resolve(picked.filePaths[0]);
  const ok = await dialog.showMessageBox(win, {
    type: 'warning',
    buttons: ['Cancel', 'Analyse file'],
    defaultId: 0,
    cancelId: 0,
    message: 'Run static analysis on this file?',
    detail: 'REA will inspect the selected file and write reports beside it. Code Helper will not launch it as a Windows program. REA may use its own internal P-code emulation. This integration disables the optional OpenRouter AI key for offline analysis. Only analyse files you own or are authorized to inspect.'
  });
  if (ok.response !== 1) return 'Cancelled. No analysis was started.';
  return await new Promise(resolve => {
    let output = '';
    let settled = false;
    const finish = value => { if (!settled) { settled = true; resolve(value); } };
    const env = { ...process.env };\n    delete env.OPENROUTER_API_KEY;\n    delete env.OPENROUTER_MODEL;\n    const child = spawn(exe, [target], { cwd: __dirname, env, windowsHide: true, shell: false });
    const timer = setTimeout(() => { child.kill(); finish('REA timed out after 10 minutes. Check whether it produced a partial report.'); }, 10 * 60 * 1000);
    child.stdout.on('data', chunk => { output = (output + chunk.toString()).slice(-5000); });
    child.stderr.on('data', chunk => { output = (output + chunk.toString()).slice(-5000); });
    child.on('error', error => { clearTimeout(timer); finish('Could not start REA: ' + error.message); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0) finish('REA finished. Check the selected file’s folder for re-*.md, re-*.pdf and re-*.json reports.\n' + output.slice(-2500));
      else finish('REA exited with code ' + code + '.\n' + output.slice(-2500));
    });
  });
}
module.exports = { inspect };
