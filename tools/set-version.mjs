#!/usr/bin/env node
/* One release number, one place. Reads VERSION.json and writes every copy of the number in the tree.
   Run it to bump a release; run tests/version-single-source-regression.mjs to prove nothing drifted. */
import { readFileSync, writeFileSync } from 'node:fs';
import { readFloor, floorPath } from './version-floor.mjs';
const root = new URL('../', import.meta.url).pathname;
const { product, build, versionCode } = JSON.parse(readFileSync(root + 'VERSION.json', 'utf8'));
/* Android's versionCode must be monotonic and above everything already published: major*10000 +
   minor*100 + patch. Stripping the dots (1.12.7 -> 1127) lands BELOW codes already installed, and the
   phone then refuses the update with "App not installed". */
const [maj, min, pat] = product.split('.').map(Number);
/* versionCode may be raised on its own in VERSION.json when a build has to install over an already
   published one while versionName stays put. Without an override the number is derived from product.
   BUT AN OVERRIDE MAY NOT HOLD THE CODE BACK WHEN THE RELEASE NUMBER MOVED. Measured 2026-12-27 on EON:
   derive-build stepped the release number 1.12.36 -> 1.12.37 (the content had moved and the label had
   not), then this file read versionCode 11236 out of VERSION.json, kept it because an override was
   present, and refused with "versionCode 11236 is not greater than 11236 (the floor recorded for
   com.aethon.eon)". The two sentences contradicted each other: 1.12.37 derives 11237, which clears the
   floor. The override exists to raise the code above the derivation, never to pin it below. So the code
   is the larger of the two, and a release bump therefore carries its code bump. */
const derived = maj * 10000 + min * 100 + pat;
const code = Math.max(Number(versionCode) || 0, derived);
/* One floor, in one file, written by one thing: aethon-desktop's publish step. This tree used to keep a
   second copy, which went stale in the direction that lets things through (11208 against a real 11216),
   so it keeps none and reads aethon-desktop's. A floor that cannot be read stops the bump instead of
   becoming a number the guard compares against nothing. */
const { code: floor, why: floorWhy } = readFloor(floorPath());
if (!(code > floor)) { console.error(`versionCode ${code} is not greater than ${floor} (${floorWhy}); Android would refuse the install`); process.exit(1); }
/* THE SOURCE OF THE NUMBER IS A COPY TOO. VERSION.json is where the override was read from, and it kept
   the old code after a bump, so the next run would read the stale number again. It is written here for the
   same reason every other copy is. */
if (Number(versionCode) !== code) {
  writeFileSync(root + 'VERSION.json', JSON.stringify({ ...JSON.parse(readFileSync(root + 'VERSION.json', 'utf8')), versionCode: code }, null, 2) + '\n');
  console.log('wrote VERSION.json (versionCode ' + (Number(versionCode) || 0) + ' -> ' + code + ')');
}
const edits = [
  ['web/functions/api/version.js', [[/export const PRODUCT = '[^']+';/, `export const PRODUCT = '${product}';`], [/export const VERSION = '[^']+';/, `export const VERSION = '${build}';`]]],
  ['web/functions/api/health.js', [[/export const PRODUCT = '[^']+';/, `export const PRODUCT = '${product}';`], [/export const VERSION = '[^']+';/, `export const VERSION = '${build}';`], [/version: '[0-9.]+'/, `version: '${product}'`]]],
  ['web/public/eon.js', [[/var VER='[^']+';/, `var VER='${build}';`], [/var RELEASE='[^']*';/, `var RELEASE='${product}';`]]],
  ['desktop/package.json', [[/"version": "[^"]+"/, `"version": "${product}"`]]],
  ['android/package.json', [[/"version": "[^"]+"/, `"version": "${product}"`]]],
  ['android/android/app/build.gradle', [[/versionName "[^"]+"/, `versionName "${product}"`], [/versionCode \d+/, `versionCode ${code}`]]]
];
for (const [file, subs] of edits) {
  let s = readFileSync(root + file, 'utf8');
  for (const [re, to] of subs) {
    if (!re.test(s)) { console.error(`no match in ${file}: ${re}`); process.exit(1); }
    s = s.replace(re, to);
  }
  writeFileSync(root + file, s);
  console.log('wrote', file);
}
console.log(`product ${product}, build ${build}, versionCode ${code} (floor ${floor})`);
