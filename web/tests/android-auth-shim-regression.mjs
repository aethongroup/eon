// The Android payload has no Electron shell. Its WebView is served from https://localhost, and the
// account backend allows http://localhost but NOT https://localhost (measured 2026-12-07: OPTIONS and
// POST with Origin https://localhost return 204/401 with no access-control-allow-origin). So a plain
// fetch from the WebView is blocked by CORS even with the right URL. The shim therefore exposes the
// same {status,text} fetch bridge the desktop shell has, over CapacitorHttp (native HTTP, no CORS).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createContext, runInContext } from 'node:vm';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(dir, '..', '..');
const shimSrc = readFileSync(path.join(root, 'android', 'www', 'native-shim.js'), 'utf8');
const shipped = readFileSync(path.join(root, 'android', 'android', 'app', 'src', 'main', 'assets', 'public', 'native-shim.js'), 'utf8');
const auth = readFileSync(path.join(root, 'web', 'public', 'aethon-auth.js'), 'utf8');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

ok(shimSrc === shipped, 'the Android assets carry the same shim as android/www');

const calls = [];
const makeWindow = () => ({
  fetch: () => { throw new Error('plain fetch must not be used for auth'); },
  Capacitor: { Plugins: {
    App: { addListener() {} }, Browser: { open() {}, close() {} },
    CapacitorHttp: { request(o) { calls.push(o); return Promise.resolve({ status: 401, data: '{"ok":false,"error":"invalid_code"}' }); } }
  } }
});
const doc = { readyState: 'complete', addEventListener() {}, querySelector: () => null };
const loc = { search: '', pathname: '/', hash: '' };
const run = (win) => {
  const ctx = createContext({ window: win, document: doc, location: loc, history: { replaceState() {} }, JSON, Promise, console, String });
  runInContext(shimSrc, ctx);
  return win;
};

// 1. the bridge exists and posts to the auth API host through native HTTP
const win = run(makeWindow());
ok(typeof win.aethonDesktop.fetch === 'function', 'shim exposes a fetch bridge');
const r = await win.aethonDesktop.fetch('https://datumhq.pages.dev/api/auth/handoff/exchange', 'POST', '', JSON.stringify({ code: 'bogus' }));
ok(calls.length === 1, 'one native request was made');
ok(calls[0].url === 'https://datumhq.pages.dev/api/auth/handoff/exchange', 'native request goes to the backend host');
ok(calls[0].method === 'POST', 'method is preserved');
ok(calls[0].data && calls[0].data.code === 'bogus', 'json body is sent as data');
ok(r.status === 401 && r.text === '{"ok":false,"error":"invalid_code"}', 'status and body come back intact: ' + JSON.stringify(r));

// 2. bearer tokens travel as a header
calls.length = 0;
await win.aethonDesktop.fetch('https://datumhq.pages.dev/api/auth/me', 'GET', 'tok123', '');
ok(calls[0].headers.authorization === 'Bearer tok123', 'authorization header is set');

// 3. anything that is not the auth API host is refused without a native call
calls.length = 0;
const bad = await win.aethonDesktop.fetch('https://aethongroup.pages.dev/api/auth/me', 'GET', '', '');
ok(calls.length === 0, 'no native call for a foreign host');
ok(bad.status === 400, 'foreign host is refused');

// 4. a missing plugin fails closed instead of throwing
const bare = run({ fetch: () => {}, Capacitor: { Plugins: {} } });
const off = await bare.aethonDesktop.fetch('https://datumhq.pages.dev/api/auth/me', 'GET', '', '');
ok(off.status === 0, 'missing plugin returns offline, not an exception');

// 4b. a code that lands on the app's own origin is finished on boot
{
  const w2 = makeWindow();
  const finished = [];
  w2.AethonAuth = { finish: (c) => { finished.push(c); return Promise.resolve(true); } };
  const savedSearch = loc.search;
  loc.search = '?code=' + 'b'.repeat(64);
  run(w2);
  loc.search = savedSearch;
  ok(finished.length === 1 && finished[0] === 'b'.repeat(64), 'boot finishes a ?code= on the app origin');
}

// 5. the auth script actually prefers the bridge over plain fetch
ok(/if \(desk && desk\.fetch\) return desk\.fetch\(url, method, auth \|\| '', b\);/.test(auth), 'auth script prefers the native bridge');
ok(auth.indexOf('API = \'https://datumhq.pages.dev\'') > 0, 'auth script calls the backend host');

console.log(`${n} assertions passed`);
