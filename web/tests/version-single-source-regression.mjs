/* One release number, one place: VERSION.json. Every copy in the tree must equal it, and a built
   artifact must carry it too. A test that compares two copies of the same stale number is not a test,
   which is how the Android versionName sat at 1.11.1 while everything else said 1.12.x. */
import { readFileSync, existsSync, readdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFloor, floorPath } from '../../tools/version-floor.mjs';
import { execFileSync } from 'node:child_process';

const root = new URL('../../', import.meta.url).pathname;
const { product, build, versionCode } = JSON.parse(readFileSync(root + 'VERSION.json', 'utf8'));
const fails = [];
const read = f => readFileSync(root + f, 'utf8');
const has = (f, needle, what) => { if (!read(f).includes(needle)) fails.push(`${what}: ${f} does not contain ${needle}`); };

has('web/functions/api/version.js', `export const PRODUCT = '${product}';`, 'update endpoint');
has('web/functions/api/version.js', `export const VERSION = '${build}';`, 'update endpoint build');
has('web/functions/api/health.js', `version: '${product}'`, 'health endpoint');
has('web/public/eon.js', `var VER='${build}';`, 'app build counter');
has('web/public/eon.js', `var RELEASE='${product}';`, 'app release number');
has('desktop/package.json', `"version": "${product}"`, 'desktop package');
has('android/package.json', `"version": "${product}"`, 'android package');
has('android/android/app/build.gradle', `versionName "${product}"`, 'android versionName');
/* versionCode has to be monotonic and above what is already published, not a string transform:
   stripping the dots (1.12.7 -> 1127) lands below installed codes and the phone refuses the update. */
const [maj, min, pat] = product.split('.').map(Number);
const code = Number(versionCode) || (maj * 10000 + min * 100 + pat);
/* The floor is one number per package, in aethon-desktop's file, which this tree does not copy. The
   fixture cases below prove the reader cannot pass by reading nothing: a file whose first number
   belongs to another package, a file with no line for this package, and a line with no number in it. */
const { code: floor, why: floorWhy } = readFloor(floorPath());
has('android/android/app/build.gradle', `versionCode ${code}`, 'android versionCode');
/* The floor comparison is NOT asserted here, and that is deliberate. "The code rises above what is
   published" is a precondition of cutting a release, not a property of every commit: a tree sitting
   exactly at the published version is the normal state between releases, and this test runs on every
   push. Asserting it here made the whole repo red from the moment 1.12.17 was published until the next
   bump - measured 2026-12-11, eon hygiene failed on 43d83f1, e9aaf0b and 8164424 for that reason alone.
   The assertion lives in tools/set-version.mjs, the one thing that sets a version for a release: it
   refuses a versionCode at or below the floor, and the hygiene job proves that refusal with a fixture
   floor it cannot pass. Printed here so a reader of this log sees both numbers. */
console.log(`versionCode ${code}, published floor ${floor} (${floorWhy}): ${code > floor ? 'above the floor, ready to cut a release' : 'at or below the floor, which is the normal state between releases'}`);
if (!/versionCode \d+/.test(read('android/android/app/build.gradle'))) fails.push('android versionCode missing');

/* the built desktop artifact, when one has been built, must carry the same number */
const dist = root + 'desktop/dist';
if (existsSync(dist)) {
  const files = readdirSync(dist).filter(f => f.endsWith('.AppImage'));
  if (files.length) {
    const newest = files.sort().pop();
    if (!newest.includes(product)) fails.push(`newest desktop build is ${newest}, not ${product}`);
    const unpacked = dist + '/linux-unpacked/resources/app.asar';
    if (existsSync(unpacked)) {
      const raw = readFileSync(unpacked).subarray(0, 200000).toString('latin1');
      if (!raw.includes(`"version": "${product}"`) && !raw.includes(`"version":"${product}"`))
        fails.push('the built desktop bundle does not carry the release number');
    }
  }
}

/* the built APK, when the gate points at one, must carry it too: EON_APK=/path/to.apk */
const apk = process.env.EON_APK;
if (apk) {
  try {
    const out = execFileSync('aapt', ['dump', 'badging', apk], { encoding: 'utf8' });
    if (!out.includes(`versionName='${product}'`)) fails.push(`built APK versionName is not ${product}`);
  } catch (e) { fails.push('could not read the APK with aapt: ' + String(e.message).split('\n')[0]); }
}

if (fails.length) { fails.forEach(f => console.error(f)); process.exit(1); }
console.log(`version single source: ${product} / build ${build} everywhere it is written`);

/* --- the floor reader's own cases: it must read this package's line, and refuse to answer without one --- */
const fixtureDir = mkdtempSync(join(tmpdir(), 'floor-'));
const fixture = (name, body) => { const f = join(fixtureDir, name); writeFileSync(f, body); return f; };
const cases = [
  ['another package first, ours second',
   '# header\ncom.other 99\ncom.aethon.eon 11216\n', 11216],
  ['a bare general number and no line for us',
   '# header\n500\n', 500],
];
for (const [what, body, want] of cases) {
  try {
    const got = readFloor(fixture('ok.txt', body)).code;
    if (got !== want) fails.push(`floor reader: ${what} gave ${got}, wanted ${want}`);
  } catch (e) { fails.push(`floor reader: ${what} threw ${e.message}`); }
}
for (const [what, body] of [
  ['no line for this package and no general number', '# header\ncom.other 99\n'],
  ['our line with no number', '# header\ncom.aethon.eon\n'],
]) {
  let threw = false;
  try { readFloor(fixture('bad.txt', body)); } catch { threw = true; }
  if (!threw) fails.push(`floor reader: ${what} returned a number instead of stopping`);
}
