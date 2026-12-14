'use strict';
const { app, BrowserWindow, Menu, Tray, ipcMain, dialog, safeStorage, shell, nativeImage, systemPreferences, session, Notification } = require('electron');
const path = require('path'), fs = require('fs'), crypto = require('crypto');
const { isAllowedApiPath } = require('./api-paths');
const { AUTH_SCHEMES, codeFromAuthUrl } = require('./auth-return');
const API_BASE = 'https://aethon-eon.pages.dev';       // server features only (think, sync, market, keys)
const AUTH_PAGE = 'https://datumhq.pages.dev';         // the shared sign-in page (aethongroup 301s the whole site here)
const AUTH_API = 'https://datumhq.pages.dev';           // the account backend: a 301 on the page host breaks POST + preflight
const AUTH_LEGACY = 'https://aethongroup.pages.dev';   // accepted only so an old cached script fails visibly instead of being swallowed here
const SECRET = /^(eon_keys_v1|aethon_auth_v1)$/;         // encrypted at rest with the OS keystore
let win, tray, store = {}, file, dirty = null;

/* The updater's own record, in the app's own data directory.
 *
 * Without it a machine that did not update can only be described as "it did not update". This is the file
 * the Windows proof reads, and it has to be the app's real path rather than a guess: %APPDATA%\EON on
 * Windows, because Electron's userData is app.getName() and productName is EON. One line per event, written
 * and flushed immediately, because the interesting event - the handoff - is followed by this app being
 * replaced and killed; a logger that batched would lose exactly that line.
 *
 * `start` is written on every launch. It is how "did the app quit and come back" is answered: the run before
 * it ends with `handoff`, and the next line says which version came up. */
function logUpdate(event, fields) {
  try {
    const line = JSON.stringify(Object.assign({ at: new Date().toISOString(), event, version: app.getVersion() }, fields || {}));
    fs.appendFileSync(path.join(app.getPath('userData'), 'update.log'), line + '\n');
  } catch (e) { /* a log that cannot be written must never stop the app or the update */ }
}

function load() {
  file = path.join(app.getPath('userData'), 'eon-store.json');
  try { store = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { store = {}; }
}
function flush() {
  dirty = null;
  try { const t = file + '.tmp'; fs.writeFileSync(t, JSON.stringify(store)); fs.renameSync(t, file); } catch (e) {}
}
function enc(k, v) {
  if (SECRET.test(k) && safeStorage.isEncryptionAvailable()) return { e: safeStorage.encryptString(v).toString('base64') };
  return { p: v };
}
function dec(o) {
  if (!o) return null;
  if (o.e) { try { return safeStorage.decryptString(Buffer.from(o.e, 'base64')); } catch (e) { return null; } }
  return o.p;
}
ipcMain.on('store:all', ev => { const o = {}; for (const k of Object.keys(store)) { const v = dec(store[k]); if (v != null) o[k] = v; } ev.returnValue = o; });
ipcMain.on('store:set', (ev, k, v) => { if (typeof k !== 'string' || typeof v !== 'string') return; store[k] = enc(k, v); clearTimeout(dirty); dirty = setTimeout(flush, 300); });
ipcMain.on('store:del', (ev, k) => { delete store[k]; clearTimeout(dirty); dirty = setTimeout(flush, 300); });

// Server calls: only EON API paths (see api-paths.js), only our own server.
ipcMain.handle('api', async (ev, p, method, headers, body) => {
  if (!isAllowedApiPath(p)) return { status: 400, text: '{"error":"bad_path"}' };
  try {
    const h = { 'content-type': 'application/json', origin: API_BASE };
    if (headers && typeof headers.authorization === 'string') h.authorization = headers.authorization;
    const r = await fetch(API_BASE + p, { method: method || 'GET', headers: h, body: method && method !== 'GET' && method !== 'HEAD' ? body : undefined, signal: AbortSignal.timeout(30000) });
    return { status: r.status, text: await r.text() };
  } catch (e) { return { status: 0, text: '{"error":"offline"}' }; }
});
ipcMain.handle('auth:fetch', async (ev, url, method, auth, body) => {
  // Accept both hosts, and only these two. The payload script calls AUTH_API; the page host is
  // accepted so an older cached script fails visibly (its 301 becomes a GET and the exchange
  // answers an error) instead of being swallowed as a silent 400 from this gate.
  if (!url.startsWith(AUTH_API + '/api/auth/') && !url.startsWith(AUTH_PAGE + '/api/auth/') && !url.startsWith(AUTH_LEGACY + '/api/auth/')) return { status: 400, text: '{"error":"bad_auth_url"}' };
  try {
    const h = {}; if (body) h['content-type'] = 'application/json'; if (auth) h.authorization = 'Bearer ' + auth;
    const r = await fetch(url, { method, headers: h, body: body || undefined, signal: AbortSignal.timeout(20000) });
    return { status: r.status, text: await r.text() };
  } catch (e) { return { status: 0, text: '{}' }; }
});
ipcMain.handle('auth:begin', () => new Promise(res => {
  // The group scheme. aethongroup's backend allowlist takes aethon<product>:// for every product;
  // 'eon://auth' is not on it and comes back 400 bad_return. The old prefix is still accepted
  // here so a window left over from an older build can finish.
  const ret = 'aethoneon://auth';
  const w = new BrowserWindow({ width: 460, height: 640, parent: win, modal: true, autoHideMenuBar: true, webPreferences: { sandbox: true } });
  let done = false;
  const grab = (e, u) => { if (u.startsWith(ret) || u.startsWith('eon://auth')) { if (e) e.preventDefault(); let c = null; try { c = new URL(u).searchParams.get('code'); } catch (x) {} done = true; res(c); w.close(); } };
  w.webContents.on('will-redirect', grab); w.webContents.on('will-navigate', grab);
  w.on('closed', () => { if (!done) res(null); });
  w.loadURL(AUTH_PAGE + '/?return=' + encodeURIComponent(ret));
}));

// Real file import/export of the user's own entities.
ipcMain.handle('file:export', async (ev, text, name) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: name || 'eon-backup.json', filters: [{ name: 'EON backup', extensions: ['json'] }] });
  if (r.canceled || !r.filePath) return false; fs.writeFileSync(r.filePath, text); return true;
});
ipcMain.handle('file:import', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'EON backup', extensions: ['json'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  const st = fs.statSync(r.filePaths[0]); if (st.size > 20 * 1024 * 1024) return null;
  return fs.readFileSync(r.filePaths[0], 'utf8');
});
ipcMain.on('win:cmd', (ev, c) => { if (!win) return; if (c === 'min') win.minimize(); else if (c === 'max') { win.isMaximized() ? win.unmaximize() : win.maximize(); } else if (c === 'close') win.close(); });
const SETTINGS = {
  win32: { notif: 'ms-settings:notifications', camera: 'ms-settings:privacy-webcam', mic: 'ms-settings:privacy-microphone', geo: 'ms-settings:privacy-location' },
  darwin: { notif: 'x-apple.systempreferences:com.apple.preference.notifications', camera: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Camera', mic: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone', geo: 'x-apple.systempreferences:com.apple.preference.security?Privacy_LocationServices' }
};
function openSettings(id) {
  const u = (SETTINGS[process.platform] || {})[id || 'notif'];
  if (u) shell.openExternal(u); else shell.openPath(app.getPath('userData'));
}
ipcMain.on('perm:settings', (ev, id) => openSettings(id));
function media(t) { try { const s = systemPreferences.getMediaAccessStatus(t); return s === 'granted' ? 'granted' : s === 'denied' || s === 'restricted' ? 'denied' : 'default'; } catch (e) { return 'granted'; } }
ipcMain.handle('perm:status', () => ({ camera: media('camera'), mic: media('microphone'), geo: process.platform === 'darwin' ? 'default' : 'granted' }));
ipcMain.handle('perm:request', async (ev, id) => {
  try {
    if (process.platform === 'darwin' && (id === 'camera' || id === 'mic')) await systemPreferences.askForMediaAccess(id === 'camera' ? 'camera' : 'microphone');
    else if (id === 'camera' || id === 'mic' || id === 'geo') openSettings(id);
  } catch (e) {}
  return true;
});
ipcMain.on('notify', (ev, t, b) => { try { if (Notification.isSupported()) new Notification({ title: String(t).slice(0, 80), body: String(b).slice(0, 200) }).show(); } catch (e) {} });
ipcMain.handle('app:open', (ev, u) => { if (typeof u === 'string' && /^https:\/\//.test(u) && u.length <= 2048) shell.openExternal(u); });
ipcMain.handle('app:info', () => ({ version: app.getVersion(), platform: process.platform, dataDir: app.getPath('userData') }));

// Update path. The feed names the newest published build for this OS; the app compares it with its
// own version and, when the feed is newer, offers the installer. Without this a desktop install can
// never hear about a release after the one it shipped with.
// An Intel Mac needs the x64 dmg, not the arm64 one: /version/eon/mac names the arm64 build, and only
// /version/eon/mac-intel names the x64 one, so the arch picks the key.
const osKey = () => (process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? (process.arch === 'x64' ? 'mac-intel' : 'mac') : 'linux');
// A static Pages feed, not a Worker. A Worker stops answering when the account's daily request
// allowance runs out, and then every installed copy stops hearing about releases; a static page has
// no such allowance. EON_UPDATE_FEED still points it somewhere else for a test.
// The release feed, named once and committed rather than invented at the call site. It stays in this
// file on purpose: the desktop release gate reads the packaged main.js and fails unless the static feed
// is named there and the dead workers.dev host is not, and that assertion is what caught the dead host.
// A separate config file would blind the gate that has already caught a real defect, and a lint's
// preference does not outrank a check like that - so moving this string means changing the gate with
// it, and arguing with this reason rather than with whoever added the lint. EON_UPDATE_FEED still
// overrides the whole URL for a test.
const EON_FEED = 'https://datum-dl.pages.dev/version/eon/';
const feedUrl = () => process.env.EON_UPDATE_FEED || EON_FEED + osKey();
function vcmp(a, b) {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const x = pa[i] || 0, y = pb[i] || 0; if (x !== y) return x < y ? -1 : 1; }
  return 0;
}
let updateState = { current: app.getVersion(), latest: null, available: false, checked: false, error: null, url: null, file: null, tag: null, sha256: null, downloaded: null, verified: false };
async function checkUpdate() {
  const current = app.getVersion();
  try {
    const r = await fetch(feedUrl(), { headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error('feed answered ' + r.status);
    const j = await r.json();
    const latest = String(j.version || '').replace(/^v/, '');
    if (!/^\d+(\.\d+)*$/.test(latest)) throw new Error('feed version unreadable');
    updateState = { current, latest, available: vcmp(current, latest) < 0, checked: true, error: null, url: typeof j.url === 'string' ? j.url : null, file: typeof j.file === 'string' ? j.file : null, tag: typeof j.tag === 'string' ? j.tag : null, sha256: typeof j.sha256 === 'string' ? j.sha256 : null, downloaded: null, verified: false };
    logUpdate('check', { feed: feedUrl(), current, latest, available: updateState.available, tag: updateState.tag, file: updateState.file });
  } catch (e) {
    updateState = { current, latest: null, available: false, checked: true, error: String((e && e.message) || e), url: null, file: null, tag: null, sha256: null, downloaded: null, verified: false };
    logUpdate('check-failed', { feed: feedUrl(), error: updateState.error });
  }
  if (win && !win.isDestroyed()) win.webContents.send('update:state', updateState);
  return updateState;
}
ipcMain.handle('update:check', () => checkUpdate());
ipcMain.handle('update:state', () => updateState);
// Nothing reaches the OS unless its bytes match the digest published next to the release. The
// checksum file is sha256sum format and may name several artifacts for one platform, so the entry
// has to name this exact file; a missing file, a missing entry and a mismatch all refuse.
function sha256Entry(text, name) {
  for (const line of String(text).split('\n')) {
    const m = /^([a-fA-F0-9]{64})[ \t]+\*?(.+?)[ \t]*$/.exec(line.trim());
    if (m && m[2].split(/[\\/]/).pop() === name) return m[1].toLowerCase();
  }
  return null;
}
ipcMain.handle('update:download', async () => {
  if (!updateState.available || !updateState.url) return updateState;
  updateState.downloaded = null; updateState.verified = false; updateState.error = null;
  try {
    const name = updateState.file || 'EON-update' + (path.extname(new URL(updateState.url).pathname) || '');
    const r = await fetch(updateState.url);
    if (!r.ok) throw new Error('download answered ' + r.status);
    const bytes = Buffer.from(await r.arrayBuffer());
    if (!updateState.sha256) throw new Error('checksum_missing');
    const ck = await fetch(updateState.sha256);
    if (!ck.ok) throw new Error('checksum_unavailable');
    const want = sha256Entry(await ck.text(), name);
    if (!want) throw new Error('checksum_missing_entry');
    const got = crypto.createHash('sha256').update(bytes).digest('hex');
    if (got !== want) {
      logUpdate('download-failed', { file: name, sha256Want: want, sha256Got: got, error: 'checksum_mismatch' });
      throw new Error('checksum_mismatch');
    }
    const dest = path.join(app.getPath('temp'), name);
    fs.writeFileSync(dest, bytes);
    updateState.downloaded = dest;
    updateState.verified = true;
    logUpdate('download', { file: name, bytes: bytes.length, sha256Want: want, sha256Got: got, verified: true });
  } catch (e) {
    updateState.error = String((e && e.message) || e);
    if (updateState.error !== 'checksum_mismatch') logUpdate('download-failed', { file: updateState.file, error: updateState.error });
  }
  if (win && !win.isDestroyed()) win.webContents.send('update:state', updateState);
  return updateState;
});
ipcMain.handle('update:install', () => {
  if (!updateState.downloaded || !updateState.verified) return updateState;
  // Hand the verified file to the OS and answer straight away: a desktop handler can take its time
  // to launch, and the card must not sit waiting on it. openPath answers with an error string
  // instead of throwing, so a failed handoff still becomes visible once it is known.
  logUpdate('handoff', { file: updateState.downloaded, latest: updateState.latest });
  Promise.resolve(shell.openPath(updateState.downloaded)).then((why) => {
    if (!why) return;
    updateState.error = 'open_failed: ' + why;
    if (win && !win.isDestroyed()) win.webContents.send('update:state', updateState);
  }).catch(() => {});
  return updateState;
});

function create() {
  win = new BrowserWindow({ width: 1280, height: 820, minWidth: 420, minHeight: 600, backgroundColor: '#030c1b', title: 'EON', ...(process.platform === 'darwin' ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: 11 } } : { frame: false }), icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: false, nodeIntegration: false, sandbox: false,
      // the product version, so the in-app update card compares like with like and not the web build counter
      additionalArguments: ['--eon-product-version=' + app.getVersion()] } });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  setTimeout(() => { checkUpdate().catch(() => {}); }, 3500);
  // Never navigate away from the bundled app; links go to the system browser.
  win.webContents.on('will-navigate', (e, u) => { if (!u.startsWith('file://')) { e.preventDefault(); if (/^https:/.test(u)) shell.openExternal(u); } });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.on('maximize', () => win.webContents.send('win:state', true)); win.on('unmaximize', () => win.webContents.send('win:state', false));
  win.on('close', () => { if (dirty) { clearTimeout(dirty); flush(); } });
}
function menu() {
  const send = c => () => win && win.webContents.executeJavaScript(c);
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'EON', submenu: [
      { label: 'New entity', accelerator: 'CmdOrCtrl+N', click: send("location.hash='#/new'") },
      { label: 'All entities', accelerator: 'CmdOrCtrl+E', click: send("location.hash='#/entities'") },
      { label: 'Marketplace', click: send("location.hash='#/market'") },
      { type: 'separator' },
      { label: 'Export backup...', click: send('window.eonDesktopExport&&window.eonDesktopExport()') },
      { label: 'Import backup...', click: send('window.eonDesktopImport&&window.eonDesktopImport()') },
      { label: 'Open data folder', click: () => shell.openPath(app.getPath('userData')) },
      { type: 'separator' }, { role: 'quit' }] },
    { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' }]));
}
// A sign-in code arriving through the app's scheme (OS deep link, or a second launch with the URL
// as an argument on Windows and Linux) is handed to the renderer, which finishes the exchange.
function deliverAuthCode(u) {
  const code = codeFromAuthUrl(u);
  if (!code) return false;
  if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); win.webContents.send('auth:code', code); }
  return true;
}
const urlIn = argv => (Array.isArray(argv) ? argv.find(a => /^(aethoneon|eon):\/\//i.test(String(a))) : undefined);
app.on('open-url', (e, u) => { e.preventDefault(); deliverAuthCode(u); });

const lock = app.requestSingleInstanceLock();
if (!lock) app.quit(); else {
  app.on('second-instance', (ev, argv) => { deliverAuthCode(urlIn(argv)); if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    logUpdate('start', { packaged: app.isPackaged, platform: process.platform });
    if (app.isPackaged) { for (const s of AUTH_SCHEMES) { try { app.setAsDefaultProtocolClient(s); } catch (e) {} } }
    load(); menu(); create();
    const cold = urlIn(process.argv); if (cold) setTimeout(() => deliverAuthCode(cold), 800);
    if (process.platform === 'darwin' && app.dock) { try { app.dock.setIcon(nativeImage.createFromPath(path.join(__dirname, 'icon.png'))); } catch (e) {} }
    try { tray = new Tray((() => { const i = nativeImage.createFromPath(path.join(__dirname, 'tray.png')); i.addRepresentation({ scaleFactor: 2, buffer: fs.readFileSync(path.join(__dirname, 'tray@2x.png')) }); return i; })()); tray.setToolTip('EON'); tray.on('click', () => { win.show(); win.focus(); }); } catch (e) {}
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) create(); });
}
