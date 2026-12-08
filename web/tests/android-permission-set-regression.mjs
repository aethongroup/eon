/* The audit approved exactly six Android permissions for EON: INTERNET, CAMERA, RECORD_AUDIO,
   ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION, POST_NOTIFICATIONS. The tree drifted back to an older
   set twice, and each time the APK agent had to re-apply the six by hand, so the check lives here now:
   the manifest must hold exactly those six, and each one must have a call site in the app. A permission
   stays if a call site exists and goes if none does, so the check is the search, not an opinion. */
import { readFileSync, existsSync } from 'node:fs';
const APPROVED = ['INTERNET', 'CAMERA', 'RECORD_AUDIO', 'ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'POST_NOTIFICATIONS'];
const CALL_SITES = {
  INTERNET: [/\bfetch\(/, /navigator\.onLine/],
  POST_NOTIFICATIONS: [/function notify\(/, /Notification\.requestPermission/],
  CAMERA: [/getUserMedia\(/],
  RECORD_AUDIO: [/getUserMedia\(/],
  ACCESS_FINE_LOCATION: [/navigator\.geolocation/],
  ACCESS_COARSE_LOCATION: [/navigator\.geolocation/]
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
const ROW_TO_PERMISSION = { camera: 'CAMERA', mic: 'RECORD_AUDIO', geo: 'ACCESS_FINE_LOCATION' };
if (!rows.length) fails.push('the permissions screen has no rows at all');
for (const r of rows) if (!ROW_TO_PERMISSION[r]) fails.push(`the permissions screen lists "${r}", which maps to no approved permission`);
if (rows.includes('camera') !== got.includes('CAMERA')) fails.push('the camera row and the CAMERA permission disagree');
if (/Not used yet|Not used\. Android only/.test(js)) fails.push('a permissions row still says it is not used');
/* Every native copy must carry the same app, or the APK ships a different permissions screen. */
for (const copy of ['../../android/www/eon.js', '../../desktop/renderer/eon.js']) {
  const url = new URL(copy, import.meta.url);
  if (!existsSync(url)) { fails.push(`${copy} is missing`); continue; }
  if (readFileSync(url, 'utf8') !== js) fails.push(`${copy} has drifted from public/eon.js`);
}
if (fails.length) { fails.forEach(f => console.error(f)); process.exit(1); }
console.log(`android permissions: exactly ${APPROVED.length} approved, every one with a call site, ${rows.length} permission rows, native copies identical`);
