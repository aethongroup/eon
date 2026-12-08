#!/usr/bin/env node
/* Does the app the user can install carry everything the site carries?

   The phone build is a wrapper around a bundled copy of the web payload, so parity is not a porting
   question: it is whether the APK was rebuilt after the last web change. This compares the payload
   inside the shipped APK with the live build and fails when a feature marker exists on one side and
   not the other. The markers are found by diffing the two files, never from a list kept by hand,
   because a hand-kept list rots exactly the way the app does.

   node tools/parity-check.mjs [--apk path.apk | --apk-url url] [--live https://aethon-eon.pages.dev]
*/
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const flag = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const live = flag('live', 'https://aethon-eon.pages.dev').replace(/\/$/, '');
let apk = flag('apk', null);
const apkUrl = flag('apk-url', null);

if (!apk && apkUrl) {
  const out = join(mkdtempSync(join(tmpdir(), 'eon-apk-')), 'app.apk');
  execFileSync('curl', ['-sSL', apkUrl, '-o', out], { stdio: 'inherit' });
  apk = out;
}
if (!apk || !existsSync(apk)) { console.error('need --apk <file> or --apk-url <url>'); process.exit(2); }

const dir = mkdtempSync(join(tmpdir(), 'eon-payload-'));
execFileSync('unzip', ['-o', '-q', apk, 'assets/public/*', '-d', dir]);
const payload = join(dir, 'assets/public');
if (!existsSync(join(payload, 'eon.js'))) { console.error('no eon.js inside the APK payload'); process.exit(2); }

const app = readFileSync(join(payload, 'eon.js'), 'utf8');
const res = await fetch(live + '/eon.js?parity=' + Date.now(), { headers: { 'cache-control': 'no-cache' } });
if (!res.ok) { console.error('live eon.js answered ' + res.status); process.exit(2); }
const web = await res.text();

const stamp = (s) => ({ build: (s.match(/var VER='([^']+)'/) || [])[1] || '?', product: (s.match(/var PRODUCT='([^']+)'/) || [])[1] || '?' });
/* A marker is a named function: declared, or assigned to a name. Minified locals are short and get
   renamed between builds, so counting variables produced 60 lines of noise and buried the real ones;
   a named function survives minification and is exactly what a screen or a behaviour is built from. */
const markers = (s) => {
  const out = new Set();
  for (const m of s.matchAll(/\bfunction\s+([A-Za-z_$][\w$]{2,})\s*\(/g)) out.add(m[1]);
  for (const m of s.matchAll(/([A-Za-z_$][\w$]{2,})\s*=\s*function\s*\(/g)) out.add(m[1]);
  return out;
};
const A = markers(app), W = markers(web);
const onlyApp = [...A].filter((x) => !W.has(x)).sort();
const onlyWeb = [...W].filter((x) => !A.has(x)).sort();
const sa = stamp(app), sw = stamp(web);
const locales = (d) => (existsSync(d) ? readdirSync(d).length : 0);

console.log(`shipped APK payload : build ${sa.build}, product ${sa.product}, ${locales(join(payload, 'i18n'))} locale files`);
console.log(`live site           : build ${sw.build}, product ${sw.product}`);
console.log(`markers             : ${A.size} in the APK, ${W.size} live`);
if (onlyWeb.length) console.log(`\non the site, not in the app (${onlyWeb.length}):\n  ${onlyWeb.join(', ')}`);
if (onlyApp.length) console.log(`\nin the app, not on the site (${onlyApp.length}):\n  ${onlyApp.join(', ')}`);

const drifted = sa.build !== sw.build || onlyWeb.length > 0 || onlyApp.length > 0;
if (drifted) {
  console.log('\nDRIFT: the installable app does not carry what the site carries. Rebuild the APK from the current payload.');
  process.exit(1);
}
console.log('\nIN PARITY: the shipped app carries the live build.');
