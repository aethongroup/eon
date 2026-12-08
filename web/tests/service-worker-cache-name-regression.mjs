/* A service worker whose cache name never changes never invalidates anything: activate() compares the name to
   itself, deletes nothing, and a returning user keeps whatever was cached the first time they visited. PRISM
   shipped this defect, so EON is checked for it by name.
 *
 * Two assertions and a control:
 *   - the committed sw.js cache name equals the one computed from the bytes on disk (so a hand edit is caught);
 *   - changing one byte of one served file changes the name (so a fixed string cannot pass);
 *   - the control replaces the stamped name with a fixed one and asserts the check rejects it.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { stampCacheName, assetVersionMismatches, stampAssetVersions } = await import(path.join(root, 'tools', 'sync-builds.mjs'));

const fails = [];
const src = path.join(root, 'web', 'public');
const committed = (fs.readFileSync(path.join(src, 'sw.js'), 'utf8').match(/var CACHE = '([^']*)';/) || [])[1];
const expected = stampCacheName(src, root);
if (committed !== expected) fails.push(`sw.js says ${committed}, the bytes on disk hash to ${expected} - run node tools/sync-builds.mjs`);
if (!/^eon-\d+\.\d+-[0-9a-f]{8}$/.test(committed || '')) fails.push(`cache name ${committed} is not build-hash shaped`);

/* a copy of the served tree, one byte different, must produce a different name */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eon-sw-'));
for (const e of fs.readdirSync(src, { withFileTypes: true })) {
  if (e.isDirectory()) fs.cpSync(path.join(src, e.name), path.join(tmp, e.name), { recursive: true });
  else fs.copyFileSync(path.join(src, e.name), path.join(tmp, e.name));
}
const before = stampCacheName(tmp, root);
fs.appendFileSync(path.join(tmp, 'eon.css'), '\n/* planted */\n');
const after = stampCacheName(tmp, root);
if (before === after) fails.push('a changed byte did not change the cache name');

/* asset version queries are derived from each file's own bytes; a typed number is a mismatch, and stamping repairs
   it. Both directions are checked, because a check that only repairs would let the next typed number through. */
if (assetVersionMismatches(src).length) fails.push('index.html carries an asset version that is not its file hash');
const typedHtml = fs.readFileSync(path.join(tmp, 'index.html'), 'utf8').replace(/\?v=[0-9a-f]{8}/, '?v=58');
fs.writeFileSync(path.join(tmp, 'index.html'), typedHtml);
if (!assetVersionMismatches(tmp).length) fails.push('a hand-typed ?v= was not reported');
stampAssetVersions(tmp);
if (assetVersionMismatches(tmp).length) fails.push('stamping did not repair the hand-typed ?v=');

/* control: a fixed name has to be rejected */
fs.writeFileSync(path.join(tmp, 'sw.js'), fs.readFileSync(path.join(tmp, 'sw.js'), 'utf8').replace(/var CACHE = '[^']*';/, "var CACHE = 'eon-0.78';"));
const control = stampCacheName(tmp, root);
if (control === 'eon-0.78') fails.push('the fixed-name control was accepted');
fs.rmSync(tmp, { recursive: true, force: true });

/* a language pack URL with a hand-typed version never busts anything: it stays the same until someone remembers
   to edit it. The pack query is the build counter, so it moves with every build the same way the cache name does. */
const app = fs.readFileSync(path.join(src, 'eon.js'), 'utf8');
if (!/i18n\/'\+c\+'\.js\?v='\+VER/.test(app)) fails.push('the language pack URL is not build-derived in eon.js');
if (/i18n\/'\+c\+'\.js\?v=\d/.test(app)) fails.push('the language pack URL carries a hand-typed version');
const sw = fs.readFileSync(path.join(src, 'sw.js'), 'utf8');
if (!/cache: 'no-store'/.test(sw)) fails.push('the language pack revalidation can be answered from the HTTP cache');

if (fails.length) { fails.forEach(f => console.error('FAIL ' + f)); process.exit(1); }
console.log(`service worker cache: stamped ${committed}, a changed byte changes it, a fixed name is rejected`);
