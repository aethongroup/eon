/* Fragment count: how many values in a locale keep an English word from the key inside otherwise translated
 * text. This is a measurement, not a gate. The gate is the audit agent's fragment rule; this number exists so a
 * repair can be shown to have moved, and so the before-value is on the record instead of in a message.
 *
 *   node tools/i18n-fragment-count.mjs                 # every locale in web/public/i18n
 *   node tools/i18n-fragment-count.mjs --dir /tmp/packs/eon   # a tarball that is not installed yet
 *   node tools/i18n-fragment-count.mjs --baseline      # write the numbers to tools/i18n-fragment-baseline.json
 *
 * Legitimate Latin tokens (product and protocol names, units, single letters) are not counted: the point is the
 * sentence that is half translated, not the acronym that has to stay Latin.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const argv = process.argv.slice(2);
const argOf = (n, d) => { const i = argv.indexOf(n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const dir = argOf('--dir', path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'web', 'public', 'i18n'));
const KEEP = new Set(['EON', 'EONP', 'DATUM', 'API', 'JSON', 'HTTPS', 'Ed25519', 'P-256', 'ACTIVE', 'IDLE', 'LIVE', 'JWK', 'AI', 'RSS', 'URL', 'UTC', 'OK']);

const load = f => {
  const c = { window: {} };
  vm.createContext(c);
  vm.runInContext(fs.readFileSync(f, 'utf8'), c);
  const k = Object.keys(c.window.EONTR || {})[0];
  return { code: k, tr: c.window.EONTR[k] };
};

const counts = {};
const worst = {};
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.js') && f !== 'index.js').sort()) {
  const { code, tr } = load(path.join(dir, f));
  let n = 0; const examples = [];
  for (const k of Object.keys(tr)) {
    const v = String(tr[k]);
    if (v === k) continue;                                   // an English value is a hole, not a fragment
    const words = k.split(/[^A-Za-z]+/).filter(w => w.length > 3 && /^[A-Za-z]+$/.test(w) && !KEEP.has(w.toUpperCase()));
    const kept = words.filter(w => new RegExp('\\b' + w + '\\b', 'i').test(v));
    if (kept.length) { n++; if (examples.length < 3) examples.push(k.slice(0, 40) + ' -> ' + v.slice(0, 60)); }
  }
  counts[code] = n;
  worst[code] = examples;
}
const total = Object.values(counts).reduce((a, c) => a + c, 0);
if (argv.includes('--baseline')) {
  const out = path.join(path.dirname(new URL(import.meta.url).pathname), 'i18n-fragment-baseline.json');
  fs.writeFileSync(out, JSON.stringify({ taken: new Date().toISOString().slice(0, 10), dir, counts }, null, 1) + '\n');
  console.log('baseline written: ' + out);
}
const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1]);
console.log('locales: ' + ranked.length + ', values with an English word inside: ' + total);
for (const [c, n] of ranked.slice(0, 12)) console.log('  ' + c + ': ' + n + (worst[c][0] ? '   e.g. ' + worst[c][0] : ''));
