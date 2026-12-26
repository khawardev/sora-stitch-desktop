const { app, BrowserWindow, Menu, ipcMain, session, shell, dialog, net, nativeTheme, utilityProcess } = require('electron');
const path = require('path');
const { freePath, saveFiles } = require('./save-files');
const fs = require('fs');
const isMac = process.platform === 'darwin';

// SoraStitch desktop: the Next.js app (built as a standalone server) runs in a background Node process inside the app,
// and this window shows it. Dev (`npm run desktop`) shows the `npm run dev` server instead.
// shortcut: fixed port, because the page's saved drafts (localStorage) belong to its origin; if another program holds
// this port the server can't start and we say so. Upgrade: pick a free port and migrate storage if that ever bites.
const PORT = 47321;
const ORIGIN = app.isPackaged ? `http://127.0.0.1:${PORT}` : 'http://127.0.0.1:3002';
const DARK = '#161616', LIGHT = '#EBEBE8'; // --app in app/globals.css: no white flash before the page paints

app.setName('SoraStitch');
// The dev build keeps its own Electron profile, so it can run next to the installed app.
if (!app.isPackaged) app.setPath('userData', app.getPath('userData') + '-dev');
if (!app.requestSingleInstanceLock()) app.exit(0); // already open: the running one focuses itself (second-instance)

let win, server, quitting = false;
const log = (() => {
  let out;
  return text => {
    try { out ??= fs.createWriteStream(path.join(app.getPath('logs'), 'server.log'), { flags: 'a' }); out.write(text); } catch {}
  };
})();

/* ---------- the app's server ---------- */

function startServer() {
  const dir = path.join(process.resourcesPath, 'server');
  server = utilityProcess.fork(path.join(dir, 'server.js'), [], {
    cwd: dir, stdio: 'pipe', serviceName: 'SoraStitch Server',
    env: { ...process.env, NODE_ENV: 'production', PORT: String(PORT), HOSTNAME: '127.0.0.1', SORA_ORIGIN: ORIGIN, SORA_DATA_DIR: path.join(app.getPath('userData'), 'data') },
  });
  server.stdout?.on('data', d => log(String(d)));
  server.stderr?.on('data', d => log(String(d)));
  server.on('exit', code => {
    if (quitting) return;
    dialog.showErrorBox('SoraStitch stopped', `The app’s engine closed unexpectedly (code ${code}). Details are in ${path.join(app.getPath('logs'), 'server.log')}.`);
    app.quit();
  });
}

async function waitForServer(ms = 60000) {
  for (const end = Date.now() + ms; Date.now() < end;) {
    try { await net.fetch(`${ORIGIN}/api/files/ping`, { cache: 'no-store' }); return; } catch {}
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error(app.isPackaged ? `Port ${PORT} may be in use by another program.` : 'Start `npm run dev` first.');
}

/* ---------- window ---------- */

const boundsFile = () => path.join(app.getPath('userData'), 'window.json');
function savedBounds() {
  try { return JSON.parse(fs.readFileSync(boundsFile(), 'utf8')); } catch { return { width: 1440, height: 920 }; }
}
const go = route => win?.loadURL(ORIGIN + route);
const isOwn = url => url === ORIGIN || url.startsWith(ORIGIN + '/');

function createWindow() {
  const b = savedBounds();
  win = new BrowserWindow({
    ...b, minWidth: 960, minHeight: 600, show: false,
    // Mac: traffic lights inset into the sidebar's top row, like Loop (globals.css: drag regions). Windows: normal
    // frame, menu bar hidden until Alt.
    ...(isMac ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 16 } } : { autoHideMenuBar: true }),
    backgroundColor: nativeTheme.shouldUseDarkColors ? DARK : LIGHT,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true },
  });
  if (b.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.on('close', () => {
    try { fs.writeFileSync(boundsFile(), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() })); } catch {}
  });
  // Only the app's own pages load in the window; other links open in the browser.
  win.webContents.on('will-navigate', (e, url) => {
    if (isOwn(url)) return;
    e.preventDefault();
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isOwn(url) || url.startsWith('blob:')) return { action: 'allow' };
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // Electron has no right-click menu of its own: give text fields and selections the usual one.
  win.webContents.on('context-menu', (_, p) => {
    if (!p.isEditable && !p.selectionText) return;
    Menu.buildFromTemplate(p.isEditable
      ? [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { type: 'separator' }, { role: 'selectAll' }]
      : [{ role: 'copy' }]).popup({ window: win });
  });
  if (!app.isPackaged) app.dock?.setIcon(path.join(__dirname, 'icon.png'));
  go('/dashboard');
}

function buildMenu() {
  const nav = (label, accelerator, route) => ({ label, accelerator, click: () => go(route) });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(isMac ? [{ label: 'SoraStitch', submenu: [
      { role: 'about', label: 'About SoraStitch' },
      { label: 'Check for Updates…', click: openUpdates }, { type: 'separator' },
      nav('Settings…', 'CmdOrCtrl+,', '/settings'), { type: 'separator' },
      { role: 'hide', label: 'Hide SoraStitch' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' },
      { role: 'quit', label: 'Quit SoraStitch' },
    ] }] : []),
    { label: 'File', submenu: [
      nav('New Pattern', 'CmdOrCtrl+N', '/studio'),
      nav('My Patterns', 'CmdOrCtrl+O', '/patterns'),
      nav('Home', 'Shift+CmdOrCtrl+H', '/dashboard'),
      { label: 'Open Data Folder', click: () => shell.openPath(path.join(app.getPath('userData'), 'data')) },
      ...(isMac ? [] : [{ type: 'separator' }, nav('Settings', 'Ctrl+,', '/settings'), { label: 'Check for Updates…', click: openUpdates }, { role: 'quit', label: 'Exit' }]),
    ] },
    { role: 'editMenu' },
    { label: 'View', submenu: [
      { label: 'Back', accelerator: 'CmdOrCtrl+[', click: () => win?.webContents.navigationHistory.goBack() },
      { label: 'Forward', accelerator: 'CmdOrCtrl+]', click: () => win?.webContents.navigationHistory.goForward() },
      { type: 'separator' },
      { role: 'reload' }, { role: 'forceReload' }, { type: 'separator' },
      { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { type: 'separator' },
      { role: 'toggleDevTools' }, { role: 'togglefullscreen' },
    ] },
    { role: 'windowMenu' },
  ]));
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('before-quit', () => { quitting = true; server?.kill(); });
app.on('window-all-closed', () => app.quit());

app.whenReady().then(async () => {
  app.setAboutPanelOptions({ applicationName: 'SoraStitch', applicationVersion: app.getVersion() });
  buildMenu();
  try {
    if (app.isPackaged) startServer();
    await waitForServer();
  } catch (err) {
    dialog.showErrorBox('SoraStitch couldn’t start', err.message);
    return app.quit();
  }
  setupDownloads();
  createWindow();
  setupUpdates();
});

/* ---------- page bridge (electron/preload.js) ---------- */

// Only the app's own top-level page may call in.
const trusted = e => e.sender === win?.webContents && e.senderFrame && !e.senderFrame.parent && isOwn(e.senderFrame.url);
const handle = (ch, fn) => ipcMain.handle(ch, (e, ...a) => { if (!trusted(e)) throw new Error('blocked IPC from ' + e.senderFrame?.url); return fn(e, ...a); });
ipcMain.on('theme', (e, mode) => { if (trusted(e) && ['system', 'light', 'dark'].includes(mode)) nativeTheme.themeSource = mode; });

/* ---------- updates (GitHub Releases, same scheme as Loop) ---------- */

// Every push to main builds a release (.github/workflows/release.yml). The Updates page (/updates) reads every release
// from the repo's feed (version, date, notes) and installs the newest one on click: Mac swaps SoraStitch.app in place
// (the app is unsigned, so Squirrel.Mac would refuse it); Windows runs the new NSIS installer silently. Only the app is
// replaced: patterns, templates and settings live in the user-data folder, which updates never touch.
// The repo is private: the GitHub API is called with the read-only token saved in Settings ("Updates token").
const REPO = 'khawardev/sora-stitch-desktop';
const API = `https://api.github.com/repos/${REPO}`;
const ghToken = () => { try { return JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'data', 'settings.json'), 'utf8')).githubToken || ''; } catch { return ''; } };
const ghHeaders = (accept = 'application/vnd.github+json') => ({ Accept: accept, 'X-GitHub-Api-Version': '2022-11-28', ...(ghToken() ? { Authorization: `Bearer ${ghToken()}` } : {}) });
const verCmp = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
const upd = { state: 'idle', current: app.getVersion(), latest: null, releases: [], progress: 0, error: '', justUpdated: null, packaged: app.isPackaged };
const setUpd = patch => { Object.assign(upd, patch); if (win && !win.isDestroyed()) win.webContents.send('update', upd); };

// "Updated to x" shows once after the version goes up.
function noteVersion() {
  const f = path.join(app.getPath('userData'), 'last-version.json');
  let last = null; try { last = JSON.parse(fs.readFileSync(f, 'utf8')).version; } catch {}
  if (last && verCmp(upd.current, last) > 0) upd.justUpdated = upd.current;
  if (last !== upd.current) fs.writeFileSync(f, JSON.stringify({ version: upd.current }));
}

async function checkUpdates() {
  if (['checking', 'downloading', 'installing'].includes(upd.state)) return;
  setUpd({ state: 'checking', error: '' });
  try {
    const r = await net.fetch(`${API}/releases?per_page=30`, { cache: 'no-store', headers: ghHeaders() });
    if ([401, 403, 404].includes(r.status)) return setUpd({ state: 'error', error: ghToken() ? 'Your updates token doesn’t work (expired or wrong). Paste a new one in Settings → AI keys.' : 'Add your updates token in Settings → AI keys to get updates.' });
    if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
    const releases = (await r.json()).filter(x => !x.draft).map(x => ({
      version: x.tag_name.replace(/^v/, ''), date: x.published_at,
      notes: (x.body || '').split('\n').map(l => l.trim()).filter(l => l && !/^co-authored-by:/i.test(l)).join('\n'),
      assets: x.assets.map(a => ({ id: a.id, name: a.name })),
    })).filter(x => /^\d+\.\d+\.\d+$/.test(x.version)).sort((a, b) => verCmp(b.version, a.version));
    const latest = releases[0] || null;
    setUpd({ releases, latest, state: app.isPackaged && latest && verCmp(latest.version, upd.current) > 0 ? 'available' : 'uptodate' });
  } catch (err) {
    setUpd({ state: 'error', error: 'Couldn’t reach GitHub. Check your internet and try again.' });
    console.warn('update check failed:', err?.message);
  }
}

async function installUpdate() {
  if (upd.state !== 'available') return;
  setUpd({ state: 'downloading', progress: 0, error: '' });
  try { await (isMac ? installMac(upd.latest.version) : installWin(upd.latest.version)); }
  catch (err) { win?.setProgressBar(-1); setUpd({ state: 'available', error: `The update didn’t finish: ${err?.message || err}. Nothing was changed.` }); }
}

/* ---------- downloads ---------- */

// Every file the app hands over (folders, PDFs, images, videos) is saved straight into a new folder per day
// ("SoraStitch 2026-12-23") in the place chosen in Settings → Downloads (default: Downloads), with no save dialog. Same names get " (2)", never overwrite.
const downloadsFile = () => path.join(app.getPath('userData'), 'downloads.json');
function downloadDir() {
  try { const dir = JSON.parse(fs.readFileSync(downloadsFile(), 'utf8')).folder; if (dir && fs.existsSync(dir)) return dir; } catch {}
  return app.getPath('downloads');
}
// Today in local time, year first so the folders sort by date.
function dayFolder(d = new Date()) {
  return 'SoraStitch ' + [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
}
function setupDownloads() {
  session.defaultSession.on('will-download', (_e, item) => {
    const dir = path.join(downloadDir(), dayFolder());
    fs.mkdirSync(dir, { recursive: true });
    item.setSavePath(freePath(dir, path.basename(item.getFilename()) || 'download'));
  });
}
handle('downloads:get', () => downloadDir());
handle('downloads:choose', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Folder for SoraStitch downloads', defaultPath: downloadDir(), properties: ['openDirectory', 'createDirectory'] });
  if (!r.canceled && r.filePaths[0]) fs.writeFileSync(downloadsFile(), JSON.stringify({ folder: r.filePaths[0] }));
  return downloadDir();
});
// Several files as one new folder inside today's folder (every multi-file download). Returns the folder's name.
handle('downloads:saveFolder', (_e, name, files) => saveFiles(path.join(downloadDir(), dayFolder()), name, files));
// Today's folder once it exists, otherwise the place the daily folders are made.
handle('downloads:open', () => { const today = path.join(downloadDir(), dayFolder()); return shell.openPath(fs.existsSync(today) ? today : downloadDir()); });

handle('update:get', () => upd);
handle('update:check', () => checkUpdates());
handle('update:install', () => installUpdate());

function setupUpdates() {
  noteVersion();
  checkUpdates();
  setInterval(checkUpdates, 4 * 60 * 60 * 1000);
}
// Menu item: open the Updates page and check now.
function openUpdates() { go('/updates'); checkUpdates(); }

// Downloads in 8 parallel byte ranges: GitHub's storage throttles each connection, so one stream crawled (185 MB in
// 15+ min). Each part resumes on its own after Wi-Fi blips; progress shows on the Dock / taskbar icon.
async function download(getUrl, file) {
  const PARTS = 8, url = await getUrl();
  const probe = await net.fetch(url, { headers: { Range: 'bytes=0-0' } });
  const total = probe.status === 206 ? +((probe.headers.get('content-range') || '').split('/')[1]) || 0 : 0;
  await probe.body?.cancel().catch(() => {});
  if (!total) return downloadStream(getUrl, file); // no range support: one stream, as before
  const fh = await fs.promises.open(file, 'w'), ctrl = new AbortController(), size = Math.ceil(total / PARTS);
  let got = 0;
  const part = async (start, end) => {
    for (let tries = 1; ; tries++) {
      try {
        const r = await net.fetch(tries === 1 ? url : await getUrl(), { headers: { Range: `bytes=${start}-${end}` }, signal: ctrl.signal });
        if (r.status !== 206) throw new Error(`download failed (${r.status})`);
        for await (const chunk of r.body) {
          await fh.write(chunk, 0, chunk.length, start);
          start += chunk.length; got += chunk.length;
          const pct = Math.round(got / total * 100);
          if (upd.progress !== pct) { win?.setProgressBar(got / total); setUpd({ progress: pct }); }
        }
        if (start > end) return;
        throw new Error('download cut short');
      } catch (err) {
        if (ctrl.signal.aborted || tries >= 5) throw err;
        await new Promise(res => setTimeout(res, 2000 * tries));
      }
    }
  };
  try {
    await Promise.all(Array.from({ length: PARTS }, (_, i) => i * size).filter(s => s < total).map(s => part(s, Math.min(total, s + size) - 1)));
  } catch (err) { ctrl.abort(); throw err; }
  finally { await fh.close(); win?.setProgressBar(-1); }
}

async function downloadStream(getUrl, file) {
  const out = fs.createWriteStream(file);
  let got = 0, total = 0;
  for (let tries = 1; ; tries++) {
    try {
      const r = await net.fetch(await getUrl(), got ? { headers: { Range: `bytes=${got}-` } } : {});
      if (!r.ok) throw new Error(`download failed (${r.status})`);
      if (got && r.status !== 206) throw new Error('download couldn’t resume');
      if (!got) total = +r.headers.get('content-length') || 0;
      for await (const chunk of r.body) {
        got += chunk.length;
        if (!out.write(chunk)) await new Promise(res => out.once('drain', res));
        if (total && upd.progress !== Math.round(got / total * 100)) { win?.setProgressBar(got / total); setUpd({ progress: Math.round(got / total * 100) }); }
      }
      break;
    } catch (err) {
      if (tries >= 5) { out.destroy(); throw err; }
      await new Promise(res => setTimeout(res, 2000 * tries));
    }
  }
  await new Promise((res, rej) => out.end(err => (err ? rej(err) : res())));
  win?.setProgressBar(-1);
}

// Release asset → short-lived signed download URL. Redirect handled by hand so the token never goes to the storage host.
async function assetUrl(version, name) {
  const asset = upd.releases.find(r => r.version === version)?.assets.find(a => a.name === name);
  if (!asset) throw new Error(`${name} is missing from the release`);
  const r = await fetch(`${API}/releases/assets/${asset.id}`, { headers: ghHeaders('application/octet-stream'), redirect: 'manual' });
  const loc = r.headers.get('location');
  if (!loc) throw new Error(`GitHub answered ${r.status}`);
  return loc;
}

async function installMac(version) {
  const appPath = path.resolve(process.execPath, '../../..'); // …/SoraStitch.app
  const base = `SoraStitch-${version}-${process.arch}-mac`;
  let writable = !appPath.startsWith('/Volumes/') && !appPath.includes('AppTranslocation');
  try { fs.accessSync(path.dirname(appPath), fs.constants.W_OK); } catch { writable = false; }
  if (!writable) {
    // Running from the DMG or a read-only folder: hand over the new DMG to drag into Applications.
    const dmg = path.join(app.getPath('downloads'), `${base}.dmg`);
    await download(() => assetUrl(version, `${base}.dmg`), dmg);
    shell.openPath(dmg);
    throw new Error('SoraStitch isn’t in your Applications folder, so it can’t replace itself. The new version is in Downloads: drag SoraStitch to Applications');
  }
  const tmp = fs.mkdtempSync(path.join(app.getPath('temp'), 'sorastitch-update-'));
  const zip = path.join(tmp, 'SoraStitch.zip');
  await download(() => assetUrl(version, `${base}.zip`), zip);
  const { execFileSync, spawn } = require('child_process');
  execFileSync('/usr/bin/ditto', ['-x', '-k', zip, tmp]);
  const fresh = path.join(tmp, 'SoraStitch.app');
  if (!fs.existsSync(fresh)) throw new Error('the download had no SoraStitch.app');
  setUpd({ state: 'installing' });
  // After SoraStitch quits: keep the old app as a backup until the new one is in place, then reopen.
  const q = s => `'${s.replace(/'/g, `'\\''`)}'`;
  const script = `while kill -0 ${process.pid} 2>/dev/null; do sleep 0.3; done
if mv ${q(appPath)} ${q(appPath + '.old')}; then
  if mv ${q(fresh)} ${q(appPath)}; then rm -rf ${q(appPath + '.old')}; else mv ${q(appPath + '.old')} ${q(appPath)}; fi
fi
xattr -dr com.apple.quarantine ${q(appPath)} 2>/dev/null
open ${q(appPath)}; rm -rf ${q(tmp)}`;
  spawn('/bin/sh', ['-c', script], { detached: true, stdio: 'ignore' }).unref();
  app.quit();
}

async function installWin(version) {
  const exe = path.join(fs.mkdtempSync(path.join(app.getPath('temp'), 'sorastitch-update-')), `SoraStitch-Setup-${version}.exe`);
  await download(() => assetUrl(version, `SoraStitch-Setup-${version}.exe`), exe);
  setUpd({ state: 'installing' });
  // The same switches electron-updater passes: silent install over this one, then start the new version.
  require('child_process').spawn(exe, ['--updated', '/S', '--force-run'], { detached: true, stdio: 'ignore' }).unref();
  app.quit();
}
