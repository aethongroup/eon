/* The served page has to say two different things, and must not blur them.
 *
 *   build       the build id from VERSION.json ("0.83"). This is what a deploy check compares against the disk.
 *   fingerprint eight hex digits derived from every file the shell loads. It changes with the bytes, so it can
 *               never be compared to a disk value without hashing the disk the same way, and it is not an identity.
 *
 * They used to be glued together in one meta called "build", which made a fingerprint look like a build identity.
 * The control plants a typed fingerprint in a copy of the tree and asserts the same comparison rejects it.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { contentFingerprint, buildMetaValue, fingerprintMetaValue } = await import(path.join(root, 'tools', 'sync-builds.mjs'));
const src = path.join(root, 'web', 'public');
const fails = [];

const have = buildMetaValue(src);
const want = JSON.parse(fs.readFileSync(path.join(root, 'VERSION.json'), 'utf8')).build;
const fpHave = fingerprintMetaValue(src);
const fpWant = contentFingerprint(src);
if (!have) fails.push('index.html carries no <meta name="build">');
else if (have !== want) fails.push(`the build meta says ${have}, VERSION.json says ${want}`);
else if (!/^\d+\.\d+$/.test(have)) fails.push(`the build meta ${have} is not a bare build id`);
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
fs.rmSync(tmp, { recursive: true, force: true });

if (fails.length) { fails.forEach(f => console.error('FAIL ' + f)); process.exit(1); }
console.log(`build stamp: build id ${have} from VERSION.json, fingerprint ${fpHave} derived from the served bytes, and a typed fingerprint is rejected`);
