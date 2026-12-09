'use strict';
// contextIsolation is off so the bundled app can use these directly. Only our own bundled file:// page ever loads.
const { ipcRenderer } = require('electron');
const cache = ipcRenderer.sendSync('store:all') || {};
const ls = {
  getItem: k => (k in cache ? cache[k] : null),
  setItem: (k, v) => { cache[k] = String(v); ipcRenderer.send('store:set', k, cache[k]); },
  removeItem: k => { delete cache[k]; ipcRenderer.send('store:del', k); },
  clear: () => { Object.keys(cache).forEach(k => ls.removeItem(k)); },
  key: i => Object.keys(cache)[i] || null,
  get length() { return Object.keys(cache).length; }
};
// one-time carry over if an old file:// localStorage exists
try { const real = window.localStorage; if (real && real.length && !Object.keys(cache).length) { for (let i = 0; i < real.length; i++) { const k = real.key(i); ls.setItem(k, real.getItem(k)); } } } catch (e) {}
Object.defineProperty(window, 'localStorage', { value: ls, configurable: true });
const nativeFetch = window.fetch.bind(window);
window.fetch = (u, o) => {
  if (typeof u === 'string' && u.startsWith('/api/')) {
    o = o || {};
    return ipcRenderer.invoke('api', u, o.method || 'GET', o.headers || {}, o.body || '').then(r => {
      if (!r.status) throw new TypeError('offline');
      return new Response(r.text, { status: r.status, headers: { 'content-type': 'application/json' } });
    });
  }
  return nativeFetch(u, o);
};
window.aethonDesktop = {
  openSettings: id => ipcRenderer.send('perm:settings', id),
  permStatus: () => ipcRenderer.invoke('perm:status'),
  permRequest: id => ipcRenderer.invoke('perm:request', id),
  fetch: (url, method, auth, body) => ipcRenderer.invoke('auth:fetch', url, method, auth, body),
  beginAuth: () => ipcRenderer.invoke('auth:begin'),
  info: () => ipcRenderer.invoke('app:info')
};
window.eonDesktopExport = async () => {
  const data = { app: 'EON', format: 1, exported: new Date().toISOString(), entities: cache.eon_v1 ? JSON.parse(cache.eon_v1) : {}, keys: cache.eon_keys_v1 ? JSON.parse(cache.eon_keys_v1) : {} };
  const ok = await ipcRenderer.invoke('file:export', JSON.stringify(data), 'eon-backup-' + new Date().toISOString().slice(0, 10) + '.json');
  if (ok) alert('Backup saved. It contains your entity keys: keep it private.');
};
window.eonDesktopImport = async () => {
  const t = await ipcRenderer.invoke('file:import'); if (!t) return;
  try {
    const d = JSON.parse(t); if (d.app !== 'EON' || !d.entities || !d.entities.entities) throw 0;
    if (!confirm('Replace the entities on this computer with the backup?')) return;
    ls.setItem('eon_v1', JSON.stringify(d.entities)); ls.setItem('eon_keys_v1', JSON.stringify(d.keys || {})); location.reload();
  } catch (e) { alert('That file is not an EON backup.'); }
};

// Custom title bar (the window is frameless): drag area, minimize, maximize, close.
window.addEventListener('DOMContentLoaded', () => {
  const st = document.createElement('style');
  st.textContent = `#eonTb{position:fixed;top:0;left:0;right:0;height:34px;z-index:2147483600;display:flex;align-items:center;background:#030c1b;border-bottom:1px solid rgba(125,225,245,.18);-webkit-app-region:drag;user-select:none;font:300 11px "Helvetica Neue","Segoe UI",sans-serif;letter-spacing:.4em;color:#eaf9ff}
#eonTb .t{flex:1;padding:0 14px;display:flex;align-items:center;gap:10px}#eonTb img{width:16px;height:16px}#eonTb small{letter-spacing:.2em;color:#8fb3c4;font-size:9px}
#eonTb button{-webkit-app-region:no-drag;width:46px;height:34px;border:0;background:transparent;color:#eaf9ff;cursor:pointer;font-size:13px;font-family:inherit;letter-spacing:0;border-radius:0}
#eonTb button:hover{background:rgba(125,225,245,.16)}#eonTb button.x:hover{background:#e11d48}
html{padding-top:34px}body{min-height:calc(100vh - 34px)!important}@media(min-width:1000px){.nav{top:34px!important;height:calc(100vh - 34px)!important}}`;
  document.head.appendChild(st);
  const tb = document.createElement('div'); tb.id = 'eonTb';
  tb.innerHTML = '<div class="t"><img src="icon-192.png" alt=""><span>EON</span><small>BY AETHON</small></div><button id="tbm" title="Minimize">&#8211;</button><button id="tbx" title="Maximize">&#9633;</button><button class="x" id="tbc" title="Close">&#10005;</button>';
  document.body.appendChild(tb);
  document.getElementById('tbm').onclick = () => ipcRenderer.send('win:cmd', 'min');
  document.getElementById('tbx').onclick = () => ipcRenderer.send('win:cmd', 'max');
  document.getElementById('tbc').onclick = () => ipcRenderer.send('win:cmd', 'close');
  tb.ondblclick = e => { if (e.target === tb || e.target.closest('.t')) ipcRenderer.send('win:cmd', 'max'); };
});
