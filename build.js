// Makes an EXE or APK from the chosen folder (an app with index.html).
// Self-update is NOT allowed to change this file.
const { ipcMain, dialog, shell } = require('electron');
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const { isSecretFile } = require('./core');
const SKIP = /^(_build_exe|_build_apk|node_modules|\.git|\.codehelper_backup)$|\.(exe|apk)$/i;

// Copies the app, leaving secret files out of the EXE/APK. Returns the excluded names.
function copyApp(from, to, excluded = [], rel = '') {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const here = rel ? rel + '/' + e.name : e.name;
    if (isSecretFile(e.name)) { excluded.push(here); continue; }
    if (SKIP.test(e.name) || e.isSymbolicLink()) continue;
    const a = path.join(from, e.name), b = path.join(to, e.name);
    e.isDirectory() ? copyApp(a, b, excluded, here) : fs.copyFileSync(a, b);
  }
  return excluded;
}
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'my-app';
function prepare(folder, kind) {
  if (!fs.existsSync(path.join(folder, 'index.html'))) throw new Error('The folder needs an index.html file. First ask me to create the app.');
  const work = path.join(folder, '_build_' + kind), name = slug(path.basename(folder));
  const web = path.join(work, kind === 'exe' ? 'app' : 'www');
  fs.rmSync(web, { recursive: true, force: true });
  const excluded = copyApp(folder, web);
  if (kind === 'exe') {
    fs.writeFileSync(path.join(work, 'main.js'), "const { app, BrowserWindow } = require('electron');\napp.whenReady().then(() => { const w = new BrowserWindow({ width: 1000, height: 700 }); w.removeMenu(); w.loadFile('app/index.html'); });\napp.on('window-all-closed', () => app.quit());\n");
    fs.writeFileSync(path.join(work, 'package.json'), JSON.stringify({ name: 'app-' + name, version: '1.0.0', main: 'main.js', description: name, author: 'me', build: { appId: 'local.codehelper.' + name.replace(/-/g, ''), files: ['main.js', 'app/**'], win: { signAndEditExecutable: false } } }, null, 2));
  } else {
    if (!fs.existsSync(path.join(work, 'package.json'))) fs.writeFileSync(path.join(work, 'package.json'), JSON.stringify({ name: 'app-' + name, version: '1.0.0' }));
    fs.writeFileSync(path.join(work, 'capacitor.config.json'), JSON.stringify({ appId: 'local.codehelper.a' + name.replace(/-/g, ''), appName: name, webDir: 'www' }, null, 2));
  }
  return { work, name, excluded };
}
// Only the tools' own settings are passed to install/build: no API keys or other
// secrets that happen to sit in this app's environment.
function buildEnv(extra = {}) {
  const keep = ['PATH', 'Path', 'SystemRoot', 'windir', 'TEMP', 'TMP', 'APPDATA', 'LOCALAPPDATA', 'ProgramFiles', 'ProgramFiles(x86)', 'ProgramData', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'ComSpec', 'PATHEXT', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'OS'];
  const env = {};
  for (const k of keep) if (process.env[k]) env[k] = process.env[k];
  return { ...env, ...extra, npm_config_audit: 'false', npm_config_fund: 'false' };
}

module.exports = function (M) {
  let building = false;
  const log = t => M.log(String(t).slice(-600));
  const step = (cmd, cwd, env) => new Promise((ok, fail) => {
    log('> ' + cmd);
    let tail = '', timedOut = false;
    const p = spawn(cmd, { cwd, env, shell: true, windowsHide: true });
    // kill the whole tree (npm/Gradle children), not just the shell
    const timer = setTimeout(() => {
      timedOut = true;
      if (process.platform === 'win32' && p.pid) spawn('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true });
      else p.kill('SIGKILL');
    }, 30 * 60000);
    const take = d => { tail = (tail + d).slice(-2500); };
    p.stdout.on('data', take); p.stderr.on('data', take);
    p.on('error', e => { clearTimeout(timer); fail(e); });
    p.on('close', code => { clearTimeout(timer);
      if (timedOut) fail(new Error(cmd + ' timed out after 30 minutes and was stopped:\n' + tail));
      else code === 0 ? ok() : fail(new Error(cmd + ' failed:\n' + tail)); });
  });
  ipcMain.handle('build', async (_, kind) => {
    const folder = M.folder();
    if (!folder) return 'Choose your app folder first.';
    if (!['exe', 'apk'].includes(kind)) return 'Unknown build.';
    if (building) return 'A build is already running.';
    if (process.platform !== 'win32') return 'Building works only on Windows.';
    const sdk = process.env.ANDROID_HOME || path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk');
    if (kind === 'apk' && !fs.existsSync(sdk)) {
      return 'APK tools are not installed. Run Install_Android_Studio.bat (a separate file), finish the Android Studio setup, then press Make APK again.';
    }
    const r = await dialog.showMessageBox({ type: 'question', buttons: ['Cancel', 'Build'], defaultId: 0, cancelId: 0, message: 'Build ' + kind.toUpperCase() + ' from this folder?', detail: folder + '\n\nThis downloads build tools (large) and can take many minutes. Build only an app you trust.' });
    if (r.response !== 1) return 'Cancelled.';
    building = true; M.running(true);
    const started = Date.now();
    // a file only counts if THIS build produced it (fresh output + newer than the start)
    const fresh = f => fs.existsSync(f) && fs.statSync(f).mtimeMs >= started - 2000;
    try {
      const extra = {};
      if (kind === 'apk') {
        const jdk = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Android', 'Android Studio', 'jbr');
        extra.ANDROID_HOME = sdk;
        if (fs.existsSync(jdk)) extra.JAVA_HOME = jdk;
      }
      const env = buildEnv(extra);
      const { work, name, excluded } = prepare(folder, kind);
      const note = excluded.length ? '\nLeft out of the build (secret files): ' + excluded.join(', ') : '';
      if (excluded.length) log('Left secret files out of the build: ' + excluded.join(', '));
      if (kind === 'exe') {
        fs.rmSync(path.join(work, 'dist'), { recursive: true, force: true });
        await step('npm install --save-dev electron@45.8.2 electron-builder@26.0.12', work, env);
        await step('npx electron-builder --win portable --x64', work, env);
        const exe = fs.readdirSync(path.join(work, 'dist')).find(f => f.endsWith('.exe') && fresh(path.join(work, 'dist', f)));
        if (!exe) throw new Error('No new EXE was produced by this build.');
        fs.copyFileSync(path.join(work, 'dist', exe), path.join(folder, name + '.exe'));
        return 'EXE ready: ' + path.join(folder, name + '.exe') + note;
      }
      await step('npm install @capacitor/core@7 @capacitor/android@7', work, env);
      await step('npm install --save-dev @capacitor/cli@7', work, env);
      const android = path.join(work, 'android');
      if (!fs.existsSync(android)) await step('npx cap add android', work, env);
      await step('npx cap sync android', work, env);
      const apk = path.join(android, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
      fs.rmSync(apk, { force: true });
      await step('gradlew.bat assembleDebug', android, env);
      if (!fresh(apk)) throw new Error('No new APK was produced by this build.');
      fs.copyFileSync(apk, path.join(folder, name + '.apk'));
      return 'APK ready (test version): ' + path.join(folder, name + '.apk') + note;
    } catch (e) { return 'Build failed: ' + e.message; } finally { building = false; M.running(false); }
  });
};
module.exports.prepare = prepare;
