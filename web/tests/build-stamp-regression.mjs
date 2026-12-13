/* The build id IS the fingerprint, and the page, the file and the bytes must say the same thing.
 *
 * It used to be a hand-typed counter ("0.91") that a version bump moved and a deploy did not, so the one
 * identity a person can read off the served page could not see the change it most needs to. It is now the
 * content fingerprint: eight hex digits derived from every file the shell loads, so it cannot be typed.
 *
 * What this asserts, deliberately changed from the old test: build equals fingerprint in both the meta and
 * version.json, the value is eight hex digits, and - the control - a typed build in VERSION.json is REFUSED
 * by expectedVersionJson rather than quietly served. The old test asserted the two were different, which was
 * true of the design it was written for and would now be asserting the defect.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { contentFingerprint, buildMetaValue, fingerprintMetaValue, expectedVersionJson } = await import(path.join(root, 'tools', 'sync-builds.mjs'));
const src = path.join(root, 'web', 'public');
const fails = [];

const have = buildMetaValue(src);
const want = JSON.parse(fs.readFileSync(path.join(root, 'VERSION.json'), 'utf8')).build;
const fpHave = fingerprintMetaValue(src);
const fpWant = contentFingerprint(src);
if (!have) fails.push('index.html carries no <meta name="build">');
else if (have !== want) fails.push(`the build meta says ${have}, VERSION.json says ${want}`);
else if (!/^[0-9a-f]{8}$/.test(have)) fails.push(`the build meta ${have} is not eight hex digits, so it is not a content fingerprint`);
if (!fpHave) fails.push('index.html carries no <meta name="fingerprint">');
else if (fpHave !== fpWant) fails.push(`the fingerprint meta says ${fpHave}, the served bytes produce ${fpWant}`);
else if (!/^[0-9a-f]{8}$/.test(fpHave)) fails.push(`the fingerprint ${fpHave} is not eight hex digits`);

/* it has to be in the document the worker precaches, not only in the file on disk */
const sw = fs.readFileSync(path.join(src, 'sw.js'), 'utf8');
if (!/Promise\.all\(\['\.\/'/.test(sw)) fails.push("the precache list does not carry './', so the stamped document is not precached");

/* control: a typed stamp must be rejected by the same comparison */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eon-stamp-'));
for (const e of fs.readdirSync(src, { withFileTypes: true })) {
  if (e.isDirectory()) fs.cpSync(path.join(src, e.name), path.join(tmp, e.name), { recursive: true });
  else fs.copyFileSync(path.join(src, e.name), path.join(tmp, e.name));
}
fs.writeFileSync(path.join(tmp, 'index.html'), fs.readFileSync(path.join(tmp, 'index.html'), 'utf8').replace(/<meta name="fingerprint" content="[^"]*">/, '<meta name="fingerprint" content="deadbeef">'));
if (fingerprintMetaValue(tmp) === contentFingerprint(tmp)) fails.push('the typed-fingerprint control was accepted');

/* Control two, and the one that matters now: a TYPED build in VERSION.json must be refused rather than
   served. That is the shape the product shipped for months - build "0.91" beside a real fingerprint - so a
   check that accepts it would be accepting exactly the defect this change removes. */
const typed = fs.mkdtempSync(path.join(os.tmpdir(), 'eon-typed-build-'));
fs.cpSync(tmp, path.join(typed, 'web'), { recursive: true });
fs.writeFileSync(path.join(typed, 'VERSION.json'), JSON.stringify({ product: '1.12.21', build: '0.91', versionCode: 11221 }, null, 2));
let refused = false;
try { expectedVersionJson(path.join(typed, 'web'), typed); } catch (e) { refused = /derived, not typed/.test(e.message); }
if (!refused) fails.push('a typed build of 0.91 was accepted by expectedVersionJson instead of being refused');
fs.rmSync(typed, { recursive: true, force: true });
fs.rmSync(tmp, { recursive: true, force: true });

if (fails.length) { fails.forEach(f => console.error('FAIL ' + f)); process.exit(1); }
console.log(`build stamp: build ${have} IS the fingerprint of the served bytes, the page and version.json agree, a typed fingerprint is rejected, and a typed build of 0.91 is refused`);
