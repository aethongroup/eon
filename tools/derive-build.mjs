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
import { spawnSync } from 'node:child_process';
import { contentFingerprint, hashedFiles } from './sync-builds.mjs';

const root = new URL('../', import.meta.url).pathname;
const src = root + 'web/public';

/* WHAT THIS GUARD IS FOR, and it is not hypothetical.
   The id is a hash of what is on the disk, so a file git does not track moves it without moving the commit.
   Measured 2026-12-14: an untracked file dropped into web/public took the id from 883b9c89 to d50b9604 with
   no tracked byte changed - the same freedom that cost CORTEX a day of red deploys, where a manifest was a
   readdir walk counting 268 files on a machine that had run the stamper and 164 on a clean clone of the same
   commit. EON's i18n is 99 tracked packs today and nothing generates into web/public, so the id does describe
   the commit; that is a property of today, not of the build.
   So the walk reads git: every file the hash covers must be tracked, or this refuses. And where git cannot
   answer - an exported tree, a source tarball - it refuses too, rather than deriving an id that is a fact
   about the machine. */
function trackedUnderWebPublic() {
  const inside = spawnSync('git', ['-C', root, 'rev-parse', '--is-inside-work-tree'], { encoding: 'utf8' });
  if (inside.status !== 0 || String(inside.stdout).trim() !== 'true') return null;
  const ls = spawnSync('git', ['-C', root, 'ls-files', '-z', '--', 'web/public'],
                       { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (ls.status !== 0) return null;
  return new Set(String(ls.stdout).split('\0').filter(Boolean).map(p => p.replace(/^web\/public\//, '')));
}

const tracked = trackedUnderWebPublic();
if (tracked === null) {
  console.error('COULD-NOT-RUN: this is not a git work tree, so the set of files the id covers could not be read.');
  console.error('              An id derived from the disk alone is a fact about the machine that built it, not about');
  console.error('              the commit, and a clean clone of the same commit could derive a different one. Derive in a');
  console.error('              checkout, not in an exported copy of the tree.');
  process.exit(3);
}
const untracked = hashedFiles(src).filter(rel => !tracked.has(rel));
if (untracked.length) {
  console.error(`FAIL: ${untracked.length} file(s) in web/public are hashed into the build id but not tracked by git, so the id would be a fact about this machine rather than about the commit:`);
  for (const rel of untracked.slice(0, 20)) console.error(`        web/public/${rel}`);
  if (untracked.length > 20) console.error(`        ... and ${untracked.length - 20} more`);
  console.error('      Add them and commit them, or remove them. A file nothing tracks is a file the next clone will not have.');
  process.exit(1);
}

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
