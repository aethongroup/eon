// npm test: runs every *-regression.mjs in this folder and fails if any of them fails.
//
// The suite also has to leave the served tree exactly as it found it. Measured on 2026-12-15: a run left
// web/public/sw.js modified and rewrote index.html's fingerprint meta to 52740183 - a test's scratch state
// sitting in the tree the release derives its build id from. The build id is a hash of those bytes, so a
// leftover does not just make the next commit confusing: it changes the identity the site publishes. One
// commit nearly carried it.
//
// So the tree is snapshotted before the first test and compared after every one. A file a test touched is
// named against that test and restored from the snapshot, and at the end the suite fails if anything in the
// repository is left dirty that was clean when it started.
import { readdirSync, mkdtempSync, mkdirSync, copyFileSync, readFileSync, writeFileSync, rmSync, existsSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';

const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, '../..');
const served = path.join(root, 'web/public');
const files = readdirSync(dir).filter(f => f.endsWith('-regression.mjs')).sort();

/* Three tests drive a real browser and take 45 to 60 seconds each. They are named here rather than given a
   blanket longer timeout, so a static test that starts taking a minute is still a failure: a suite where
   everything is slow by allowance is a suite where nothing is measured. */
const BROWSER = new Set(['lang-param-and-label-fit-regression.mjs', 'language-switch-regression.mjs', 'legal-row-clearance-regression.mjs']);
/* Measured, not guessed: every one of the 91 files was timed once on 2026-12-09. The slowest was 25,576ms
   (header-lang-chip, which drives a browser despite its name) and the median was 71ms. The bound is five times
   the slowest observation - 128s - so a file that is slow is still fine and a file that hangs fails with a line.
   If a real test ever needs more than five times the worst thing ever seen, that is a conversation, not a bump. */
const BUDGET_MS = 128000;
const SLOWEST_SEEN_MS = 25576;
const BOUND_FOR_STATIC = 128000;

function walk(base, rel = '') {
  const out = [];
  for (const e of readdirSync(path.join(base, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...walk(base, r)); else out.push(r);
  }
  return out;
}
const snapshot = () => new Map(walk(served).map((r) => [r, readFileSync(path.join(served, r))]));
const status = () => spawnSync('git', ['-C', root, 'status', '--porcelain'], { encoding: 'utf8' }).stdout.trim();

const backupDir = mkdtempSync(path.join(os.tmpdir(), 'eon-served-'));
const backup = new Map();
for (const r of walk(served)) {
  const to = path.join(backupDir, r);
  mkdirSync(path.dirname(to), { recursive: true });
  copyFileSync(path.join(served, r), to);
  backup.set(r, true);
}

/* The files a test changed, added or removed, relative to web/public. */
function drift(before) {
  const now = snapshot();
  const changed = [];
  for (const [r, bytes] of before) {
    if (!now.has(r)) changed.push(`${r} (removed)`);
    else if (!bytes.equals(now.get(r))) changed.push(`${r} (rewritten)`);
  }
  for (const r of now.keys()) if (!before.has(r)) changed.push(`${r} (added)`);
  return changed;
}
/* Put the tree back the way the snapshot found it, so the next test measures what the last one did not change. */
function restore(before) {
  for (const r of walk(served)) if (!before.has(r)) rmSync(path.join(served, r), { force: true });
  for (const [r, bytes] of before) {
    const p = path.join(served, r);
    if (!existsSync(p) || !readFileSync(p).equals(bytes)) writeFileSync(p, bytes);
  }
}

const dirtyAtStart = status();
const writers = [];
let failed = 0;
for (const f of files) {
  const before = snapshot();
  const r = spawnSync(process.execPath, [path.join(dir, f)], { encoding: 'utf8', timeout: BROWSER.has(f) ? BUDGET_MS : BOUND_FOR_STATIC });
  const touched = drift(before);
  if (touched.length) { writers.push([f, touched]); restore(before); }
  if (r.error && r.error.code === 'ETIMEDOUT') { failed++; console.log('FAIL ' + f + `\n  timed out after ${(BROWSER.has(f) ? BUDGET_MS : BOUND_FOR_STATIC) / 1000}s (slowest ever seen ${SLOWEST_SEEN_MS / 1000}s)`); continue; }
  const last = ((r.stdout || '').trim().split('\n').pop() || '').trim();
  if (r.status === 0) console.log('ok   ' + f.padEnd(46) + last); else { failed++; console.log('FAIL ' + f + '\n' + ((r.stderr || r.stdout || '').split('\n').slice(0, 8).join('\n'))); }
}

/* A test that writes into the served tree is named here, with what it wrote. It is not a failure on its own -
   the tree has been put back - but it is printed every run, because the next person to add one should see it. */
if (writers.length) {
  console.log('\nserved tree: ' + writers.length + ' test(s) wrote into web/public, and were restored');
  for (const [f, touched] of writers) console.log('  ' + f.padEnd(46) + touched.slice(0, 4).join(', ') + (touched.length > 4 ? `, +${touched.length - 4} more` : ''));
}

const dirtyAtEnd = status();
if (dirtyAtEnd !== dirtyAtStart) {
  const added = dirtyAtEnd.split('\n').filter((l) => l && !dirtyAtStart.split('\n').includes(l));
  failed++;
  console.log('\nFAIL the suite left the repository dirty: ' + added.length + ' path(s)');
  for (const l of added.slice(0, 10)) console.log('  ' + l);
  console.log('  A suite that leaves files behind can put a test\'s scratch state into a release. Restore them in the test that writes them.');
}
rmSync(backupDir, { recursive: true, force: true });

console.log(`\n${files.length - failed}/${files.length} test files passed  (per-file bound ${BOUND_FOR_STATIC / 1000}s for static, ${BUDGET_MS / 1000}s for the three named browser tests; slowest ever measured ${SLOWEST_SEEN_MS / 1000}s)`);
process.exit(failed ? 1 : 0);
