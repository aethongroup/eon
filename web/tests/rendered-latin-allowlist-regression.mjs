/* Reads the RENDERED pages of the packaged app in Arabic and fails on any Latin word that is not on the explicit
   allow list below. The older packaged-latin baseline counts words and lets the count move; a count cannot tell
   "by" from GENESIS, which is how five English layer names on the About page shipped in 1.12.11. Here a word has to
   be named to be allowed, and each allowed word carries its reason. It reports the routes it read, and a planted
   word (the one the About page used to show) must be rejected by the same comparison.
   Arabic only for now: the audit's output for other scripts includes the language chip's own code and merged
   Japanese runs, which need their own allow lists before they can gate. */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tool = path.join(root, 'tools', 'audit-packaged-latin.mjs');
const ALLOW = {
  by: 'the "by DATUM" credit under the product name; DATUM is never translated and "by" belongs to the lockup',
  AI: 'an acronym written in Latin in the pack set',
  Ed: 'the first run of the algorithm name Ed25519, which the audit splits at the digits'
};
const ROUTES = ['#/', '#/entities', '#/new', '#/net', '#/about'];
const fails = [];
const judge = byRoute => {
  const out = [];
  for (const r of ROUTES) {
    if (!(r in byRoute)) { out.push(`route ${r} was not read`); continue; }
    for (const w of byRoute[r]) if (!Object.prototype.hasOwnProperty.call(ALLOW, w)) out.push(`ar ${r}: "${w}" is visible Latin and not on the allow list`);
  }
  return out;
};
let res;
try { res = JSON.parse(execFileSync('node', [tool, 'ar', '--packaged'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 90000 })); }
catch (e) { console.error('FAIL the audit did not run: ' + String(e.message).split('\n')[0]); process.exit(1); }
if (!/packaged desktop bundle/.test(res.subject) || res.lang !== 'ar' || !res.lastRoute || res.lastRoute.lang !== 'ar') fails.push('the audit did not read the packaged bundle in Arabic');
fails.push(...judge(res.byRoute));
const control = judge({ ...res.byRoute, '#/about': [...(res.byRoute['#/about'] || []), 'GENESIS'] });
if (!control.some(f => f.includes('GENESIS'))) fails.push('the planted word GENESIS was accepted');
if (fails.length) { fails.forEach(f => console.error('FAIL ' + f)); process.exit(1); }
console.log(`rendered latin: ${ROUTES.length} routes read in Arabic, every visible Latin word is on the explicit allow list (${Object.keys(ALLOW).join(', ')}), and a planted GENESIS is rejected`);
