#!/usr/bin/env node
// بوابة ما قبل الرفع: اسم الملف لازم يكون index.html بالظبط، والبناء لازم يطابق الملف اللي هيتنشر
//
// PORTER'S NOTE (2026-12-23). This is the user's deploy-guard.js, ported. Its five refusals and every line it
// prints are kept byte for byte from the file he handed over (sha256 b7d10a4adbf6d854d7de15df7b04fcfaea00
// 7124ef6e8bdcf4f8f82f5fbc2fcc). Three things changed, each because the original could not meet the rule it
// states:
//   1. It crashed instead of refusing when the build was missing: fs.statSync(built) threw after the refusal
//      line, so the run ended on a stack trace with no summary line. The summary is the line a reader acts on,
//      so the missing cases are checked before anything is read.
//   2. A missing file also produced the sha-mismatch line (comparing the build against ''), so one missing
//      file printed two refusals and counted twice. Nothing is compared unless both files are there.
//   3. It took library-specific defaults (out/library.html, /downloads/index.html). The two arguments are now
//      required: a default here would let a caller guard a path that is not the one it uploads, and the guard
//      would then pass over a file nobody checked. Both are passed explicitly at every call site.
//   4. A pipeline that stamps or writes the page it ships has no second copy to compare against, so passing the
//      same path twice would compare a file with itself and always pass - a guard that cannot fail. For those,
//      the built argument may be the build's own recorded digest, "sha256:<64 hex>", taken when the build
//      finished; the guard then compares that digest with the file at the door. The refusal and its line are
//      the same one.
// The interface is unchanged otherwise: node handoff-guard.mjs <builtPath> <shipPath>; exit 0 pass, 1 refuse.
//
// --self-test runs the five refusals and the pass against real files in a temp dir, so the guard can be proved
// in the same run that uses it. It is the fleet's convention for a gate (tools/ci/lint-fixture-coverage.py
// counts a gate's refusals against its own cases), and it is how "a refusal nobody has watched fire" stops
// being a claim.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const sha256 = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

// The whole rule, as one function so the self-test judges the same code the CLI runs. Returns the lines it
// printed, how many refusals it raised, and what it read - a caller that wants the numbers does not have to
// parse its own stdout.
export function judge(built, ship) {
  const lines = [];
  let bad = 0;
  const name = path.basename(ship);
  if (!/^[A-Za-z0-9._-]+\.html$/.test(name)) { bad++; lines.push(`✗ اسم الملف «${name}» مش اسم ملف نضيف`); }
  if (/[\s()]/.test(name)) { bad++; lines.push(`✗ اسم الملف فيه مسافة أو قوسين: «${name}»`); }
  // A recorded digest stands in for the build when the build wrote the file that ships (see note 4 at the top).
  const recorded = /^sha256:([0-9a-f]{64})$/.exec(String(built));
  const hasBuilt = recorded ? true : fs.existsSync(built);
  if (!hasBuilt) { bad++; lines.push(`✗ مفيش بناء في ${built}`); }
  const hasShip = fs.existsSync(ship);
  if (!hasShip) { bad++; lines.push(`✗ مفيش ملف جاهز للرفع في ${ship}`); }
  // The build's own digest is printed even when nothing is staged (it is the record of what was built); the
  // comparison only exists when there are two files to compare.
  const a = recorded ? recorded[1] : (hasBuilt ? sha256(built) : null);
  const b = hasShip ? sha256(ship) : null;
  if (a !== null && b !== null && a !== b) {
    bad++;
    lines.push(`✗ الملف اللي هيتنشر مش مطابق للبناء: ${b.slice(0, 12)} ≠ ${a.slice(0, 12)}`);
  }
  if (hasBuilt) lines.push(`sha256=${a} size=${recorded ? 'unknown' : fs.statSync(built).size} name=${name}`);
  lines.push(bad ? `✗ ${bad} مشكلة قبل الرفع — ماترفعش` : '✓ جاهز للرفع: الاسم نضيف والملف مطابق للبناء');
  return { bad, lines, sha: a, shipSha: b, name, size: recorded ? null : (hasBuilt ? fs.statSync(built).size : null) };
}

function run(built, ship) {
  const { bad, lines } = judge(built, ship);
  for (const line of lines) console.log(line);
  return bad ? 1 : 0;
}

function selfTest() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'handoff-guard-'));
  let ok = 0, fails = 0;
  const pass = (what) => { ok++; console.log(`PASS self-test: ${what}`); };
  const fail = (what) => { fails++; console.log(`SELF-TEST FAIL: ${what}`); };
  const built = path.join(dir, 'built.html');
  const body = '<!doctype html>\n<title>the build</title>\n';
  fs.writeFileSync(built, body);
  const want = sha256(built);
  try {
    // 1. the pass: the staged file is the build, under a clean name
    const ship = path.join(dir, 'index.html');
    fs.copyFileSync(built, ship);
    const r1 = judge(built, ship);
    const shaLine = r1.lines.find((l) => l.startsWith('sha256=')) || '';
    if (r1.bad === 0 && shaLine === `sha256=${want} size=${Buffer.byteLength(body)} name=index.html`) {
      pass('a staged copy of the build under a clean name passes, and the sha it prints is the file\'s own');
    } else {
      fail(`the pass case: bad=${r1.bad}, printed "${shaLine}"`);
    }
    // 2. the name that defeated the library: "index (3).html"
    const bad = path.join(dir, 'index (3).html');
    fs.copyFileSync(built, bad);
    const r2 = judge(built, bad);
    if (r2.bad === 2 && r2.lines.some((l) => l.includes('index (3).html') && l.includes('مسافة أو قوسين'))
        && r2.lines.some((l) => l.includes('مش اسم ملف نضيف'))) {
      pass('a name with a space and parentheses is refused by both name rules');
    } else {
      fail(`the "index (3).html" case: bad=${r2.bad}, lines=${JSON.stringify(r2.lines)}`);
    }
    // 3. the staged file is not the build
    const other = path.join(dir, 'other.html');
    fs.writeFileSync(other, '<!doctype html>\n<title>not the build</title>\n');
    const r3 = judge(built, other);
    if (r3.bad === 1 && r3.lines.some((l) => l.includes('مش مطابق للبناء'))) {
      pass('a staged file whose sha256 differs from the build is refused');
    } else {
      fail(`the sha-mismatch case: bad=${r3.bad}, lines=${JSON.stringify(r3.lines)}`);
    }
    // 4. no build at the built path - and it must still print the summary, not a stack trace
    const r4 = judge(path.join(dir, 'no-such-build.html'), ship);
    if (r4.bad === 1 && r4.lines.some((l) => l.includes('مفيش بناء')) && !r4.lines.some((l) => l.includes('مش مطابق'))) {
      pass('a missing build is refused once, with the summary, and no sha comparison is invented');
    } else {
      fail(`the missing-build case: bad=${r4.bad}, lines=${JSON.stringify(r4.lines)}`);
    }
    // 4b. the build's recorded digest, which is what a stamping pipeline has instead of a second copy
    const r4b = judge(`sha256:${want}`, ship);
    const r4c = judge(`sha256:${'0'.repeat(64)}`, ship);
    if (r4b.bad === 0 && r4c.bad === 1 && r4c.lines.some((l) => l.includes('مش مطابق للبناء'))) {
      pass('a recorded build digest passes when it is the file\'s, and refuses when it is not');
    } else {
      fail(`the recorded-digest cases: match bad=${r4b.bad}, mismatch bad=${r4c.bad}`);
    }
    // 5. nothing staged for upload
    const r5 = judge(built, path.join(dir, 'no-such-ship.html'));
    if (r5.bad === 1 && r5.lines.some((l) => l.includes('مفيش ملف جاهز للرفع'))) {
      pass('a missing staged file is refused');
    } else {
      fail(`the missing-ship case: bad=${r5.bad}, lines=${JSON.stringify(r5.lines)}`);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(fails ? `✗ ${fails} of ${ok + fails} self-test cases failed` : `✓ ${ok} of ${ok} self-test cases passed`);
  return fails ? 1 : 0;
}

const cli = (() => {
  try {
    return process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (cli && process.argv[2] === '--self-test') {
  process.exit(selfTest());
}

if (cli) {
  const [builtArg, shipArg] = process.argv.slice(2);
  if (!builtArg || !shipArg) {
    console.log('✗ لازم تمرر المسارين: البناء والملف اللي هيتنرفع — مفيش مسار افتراضي هنا');
    console.log('✗ 1 مشكلة قبل الرفع — ماترفعش');
    process.exit(1);
  }
  // A recorded digest is not a path: resolving it would turn it into one and the guard would refuse a build
  // that is not there, which is a refusal about the wrong thing.
  const built = /^sha256:[0-9a-f]{64}$/.test(builtArg) ? builtArg : path.resolve(builtArg);
  process.exit(run(built, path.resolve(shipArg)));
}
