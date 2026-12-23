#!/usr/bin/env node
// The handoff guard: refuse an upload unless the file about to be shipped is a plain .html name and its bytes
// are the bytes that were built.
//
// Where this comes from. The book library (maktab-library.pages.dev) reported Success twice while serving a
// file called "index (3).html": a browser-download rename had been uploaded instead of the build, and nothing
// between the build and the host looked at the name or the bytes. This is that guard, ported.
//
//   node handoff-guard.mjs <builtPath|sha256:HEX> <shipPath>
//
// Five refusals, each naming the condition that fired and printing on its own line before a one-line summary:
//   NAME-NOT-HTML   the file name is not <name>.html
//   NAME-UNSAFE     the file name carries a space or a bracket - the "index (3).html" case
//   NO-BUILD        there is no build at the built path
//   NO-SHIP         there is nothing staged at the ship path
//   SHA-MISMATCH    the staged file's sha256 is not the build's
// A pass prints the sha256, the size and the name it is about to ship, so a log says what went up.
// Exit 0 pass, 1 refuse.
//
// Both paths are required: a default here would let a caller guard a path it does not upload, and the guard
// would then pass over a file nobody checked. A pipeline that stamps the page it ships has no second copy to
// compare, so the built side may be the build's own recorded digest, "sha256:<64 hex>", taken when the build
// finished; the comparison and the refusal are the same.
//
// --self-test runs the five refusals and the pass against real files in a temp dir, so a refusal is watched
// firing in the same run that relies on it.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const sha256 = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

// The whole rule, as one function so the self-test judges the same code the CLI runs.
export function judge(built, ship) {
  const lines = [];
  let bad = 0;
  const name = path.basename(ship);
  if (!/^[A-Za-z0-9._-]+\.html$/.test(name)) {
    bad++;
    lines.push(`x NAME-NOT-HTML: "${name}" is not a plain .html file name`);
  }
  if (/[\s()]/.test(name)) {
    bad++;
    lines.push(`x NAME-UNSAFE: "${name}" carries a space or a bracket - a browser-download rename, not a build output`);
  }
  const recorded = /^sha256:([0-9a-f]{64})$/.exec(String(built));
  const hasBuilt = recorded ? true : fs.existsSync(built);
  if (!hasBuilt) {
    bad++;
    lines.push(`x NO-BUILD: there is no build at ${built}`);
  }
  const hasShip = fs.existsSync(ship);
  if (!hasShip) {
    bad++;
    lines.push(`x NO-SHIP: there is nothing staged to ship at ${ship}`);
  }
  const a = recorded ? recorded[1] : (hasBuilt ? sha256(built) : null);
  const b = hasShip ? sha256(ship) : null;
  if (a !== null && b !== null && a !== b) {
    bad++;
    lines.push(`x SHA-MISMATCH: the file to ship is not the build: ${b.slice(0, 12)} != ${a.slice(0, 12)}`);
  }
  if (hasBuilt) {
    lines.push(`sha256=${a} size=${recorded ? 'unknown' : fs.statSync(built).size} name=${name}`);
  }
  lines.push(bad
    ? `x ${bad} condition(s) refused the upload - nothing was shipped`
    : 'ok ready to ship: the name is clean and the bytes are the build');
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
    const ship = path.join(dir, 'index.html');
    fs.copyFileSync(built, ship);
    const r1 = judge(built, ship);
    const shaLine = r1.lines.find((l) => l.startsWith('sha256=')) || '';
    if (r1.bad === 0 && shaLine === `sha256=${want} size=${Buffer.byteLength(body)} name=index.html`) {
      pass('a staged copy of the build under a clean name passes, and the sha it prints is the file\'s own');
    } else {
      fail(`the pass case: bad=${r1.bad}, printed "${shaLine}"`);
    }
    const bad = path.join(dir, 'index (3).html');
    fs.copyFileSync(built, bad);
    const r2 = judge(built, bad);
    if (r2.bad === 2 && r2.lines.some((l) => l.includes('NAME-NOT-HTML') && l.includes('index (3).html'))
        && r2.lines.some((l) => l.includes('NAME-UNSAFE'))) {
      pass('a name with a space and brackets is refused by both name conditions, and each is named');
    } else {
      fail(`the "index (3).html" case: bad=${r2.bad}, lines=${JSON.stringify(r2.lines)}`);
    }
    const other = path.join(dir, 'other.html');
    fs.writeFileSync(other, '<!doctype html>\n<title>not the build</title>\n');
    const r3 = judge(built, other);
    if (r3.bad === 1 && r3.lines.some((l) => l.includes('SHA-MISMATCH'))) {
      pass('a staged file whose sha256 differs from the build is refused, by name');
    } else {
      fail(`the sha-mismatch case: bad=${r3.bad}, lines=${JSON.stringify(r3.lines)}`);
    }
    const r4 = judge(path.join(dir, 'no-such-build.html'), ship);
    if (r4.bad === 1 && r4.lines.some((l) => l.includes('NO-BUILD')) && !r4.lines.some((l) => l.includes('SHA-MISMATCH'))) {
      pass('a missing build is refused once, with the summary, and no sha comparison is invented');
    } else {
      fail(`the missing-build case: bad=${r4.bad}, lines=${JSON.stringify(r4.lines)}`);
    }
    const r5 = judge(built, path.join(dir, 'no-such-ship.html'));
    if (r5.bad === 1 && r5.lines.some((l) => l.includes('NO-SHIP'))) {
      pass('a missing staged file is refused, by name');
    } else {
      fail(`the missing-ship case: bad=${r5.bad}, lines=${JSON.stringify(r5.lines)}`);
    }
    const r6 = judge(`sha256:${want}`, ship);
    const r7 = judge(`sha256:${'0'.repeat(64)}`, ship);
    if (r6.bad === 0 && r7.bad === 1 && r7.lines.some((l) => l.includes('SHA-MISMATCH'))) {
      pass('a recorded build digest passes when it is the file\'s, and refuses when it is not');
    } else {
      fail(`the recorded-digest cases: match bad=${r6.bad}, mismatch bad=${r7.bad}`);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(fails ? `x ${fails} of ${ok + fails} self-test cases failed` : `ok ${ok} of ${ok} self-test cases passed`);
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
    console.log('x USAGE: pass both paths - the build and the file to ship. There is no default here.');
    console.log('x 1 condition(s) refused the upload - nothing was shipped');
    process.exit(1);
  }
  const built = /^sha256:[0-9a-f]{64}$/.test(builtArg) ? builtArg : path.resolve(builtArg);
  process.exit(run(built, path.resolve(shipArg)));
}
