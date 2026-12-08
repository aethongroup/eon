/* One release number, one place: VERSION.json. Every copy in the tree must equal it, and a built
   artifact must carry it too. A test that compares two copies of the same stale number is not a test,
   which is how the Android versionName sat at 1.11.1 while everything else said 1.12.x. */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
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
has('web/public/eon.js', `var PRODUCT='${product}';`, 'app release number');
has('desktop/package.json', `"version": "${product}"`, 'desktop package');
has('android/package.json', `"version": "${product}"`, 'android package');
has('android/android/app/build.gradle', `versionName "${product}"`, 'android versionName');
/* versionCode has to be monotonic and above what is already published, not a string transform:
   stripping the dots (1.12.7 -> 1127) lands below installed codes and the phone refuses the update. */
const [maj, min, pat] = product.split('.').map(Number);
const code = Number(versionCode) || (maj * 10000 + min * 100 + pat);
const floor = Number(readFileSync(root + 'tools/published-versioncode.txt', 'utf8').trim());
has('android/android/app/build.gradle', `versionCode ${code}`, 'android versionCode');
if (!(code > floor)) fails.push(`versionCode ${code} is not greater than the last published ${floor}`);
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
