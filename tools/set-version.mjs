#!/usr/bin/env node
/* One release number, one place. Reads VERSION.json and writes every copy of the number in the tree.
   Run it to bump a release; run tests/version-single-source-regression.mjs to prove nothing drifted. */
import { readFileSync, writeFileSync } from 'node:fs';
import { readFloor } from './version-floor.mjs';
const root = new URL('../', import.meta.url).pathname;
const { product, build, versionCode } = JSON.parse(readFileSync(root + 'VERSION.json', 'utf8'));
/* Android's versionCode must be monotonic and above everything already published: major*10000 +
   minor*100 + patch. Stripping the dots (1.12.7 -> 1127) lands BELOW codes already installed, and the
   phone then refuses the update with "App not installed". */
const [maj, min, pat] = product.split('.').map(Number);
/* versionCode may be raised on its own in VERSION.json when a build has to install over an already
   published one while versionName stays put. Without an override the number is derived from product. */
const code = Number(versionCode) || (maj * 10000 + min * 100 + pat);
/* One floor per package, read out of the file the publisher writes. Number(file.trim()) read a bare
   number and became NaN once the file held a line per package, and a NaN floor compares false to
   everything - a guard that passes by not running. readFloor names the package and stops when its
   line is missing instead of borrowing another product's number. */
const { code: floor, why: floorWhy } = readFloor(root + 'tools/published-versioncode.txt');
if (!(code > floor)) { console.error(`versionCode ${code} is not greater than ${floor} (${floorWhy}); Android would refuse the install`); process.exit(1); }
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
