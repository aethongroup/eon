/* The served page has to say which build it is, from the bytes rather than from a person.
 *
 * On a product that works offline, "which build is this browser holding" is the first question anyone asks, and a
 * typed number cannot answer it: it goes stale exactly when it matters. The stamp is <build>-<hash of everything the
 * shell loads>, written into index.html by tools/sync-builds.mjs.
 *
 * The control plants a typed stamp in a copy of the tree and asserts the same comparison rejects it.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { buildStamp, buildMetaValue } = await import(path.join(root, 'tools', 'sync-builds.mjs'));
const src = path.join(root, 'web', 'public');
const fails = [];

const have = buildMetaValue(src);
const want = buildStamp(src, root);
if (!have) fails.push('index.html carries no <meta name="build">');
else if (have !== want) fails.push(`the build stamp says ${have}, the served bytes produce ${want}`);
else if (!/^\d+\.\d+-[0-9a-f]{8}$/.test(have)) fails.push(`the build stamp ${have} is not <build>-<hash8> shaped`);

/* it has to be in the document the worker precaches, not only in the file on disk */
const sw = fs.readFileSync(path.join(src, 'sw.js'), 'utf8');
if (!/Promise\.all\(\['\.\/'/.test(sw)) fails.push("the precache list does not carry './', so the stamped document is not precached");

/* control: a typed stamp must be rejected by the same comparison */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eon-stamp-'));
for (const e of fs.readdirSync(src, { withFileTypes: true })) {
  if (e.isDirectory()) fs.cpSync(path.join(src, e.name), path.join(tmp, e.name), { recursive: true });
  else fs.copyFileSync(path.join(src, e.name), path.join(tmp, e.name));
}
fs.writeFileSync(path.join(tmp, 'index.html'), fs.readFileSync(path.join(tmp, 'index.html'), 'utf8').replace(/<meta name="build" content="[^"]*">/, '<meta name="build" content="0.83">'));
if (buildMetaValue(tmp) === buildStamp(tmp, root)) fails.push('the typed-stamp control was accepted');
fs.rmSync(tmp, { recursive: true, force: true });

if (fails.length) { fails.forEach(f => console.error('FAIL ' + f)); process.exit(1); }
console.log(`build stamp: index.html says ${have}, derived from the served bytes, and a typed stamp is rejected`);
