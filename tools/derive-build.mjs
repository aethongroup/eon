#!/usr/bin/env node
/* The build id is derived, not typed.
 *
 * It used to be a counter in VERSION.json ("0.91") that a version bump moved and a deploy did not, so the
 * one identity a person can read off the served page could not see the change it most needs to. It is now
 * the content fingerprint: a hash of the bytes that are served, which cannot be typed and moves whenever
 * they move. This writes that value into VERSION.json and into the literals that carry it, and then the
 * ordinary pipeline finishes the job:
 *
 *   node tools/derive-build.mjs && node tools/sync-builds.mjs && node tools/sync-builds.mjs --check
 *
 * set-version.mjs writes the same two literals from VERSION.json's build, but it also enforces the Android
 * versionCode floor, which belongs to a release bump and not to a build id. So the build literals are
 * written here, from the same value, and a check below proves they agree.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { contentFingerprint } from './sync-builds.mjs';

const root = new URL('../', import.meta.url).pathname;
const src = root + 'web/public';

const before = JSON.parse(readFileSync(root + 'VERSION.json', 'utf8'));
const fp = contentFingerprint(src);

/* The literals that carry the build id, the same ones set-version.mjs writes for the build field. health.js
   and version.js live outside the hashed tree, so writing them cannot move the id; eon.js does live inside
   it, which is why sync-builds blanks VER before hashing. */
const literals = [
  ['web/public/eon.js', /\bvar VER='[^']*';/, `var VER='${fp}';`],
  ['web/functions/api/health.js', /export const VERSION = '[^']*';/, `export const VERSION = '${fp}';`],
  ['web/functions/api/version.js', /export const VERSION = '[^']*';/, `export const VERSION = '${fp}';`],
];
for (const [file, re, to] of literals) {
  const s = readFileSync(root + file, 'utf8');
  if (!re.test(s)) { console.error(`FAIL: no build literal in ${file} matching ${re}`); process.exit(1); }
  writeFileSync(root + file, s.replace(re, to));
  console.log(`wrote ${file}`);
}

const typedBefore = before.build;
before.build = fp;
/* The note said build was "the web build counter". It is not a counter any more, and a note that still says
   so is how the next person types a number into a derived field. */
before.note = 'The one release number. tools/set-version.mjs writes every copy from this file and tests/version-single-source-regression.mjs fails the build when any copy disagrees. product = the desktop/APK line; build = the content fingerprint of the served bytes, derived by tools/derive-build.mjs and never typed; versionCode is the Android install counter and may be raised on its own when a build must install over a published one without changing versionName.';
writeFileSync(root + 'VERSION.json', JSON.stringify(before, null, 2) + '\n');
console.log(`build: ${fp} (was ${typedBefore === fp ? 'the same value' : typedBefore})`);

/* The value must not have moved because it was written: eon.js's VER is blanked from the hash for exactly
   this reason, and this is the check that it still is. */
const again = contentFingerprint(src);
if (again !== fp) {
  console.error(`FAIL: writing the id moved it, ${fp} -> ${again}; the id literal is no longer blanked from the hash`);
  process.exit(1);
}
console.log(`the id is unchanged by being written: ${again}`);
