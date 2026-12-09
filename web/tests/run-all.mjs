// npm test: runs every *-regression.mjs in this folder and fails if any of them fails.
import { readdirSync } from 'node:fs'; import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import path from 'node:path';
const dir = path.dirname(fileURLToPath(import.meta.url));
const files = readdirSync(dir).filter(f => f.endsWith('-regression.mjs')).sort();
/* Three tests drive a real browser and take 45 to 60 seconds each. They are named here rather than given a
   blanket longer timeout, so a static test that starts taking a minute is still a failure: a suite where
   everything is slow by allowance is a suite where nothing is measured. */
const BROWSER = new Set(['lang-param-and-label-fit-regression.mjs', 'language-switch-regression.mjs', 'legal-row-clearance-regression.mjs']);
const BUDGET_MS = 300000;
let failed = 0;
for (const f of files) {
  const r = spawnSync(process.execPath, [path.join(dir, f)], { encoding: 'utf8', timeout: BROWSER.has(f) ? BUDGET_MS : undefined });
  if (r.error && r.error.code === 'ETIMEDOUT') { failed++; console.log('FAIL ' + f + `\n  timed out after ${BUDGET_MS / 1000}s`); continue; }
  const last = ((r.stdout || '').trim().split('\n').pop() || '').trim();
  if (r.status === 0) console.log('ok   ' + f.padEnd(46) + last); else { failed++; console.log('FAIL ' + f + '\n' + ((r.stderr || r.stdout || '').split('\n').slice(0, 8).join('\n'))); }
}
console.log(`\n${files.length - failed}/${files.length} test files passed`);
process.exit(failed ? 1 : 0);
