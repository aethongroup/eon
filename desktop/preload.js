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
// the packaged product version (1.12.6), passed in at window creation: the web build counter (0.77)
// is not a version and must never be compared against a release number
let productVersion = '';
try {
  const a = (process.argv || []).find(x => String(x).startsWith('--eon-product-version='));
  if (a) productVersion = String(a).split('=')[1] || '';
} catch (e) {}
window.aethonDesktop = {
  appVersion: productVersion,
  openSettings: id => ipcRenderer.send('perm:settings', id),
  openExternal: u => ipcRenderer.invoke('app:open', u),
  permStatus: () => ipcRenderer.invoke('perm:status'),
  permRequest: id => ipcRenderer.invoke('perm:request', id),
  fetch: (url, method, auth, body) => ipcRenderer.invoke('auth:fetch', url, method, auth, body),
  beginAuth: () => ipcRenderer.invoke('auth:begin'),
  onCode: cb => { ipcRenderer.on('auth:code', (e, code) => { try { cb(code); } catch (x) {} }); },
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
  st.textContent = `#eonTb{position:fixed;top:0;left:0;right:0;height:34px;z-index:2147483600;display:flex;align-items:center;background:rgba(3,12,27,.72);-webkit-backdrop-filter:blur(16px) saturate(1.2);backdrop-filter:blur(16px) saturate(1.2);border-bottom:1px solid rgba(125,225,245,.18);-webkit-app-region:drag;user-select:none;font:300 11px "Helvetica Neue","Segoe UI",sans-serif;letter-spacing:.4em;color:#eaf9ff}
#eonTb .t{flex:1;padding:0 14px;display:flex;align-items:center;gap:10px}#eonTb img{width:16px;height:16px}#eonTb small{letter-spacing:.2em;color:#8fb3c4;font-size:9px}
#eonTb .eon-dots{display:flex;gap:8px;padding:0 6px 0 14px;-webkit-app-region:no-drag}#eonTb .eon-dots .eon-dot{width:12px;height:12px;min-width:12px;border:0;border-radius:50%;padding:0;cursor:pointer;-webkit-app-region:no-drag}
#eonTb .eon-dots .eon-dot-close{background:#ff5f57}#eonTb .eon-dots .eon-dot-min{background:#febc2e}#eonTb .eon-dots .eon-dot-max{background:#28c840}#eonTb .eon-dots .eon-dot:hover{filter:brightness(1.15)}#eonTb .eon-dots .eon-dot:focus-visible{outline:2px solid #5fe3f7;outline-offset:2px}
#eonTb.mac .t{padding-left:84px}
html{padding-top:34px}body{min-height:calc(100vh - 34px)!important}@media(min-width:1000px){.nav{top:34px!important;height:calc(100vh - 34px)!important}}`;
  document.head.appendChild(st);
  const tb = document.createElement('div'); tb.id = 'eonTb';
  const mac = process.platform === 'darwin';
  if (mac) tb.className = 'mac';
  const brand = '<div class="t"><img src="arcs-192.png" alt=""><span>EON</span><small><img class="dm" src="datum-mark-mono-light.svg" alt="" style="width:11px;height:11px;margin-right:4px;vertical-align:-1px">BY DATUM</small></div>';
  const dots = '<div class="eon-dots"><button class="eon-dot eon-dot-close" id="tbc" title="Close" aria-label="Close"></button><button class="eon-dot eon-dot-min" id="tbm" title="Minimize" aria-label="Minimize"></button><button class="eon-dot eon-dot-max" id="tbx" title="Maximize" aria-label="Maximize"></button></div>';
  // Apple does not mirror the traffic lights for right-to-left locales: red, yellow, green at the
  // top left in every language. The bar is pinned to ltr so the page direction cannot flip it.
  tb.setAttribute('dir', 'ltr');
  tb.style.direction = 'ltr';
  tb.innerHTML = mac ? brand : dots + brand;
  document.body.appendChild(tb);
  { const e = document.getElementById('tbm'); if (e) e.onclick = () => ipcRenderer.send('win:cmd', 'min'); }
  { const e = document.getElementById('tbx'); if (e) e.onclick = () => ipcRenderer.send('win:cmd', 'max'); }
  { const e = document.getElementById('tbc'); if (e) e.onclick = () => ipcRenderer.send('win:cmd', 'close'); }
  tb.ondblclick = e => { if (e.target === tb || e.target.closest('.t')) ipcRenderer.send('win:cmd', 'max'); };
});

// Desktop update bridge. The main process owns the check and the download; this asks for the state
// and shows it, so a packaged install can hear about a release after the one it shipped with.
window.eonUpdate = {
  check: () => ipcRenderer.invoke('update:check'),
  state: () => ipcRenderer.invoke('update:state'),
  download: () => ipcRenderer.invoke('update:download'),
  install: () => ipcRenderer.invoke('update:install')
};
window.addEventListener('DOMContentLoaded', () => {
  let card = null, last = null;
  // Card copy goes through the same dictionary the app uses (window.EONTR, keyed by the English
  // string), so it follows the chosen language and direction. Unknown keys fall back to English
  // until that string is translated.
  const tr = (k) => {
    try {
      const p = window.EONTR && window.EONTR[document.documentElement.lang || 'en'];
      return (p && p[k]) || k;
    } catch (e) { return k; }
  };
  const show = (st) => {
    last = st || last;
    if (!st || !st.available) { if (card) { card.remove(); card = null; } return; }
    if (!card) {
      card = document.createElement('div');
      card.id = 'eonUpd';
      card.setAttribute('role', 'status');
      card.style.cssText = 'position:fixed;z-index:2147483500;right:14px;bottom:14px;max-width:320px;padding:12px 14px;border:1px solid rgba(125,225,245,.35);border-radius:10px;background:#06121f;color:#eaf9ff;font:400 13px "Segoe UI",system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.45)';
      document.body.appendChild(card);
    }
    card.setAttribute('dir', document.documentElement.dir || 'ltr');
    const step = st.downloaded ? 'ready' : 'offer';
    card.innerHTML = '<div style="font-weight:600;margin-bottom:6px">' + tr('Update available') + '</div>' +
      '<div style="opacity:.75;margin-bottom:10px" dir="ltr">' + st.current + ' &rarr; ' + st.latest + '</div>' +
      (step === 'offer'
        ? '<button id="eonUpdGo" style="all:unset;cursor:pointer;padding:7px 12px;border-radius:8px;background:#5fe3f7;color:#03121c;font-weight:600">' + tr('Download') + '</button>'
        : '<button id="eonUpdGo" style="all:unset;cursor:pointer;padding:7px 12px;border-radius:8px;background:#5fe3f7;color:#03121c;font-weight:600">' + tr('Install and restart') + '</button>') +
      ' <button id="eonUpdNo" style="all:unset;cursor:pointer;padding:7px 10px;color:#8fb3c4">' + tr('Later') + '</button>' +
      (st.error ? '<div style="margin-top:8px;color:#ff9b9b">' + st.error + '</div>' : '');
    card.querySelector('#eonUpdNo').onclick = () => { card.remove(); card = null; };
    card.querySelector('#eonUpdGo').onclick = async () => {
      if (step === 'offer') { card.querySelector('#eonUpdGo').textContent = tr('Downloading...'); const s2 = await window.eonUpdate.download(); show(s2); }
      else { await window.eonUpdate.install(); }
    };
  };
  ipcRenderer.on('update:state', (e, st) => show(st));
  // Language switch repaints the card in the new language instead of leaving stale copy.
  window.addEventListener('eon-lang', () => { if (card && last && last.available) show(last); });
  window.__eonUpdateCard = show;
});
