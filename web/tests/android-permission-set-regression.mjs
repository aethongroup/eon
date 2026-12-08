/* EON's Android app declares exactly two permissions: INTERNET, which the WebView needs, and
   POST_NOTIFICATIONS, which the local notifications use. Camera, microphone and location were dropped on
   8 December because the app has no feature behind them and a dialog the person cannot act on is noise.
   A permission stays only while the app can use it, so the check is the search, not an opinion: every
   declared permission must have a call site, and no undeclared one may be requested. */
import { readFileSync, existsSync } from 'node:fs';
const APPROVED = ['INTERNET', 'POST_NOTIFICATIONS'];
const CALL_SITES = {
  INTERNET: [/\bfetch\(/, /navigator\.onLine/],
  POST_NOTIFICATIONS: [/function notify\(/, /Notification\.requestPermission/]
};
const fails = [];
const manifest = readFileSync(new URL('../../android/android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8');
const js = readFileSync(new URL('../public/eon.js', import.meta.url), 'utf8');
const got = [...manifest.matchAll(/<uses-permission android:name="android\.permission\.([A-Z_]+)"/g)].map(m => m[1]);
const extra = got.filter(p => !APPROVED.includes(p));
const missing = APPROVED.filter(p => !got.includes(p));
if (extra.length) fails.push(`the manifest carries permissions outside the approved six: ${extra.join(', ')}`);
if (missing.length) fails.push(`the manifest is missing approved permissions: ${missing.join(', ')}`);
if (new Set(got).size !== got.length) fails.push('a permission is declared twice in the manifest');
for (const p of APPROVED) if (!CALL_SITES[p].some(re => re.test(js))) fails.push(`${p} has no call site in public/eon.js, so it does not belong in the manifest`);
/* The Permissions screen lists device permissions the person can check. A row with no call site is a
   promise the app cannot keep, so every row must map to a permission in the approved set. */
const at = js.indexOf('var XD=[');
const xd = js.slice(at, js.indexOf('];', at) + 2);
const rows = [...xd.matchAll(/\['([a-z]+)',\[/g)].map(m => m[1]);
/* The page is shared by the browser, the desktop app and the Android shell. Camera, microphone and location
   rows are real in a browser and on the desktop, and must never be offered in the Android shell, which
   declares neither: pxRows filters by the keys the native status() reports. */
const BROWSER_ONLY = ['camera', 'mic', 'geo'];
if (!rows.length) fails.push('the permissions screen has no rows at all');
for (const r of rows) if (!BROWSER_ONLY.includes(r)) fails.push(`the permissions screen lists "${r}", which maps to no permission the app has`);
for (const p of ['CAMERA', 'RECORD_AUDIO', 'ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION']) {
  if (got.includes(p)) fails.push(`${p} is back in the manifest, but no feature in this app uses it`);
}
if (!/if\(window\.eonAndroid\)rows=rows\.filter\(function\(d\)\{return Object\.prototype\.hasOwnProperty\.call\(PX,d\[0\]\)\}\)/.test(js)) fails.push('the page offers permission rows the Android shell does not report, so it can show a button that cannot raise a dialog');
if (/Not used yet|Not used\. Android only/.test(js)) fails.push('a permissions row still says it is not used');
/* Every native copy must carry the same app, or the APK ships a different permissions screen. */
for (const copy of ['../../android/www/eon.js', '../../desktop/renderer/eon.js']) {
  const url = new URL(copy, import.meta.url);
  if (!existsSync(url)) { fails.push(`${copy} is missing`); continue; }
  if (readFileSync(url, 'utf8') !== js) fails.push(`${copy} has drifted from public/eon.js`);
}
if (fails.length) { fails.forEach(f => console.error(f)); process.exit(1); }
console.log(`android permissions: exactly ${APPROVED.length} approved, every one with a call site, ${rows.length} permission rows, native copies identical`);
