/* No new picture without a proven subject.
 *
 * Every script that writes a screenshot is a chance to photograph the wrong thing and have the file quoted:
 * that is how a phone's home screen became "evidence" for twelve seconds of EON's portrait layout. The two
 * gates that still capture (tools/verify-opening-backstop.mjs, desktop/test-desktop.js) now assert origin,
 * title and a known element first, and refuse to write a flat image.
 *
 * This pins the older one-off probes that capture without that guard, so a NEW one cannot appear silently.
 * Shrink this baseline when a script is fixed or deleted; never grow it. A file counts as guarded when it
 * imports the subject guard and takes its pictures through it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const BASE = new URL('../screenshot-subject-baseline.json', import.meta.url);
const dirs = ['web', 'tools', 'desktop'];
const guarded = (src) => /subject-guard\.mjs/.test(src);
const captures = [];
for (const d of dirs) {
  const dir = path.join(root, d);
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir)) {
    if (!/\.(mjs|js)$/.test(f)) continue;
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) continue;
    const src = fs.readFileSync(p, 'utf8');
    if (/\.screenshot\s*\(\s*\{?\s*path|screenshot\(\{\s*path/.test(src) && !guarded(src)) captures.push(`${d}/${f}`);
  }
}
captures.sort();
const baseline = JSON.parse(fs.readFileSync(BASE, 'utf8'));
const added = captures.filter((c) => !baseline.includes(c));
const fixed = baseline.filter((c) => !captures.includes(c));
if (added.length) {
  console.error('FAIL a script writes a screenshot without proving its subject first (use web/tests/subject-guard.mjs):\n  ' + added.join('\n  '));
  process.exit(1);
}
console.log(`screenshot subjects: ${captures.length} unguarded probe(s) pinned in the baseline${fixed.length ? `, ${fixed.length} now guarded or gone (${fixed.slice(0, 3).join(', ')})` : ''}, 0 new`);
