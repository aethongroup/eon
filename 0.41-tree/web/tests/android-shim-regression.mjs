import assert from 'node:assert/strict';
import fs from 'node:fs'; import vm from 'node:vm';
const code = fs.readFileSync(new URL('../../android/www/native-shim.js', import.meta.url), 'utf8');
function boot(plugins) {
  const timers = []; const fetched = []; const listeners = {}; const removed = []; let closed = 0, opened = null;
  const mk = () => ({ App: plugins.noApp ? undefined : { addListener: (n, f) => { listeners[n] = f; return Promise.resolve({ remove: () => removed.push(n) }); } },
    Browser: plugins.noBrowser ? undefined : { addListener: (n, f) => { listeners[n] = f; return Promise.resolve({ remove: () => removed.push(n) }); }, close: () => { closed++; }, open: (o) => { opened = o; } } });
  const win = { Capacitor: { Plugins: mk() }, fetch: (u, o) => { fetched.push(u); return Promise.resolve(); } };
  const sandbox = { window: win, setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearTimeout: () => {}, encodeURIComponent, Promise };
  vm.runInNewContext(code, sandbox);
  return { win, timers, fetched, listeners, removed, get closed() { return closed; }, get opened() { return opened; } };
}
const flush = () => new Promise(r => setImmediate(r));
// API calls are redirected to the EON server; everything else is untouched.
let t = boot({}); await t.win.fetch('/api/think'); await t.win.fetch('https://example.com/x'); await t.win.fetch('i18n/fr.js');
assert.deepEqual(t.fetched, ['https://aethon-eon.pages.dev/api/think', 'https://example.com/x', 'i18n/fr.js']);
// Missing plugins: no hang, just null.
assert.equal(await boot({ noApp: true }).win.aethonDesktop.beginAuth(), null);
// A valid 64-hex code resolves, closes the browser and releases every listener.
t = boot({}); let p = t.win.aethonDesktop.beginAuth(); assert.match(t.opened.url, /^https:\/\/aethongroup\.pages\.dev\/\?return=eon%3A%2F%2Fauth$/);
t.listeners.appUrlOpen({ url: 'eon://auth?code=' + 'a'.repeat(63) }); // too short: ignored
t.listeners.appUrlOpen({ url: 'eon://auth?code=' + 'ab12'.repeat(16) });
assert.equal(await p, 'ab12'.repeat(16)); await flush();
assert.equal(t.closed, 1); assert.deepEqual(t.removed.sort(), ['appUrlOpen', 'browserFinished']);
// Closing the browser without signing in resolves null (after the grace period) instead of hanging forever.
t = boot({}); p = t.win.aethonDesktop.beginAuth(); t.listeners.browserFinished();
const grace = t.timers.find(x => x.ms === 1500); assert.ok(grace, 'grace period before giving up'); grace.f();
assert.equal(await p, null); await flush(); assert.deepEqual(t.removed.sort(), ['appUrlOpen', 'browserFinished']);
// ...but a deep link that arrives during the grace period still wins.
t = boot({}); p = t.win.aethonDesktop.beginAuth(); t.listeners.browserFinished(); t.listeners.appUrlOpen({ url: 'eon://auth?code=' + 'cd34'.repeat(16) }); t.timers.find(x => x.ms === 1500).f();
assert.equal(await p, 'cd34'.repeat(16));
// An abandoned attempt times out after 5 minutes.
t = boot({}); p = t.win.aethonDesktop.beginAuth(); const to = t.timers.find(x => x.ms === 300000); assert.ok(to); to.f(); assert.equal(await p, null); assert.equal(t.closed, 1);
console.log('android shim regression: 14 assertions passed');
