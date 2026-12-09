/* The 96 machine-assisted locale files are not reviewed by a speaker, so the mechanical defects a machine pass
 * produces are pinned instead: a value left in English, a product name translated, a right-to-left locale holding
 * a left-to-right value, a whole file in the wrong script, and a label that grew past what its box can hold.
 *
 * The counts may not grow. The audit's own selftest runs first, so a green result cannot come from a detector that
 * stopped matching anything.
 *
 * What this does NOT measure, and no count should be read as covering: whether a translation is good, in the right
 * register, or consistent in its terminology. That needs a speaker.
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tool = path.join(root, 'tools', 'audit-machine-locales.mjs');
/* The four hard classes are held at zero. Length is not one of them: a single character cap measures every
   language against English, which is one of the shortest written languages there is, so the audit budgets each
   script family separately from its own measured spread (tools/audit-machine-locales.mjs) and this holds the
   rate rather than a count - the outermost one per cent of a family is a review list, and a family that drifts
   past it is a regression. */
const CEILING = { english: 0, brand: 0, direction: 0, wrongScript: 0 };
const LENGTH_RATE = 0.01;
const fails = [];
try { execFileSync('node', [tool, '--selftest'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); }
catch (e) { fails.push('the audit selftest failed: ' + String(e.stderr || e.message).split('\n')[0]); }
let out;
try { out = JSON.parse(execFileSync('node', [tool, '--json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })); }
catch (e) { fails.push('the audit did not run: ' + String(e.stderr || e.message).split('\n')[0]); }
if (out) {
  if (out.locales !== 96) fails.push(`audited ${out.locales} locales, expected 96`);
  for (const [cls, ceiling] of Object.entries(CEILING)) {
    const got = out.totals[cls] || 0;
    if (got > ceiling) fails.push(`${cls}: ${got} defect(s), ceiling ${ceiling}`);
  }
  for (const [fam, st] of Object.entries(out.families || {})) {
    const rate = st.cells ? st.over / st.cells : 0;
    if (rate > LENGTH_RATE) fails.push(`length in ${fam}: ${st.over}/${st.cells} (${(100 * rate).toFixed(2)}%) over its own budget, ceiling ${(100 * LENGTH_RATE).toFixed(0)}%`);
  }
}
if (fails.length) { fails.forEach(f => console.error('FAIL ' + f)); process.exit(1); }
console.log(`machine locales: ${out.locales} audited, no English left, no brand translated, no direction or script defect, ${out.totals.length || 0} length review candidate(s), every script family inside ${(100 * LENGTH_RATE).toFixed(0)}% of its own budget`);
