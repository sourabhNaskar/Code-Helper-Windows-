// Makes an EXE or APK from the chosen folder (an app with index.html).
// Self-update is NOT allowed to change this file.
const { ipcMain, dialog, shell } = require('electron');
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const SKIP = /^(_build_exe|_build_apk|node_modules|\.git|\.codehelper_backup)$|^\.env|\.(pem|key|pfx|p12|jks|keystore|exe|apk)$|secret|credential|password/i;

function copyApp(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    if (SKIP.test(e.name) || e.isSymbolicLink()) continue;
    const a = path.join(from, e.name), b = path.join(to, e.name);
    e.isDirectory() ? copyApp(a, b) : fs.copyFileSync(a, b);
  }
}
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'my-app';
function prepare(folder, kind) {
  if (!fs.existsSync(path.join(folder, 'index.html'))) throw new Error('The folder needs an index.html file. First ask me to create the app.');
  const work = path.join(folder, '_build_' + kind), name = slug(path.basename(folder));
  const web = path.join(work, kind === 'exe' ? 'app' : 'www');
  fs.rmSync(web, { recursive: true, force: true });
  copyApp(folder, web);
  if (kind === 'exe') {
    fs.writeFileSync(path.join(work, 'main.js'), "const { app, BrowserWindow } = require('electron');\napp.whenReady().then(() => { const w = new BrowserWindow({ width: 1000, height: 700 }); w.removeMenu(); w.loadFile('app/index.html'); });\napp.on('window-all-closed', () => app.quit());\n");
    fs.writeFileSync(path.join(work, 'package.json'), JSON.stringify({ name: 'app-' + name, version: '1.0.0', main: 'main.js', description: name, author: 'me', build: { appId: 'local.codehelper.' + name.replace(/-/g, ''), files: ['main.js', 'app/**'], win: { signAndEditExecutable: false } } }, null, 2));
  } else {
    if (!fs.existsSync(path.join(work, 'package.json'))) fs.writeFileSync(path.join(work, 'package.json'), JSON.stringify({ name: 'app-' + name, version: '1.0.0' }));
    fs.writeFileSync(path.join(work, 'capacitor.config.json'), JSON.stringify({ appId: 'local.codehelper.a' + name.replace(/-/g, ''), appName: name, webDir: 'www' }, null, 2));
  }
  return { work, name };
}

module.exports = function (M) {
  let building = false;
  const log = t => M.log(String(t).slice(-600));
  const step = (cmd, cwd, env) => new Promise((ok, fail) => {
    log('> ' + cmd);
    let tail = '';
    const p = spawn(cmd, { cwd, env, shell: true, windowsHide: true });
    const timer = setTimeout(() => p.kill(), 30 * 60000);
    const take = d => { tail = (tail + d).slice(-2500); };
    p.stdout.on('data', take); p.stderr.on('data', take);
    p.on('error', fail);
    p.on('close', code => { clearTimeout(timer); code === 0 ? ok() : fail(new Error(cmd + ' failed:\n' + tail)); });
  });
  ipcMain.handle('build', async (_, kind) => {
    const folder = M.folder();
    if (!folder) return 'Choose your app folder first.';
    if (!['exe', 'apk'].includes(kind)) return 'Unknown build.';
    if (building) return 'A build is already running.';
    if (process.platform !== 'win32') return 'Building works only on Windows.';
    const sdk = process.env.ANDROID_HOME || path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk');
    if (kind === 'apk' && !fs.existsSync(sdk)) {
      const q = await dialog.showMessageBox({ type: 'question', buttons: ['Cancel', 'Set up now'], defaultId: 0, cancelId: 0, message: 'APK tools are not installed yet. Set them up now?', detail: 'A black window opens and installs Android Studio from Google. It is several GB and you accept Google\'s licenses there. You need to do this only once.' });
      if (q.response !== 1) return 'Cancelled. APK needs the Android tools.';
      const problem = await shell.openPath(path.join(__dirname, 'SETUP_APK.bat'));
      return problem ? 'Could not start the setup: ' + problem : 'Setup started. Follow the black window. When Android Studio has finished, press Make APK again.';
    }
    const r = await dialog.showMessageBox({ type: 'question', buttons: ['Cancel', 'Build'], defaultId: 0, cancelId: 0, message: 'Build ' + kind.toUpperCase() + ' from this folder?', detail: folder + '\n\nThis downloads build tools (large) and can take many minutes. Build only an app you trust.' });
    if (r.response !== 1) return 'Cancelled.';
    building = true; M.running(true);
    try {
      const env = { ...process.env };
      if (kind === 'apk') {
        const jdk = path.join(env.ProgramFiles || 'C:\\Program Files', 'Android', 'Android Studio', 'jbr');
        env.ANDROID_HOME = sdk;
        if (fs.existsSync(jdk)) env.JAVA_HOME = jdk;
      }
      const { work, name } = prepare(folder, kind);
      if (kind === 'exe') {
        await step('npm install --save-dev electron@45 electron-builder', work, env);
        await step('npx electron-builder --win portable --x64', work, env);
        const exe = fs.readdirSync(path.join(work, 'dist')).find(f => f.endsWith('.exe'));
        if (!exe) throw new Error('No EXE was produced.');
        fs.copyFileSync(path.join(work, 'dist', exe), path.join(folder, name + '.exe'));
        return 'EXE ready: ' + path.join(folder, name + '.exe');
      }
      await step('npm install @capacitor/core @capacitor/android', work, env);
      await step('npm install --save-dev @capacitor/cli', work, env);
      const android = path.join(work, 'android');
      if (!fs.existsSync(android)) await step('npx cap add android', work, env);
      await step('npx cap sync android', work, env);
      await step('gradlew.bat assembleDebug', android, env);
      fs.copyFileSync(path.join(android, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'), path.join(folder, name + '.apk'));
      return 'APK ready (test version): ' + path.join(folder, name + '.apk');
    } catch (e) { return 'Build failed: ' + e.message; } finally { building = false; M.running(false); }
  });
};
module.exports.prepare = prepare;
