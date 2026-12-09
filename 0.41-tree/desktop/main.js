'use strict';
const { app, BrowserWindow, Menu, Tray, ipcMain, dialog, safeStorage, shell, nativeImage, systemPreferences, session, Notification } = require('electron');
const path = require('path'), fs = require('fs');
const { isAllowedApiPath } = require('./api-paths');
const API_BASE = 'https://aethon-eon.pages.dev';       // server features only (think, sync, market, keys)
const AUTH_BASE = 'https://aethongroup.pages.dev';      // shared AETHON sign-in
const SECRET = /^(eon_keys_v1|aethon_auth_v1)$/;         // encrypted at rest with the OS keystore
let win, tray, store = {}, file, dirty = null;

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
  if (!url.startsWith(AUTH_BASE + '/api/auth/')) return { status: 400, text: '{}' };
  try {
    const h = {}; if (body) h['content-type'] = 'application/json'; if (auth) h.authorization = 'Bearer ' + auth;
    const r = await fetch(url, { method, headers: h, body: body || undefined, signal: AbortSignal.timeout(20000) });
    return { status: r.status, text: await r.text() };
  } catch (e) { return { status: 0, text: '{}' }; }
});
ipcMain.handle('auth:begin', () => new Promise(res => {
  const ret = 'eon://auth';
  const w = new BrowserWindow({ width: 460, height: 640, parent: win, modal: true, autoHideMenuBar: true, webPreferences: { sandbox: true } });
  let done = false;
  const grab = (e, u) => { if (u.startsWith(ret)) { if (e) e.preventDefault(); let c = null; try { c = new URL(u).searchParams.get('code'); } catch (x) {} done = true; res(c); w.close(); } };
  w.webContents.on('will-redirect', grab); w.webContents.on('will-navigate', grab);
  w.on('closed', () => { if (!done) res(null); });
  w.loadURL(AUTH_BASE + '/?return=' + encodeURIComponent(ret));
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
ipcMain.handle('app:info', () => ({ version: app.getVersion(), platform: process.platform, dataDir: app.getPath('userData') }));

function create() {
  win = new BrowserWindow({ width: 1280, height: 820, minWidth: 420, minHeight: 600, backgroundColor: '#030c1b', title: 'EON', frame: false, titleBarStyle: 'hidden', icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: false, nodeIntegration: false, sandbox: false } });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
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
const lock = app.requestSingleInstanceLock();
if (!lock) app.quit(); else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    load(); menu(); create();
    if (process.platform === 'darwin' && app.dock) { try { app.dock.setIcon(nativeImage.createFromPath(path.join(__dirname, 'icon.png'))); } catch (e) {} }
    try { tray = new Tray((() => { const i = nativeImage.createFromPath(path.join(__dirname, 'tray.png')); i.addRepresentation({ scaleFactor: 2, buffer: fs.readFileSync(path.join(__dirname, 'tray@2x.png')) }); return i; })()); tray.setToolTip('EON'); tray.on('click', () => { win.show(); win.focus(); }); } catch (e) {}
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) create(); });
}
