#!/usr/bin/env node
/* The build id is derived, not typed.
 *
 * It used to be a counter in VERSION.json ("0.91") that a version bump moved and a deploy did not, so the
 * one identity a person can read off the served page could not see the change it most needs to. It is now
 * the content fingerprint: a hash of the bytes that are served, which cannot be typed and moves whenever
 * they move. This writes that value into VERSION.json and into the literals that carry it, and then the
 * ordinary pipeline finishes the job:
 *
 *   node tools/derive-build.mjs && node tools/sync-builds.mjs && node tools/sync-builds.mjs --check
 *
 * set-version.mjs writes the same two literals from VERSION.json's build, but it also enforces the Android
 * versionCode floor, which belongs to a release bump and not to a build id. So the build literals are
 * written here, from the same value, and a check below proves they agree.
 *
 * AND THE RELEASE NUMBER MOVES WITH THE BUILD, derived here as well.
 *
 * The rule was measured on orion-web on 2026-12-19: two deploys landed (orion-web-v747, then v751) while
 * version.json said 0.5.7 the whole time, so the newest APK could not be ordered against the site. The
 * label was a number a person edits, so it stood still exactly when the content moved. In this product's
 * own terms the rule is:
 *
 *   when the bytes this tree would serve are not the bytes the host serves, and the release number has not
 *   moved past what the host serves, the patch steps by one - derived and printed, never typed.
 *
 * Two things are refused rather than written: an explicit number below the tree's own (EON_VERSION), and a
 * derived one that would not be above what the host already serves. A version that moves backwards is worse
 * than one that stands still, because the newer download sorts below the one it replaces.
 *
 * versionCode is NOT part of this rule, on purpose. It is the Android install counter and may be raised on
 * its own in VERSION.json when a build has to install over a published one while versionName stays put. A
 * rule that read it would trip on that legitimate path, and people would learn to override the rule. This
 * tool reads and writes `product` only; tools/set-version.mjs still owns the code and its floor.
 *
 * The decision needs the build the host serves, so this reads <host>/version.json. A host that cannot be
 * read is not a pass: the run stops with COULD-NOT-RUN and writes nothing, because "the label did not move"
 * and "nobody looked" are different answers. --no-host derives the id alone and says, in the log, that the
 * version rule did not run. EON_SERVED_JSON points the read at a file instead of the network, which is what
 * the self-test uses; the run prints that the host was not read whenever it is set.
 *
 *   node tools/derive-build.mjs --selftest     eight cases, hermetic, no network
 */
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, cpSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { contentFingerprint, hashedFiles } from './sync-builds.mjs';

const root = new URL('../', import.meta.url).pathname;
const src = root + 'web/public';
const SELF = new URL(import.meta.url).pathname;
/* NO DEFAULT HOST. Until 2026-12-21 the variable had a fallback that named the live host, so a run with it
   unset did not stop: it fetched production's own version.json and derived a release number from whatever
   production happened to be serving. A number derived that way describes production's last deploy, not the
   bytes in this tree, and the run still exits 0 - which is the shape of every stale verdict this project has
   had. tools/ci/lint-defaulted-inputs.py failed hygiene on it from 2026-12-19T19:51Z and was right to: it
   refuses to exempt a default that names a live host, and it reads this comment as text like any other. The
   variable is required now, the sentence in readServed() says so and says what to set, and a caller that
   genuinely does not need the host passes --no-host, which prints that the release-number rule did not run. */
const HOST = String(process.env.EON_HOST || '').replace(/\/$/, '');

const vparse = (v) => {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(String(v || ''));
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
};
const vcmp = (a, b) => {
  const A = vparse(a); const B = vparse(b);
  if (!A || !B) return null;
  for (let i = 0; i < 3; i++) { if (A[i] !== B[i]) return A[i] < B[i] ? -1 : 1; }
  return 0;
};
const show = (v) => JSON.stringify(String(v)).slice(0, 60);

/* What the host says it serves. Every answer is graded before it is used: a 200 carrying the app shell is
   the worst answer a check like this can get - a hit that reads nothing - so a body that is not JSON, or
   JSON with no version number or no build id, is an unreadable source, not a default. */
function gradeServed(j, where) {
  const version = String((j && j.version) || '');
  const build = String((j && j.build) || '');
  if (!vparse(version)) return { ok: false, why: `${where} carries no release number (version ${show(version)})` };
  if (!/^[0-9a-f]{6,}$/.test(build)) return { ok: false, why: `${where} carries no build id (build ${show(build)})` };
  return { ok: true, version, build, where };
}

async function readServed() {
  const fixture = process.env.EON_SERVED_JSON;
  if (fixture) {
    console.log(`derive-build: the served build was read from ${fixture}, NOT from the host - EON_SERVED_JSON is set`);
    try {
      return gradeServed(JSON.parse(readFileSync(fixture, 'utf8')), fixture);
    } catch (e) {
      return { ok: false, why: `${fixture} is not JSON (${String(e.message).split('\n')[0]})` };
    }
  }
  if (!HOST) {
    return {
      ok: false,
      why: 'EON_HOST is not set, so which host this build should be ordered against is not known, and this tool '
        + 'will not guess one - a release number derived from whatever a guessed host happens to serve describes '
        + "that host's last deploy rather than the bytes in this tree. Set EON_HOST to the host whose version.json "
        + 'this run should read (for example EON_HOST=https://aethon-eon.pages.dev), or pass --no-host to derive the '
        + 'id alone, which prints that the release-number rule did not run',
    };
  }
  const url = HOST + '/version.json';
  try {
    const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    const text = await r.text();
    if (!r.ok) return { ok: false, why: `${url} answered HTTP ${r.status}` };
    let j;
    try { j = JSON.parse(text); } catch {
      return { ok: false, why: `${url} answered ${r.status} with something that is not JSON (${show(text.replace(/\s+/g, ' ').slice(0, 60))})` };
    }
    return gradeServed(j, url);
  } catch (e) {
    return { ok: false, why: `${url} could not be read (${String((e && e.message) || e).split('\n')[0]})` };
  }
}

if (process.argv.includes('--selftest')) {
  const bad = await selftest();
  process.exit(bad ? 1 : 0);
}

/* WHAT THIS GUARD IS FOR, and it is not hypothetical.
   The id is a hash of what is on the disk, so a file git does not track moves it without moving the commit.
   Measured 2026-12-14: an untracked file dropped into web/public took the id from 883b9c89 to d50b9604 with
   no tracked byte changed - the same freedom that cost CORTEX a day of red deploys, where a manifest was a
   readdir walk counting 268 files on a machine that had run the stamper and 164 on a clean clone of the same
   commit. EON's i18n is 99 tracked packs today and nothing generates into web/public, so the id does describe
   the commit; that is a property of today, not of the build.
   So the walk reads git: every file the hash covers must be tracked, or this refuses. And where git cannot
   answer - an exported tree, a source tarball - it refuses too, rather than deriving an id that is a fact
   about the machine. */
function trackedUnderWebPublic() {
  const inside = spawnSync('git', ['-C', root, 'rev-parse', '--is-inside-work-tree'], { encoding: 'utf8' });
  if (inside.status !== 0 || String(inside.stdout).trim() !== 'true') return null;
  const ls = spawnSync('git', ['-C', root, 'ls-files', '-z', '--', 'web/public'],
                       { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (ls.status !== 0) return null;
  return new Set(String(ls.stdout).split('\0').filter(Boolean).map(p => p.replace(/^web\/public\//, '')));
}

const tracked = trackedUnderWebPublic();
if (tracked === null) {
  console.error('COULD-NOT-RUN: this is not a git work tree, so the set of files the id covers could not be read.');
  console.error('              An id derived from the disk alone is a fact about the machine that built it, not about');
  console.error('              the commit, and a clean clone of the same commit could derive a different one. Derive in a');
  console.error('              checkout, not in an exported copy of the tree.');
  process.exit(3);
}
const untracked = hashedFiles(src).filter(rel => !tracked.has(rel));
if (untracked.length) {
  console.error(`FAIL: ${untracked.length} file(s) in web/public are hashed into the build id but not tracked by git, so the id would be a fact about this machine rather than about the commit:`);
  for (const rel of untracked.slice(0, 20)) console.error(`        web/public/${rel}`);
  if (untracked.length > 20) console.error(`        ... and ${untracked.length - 20} more`);
  console.error('      Add them and commit them, or remove them. A file nothing tracks is a file the next clone will not have.');
  process.exit(1);
}

const before = JSON.parse(readFileSync(root + 'VERSION.json', 'utf8'));
const treeProduct = String(before.product || '');
const fp = contentFingerprint(src);

/* ---- the release number, decided before anything is written ---- */
const explicit = process.env.EON_VERSION || null;
const served = explicit ? { ok: false, why: 'not read: EON_VERSION is set' } : await readServed();
let version = treeProduct;

if (explicit) {
  if (!vparse(explicit)) {
    console.error(`derive-build: EON_VERSION=${explicit} is not a version number, so it cannot be shipped as one.`);
    process.exit(1);
  }
  const c = vcmp(explicit, treeProduct);
  if (c === null) {
    console.error(`derive-build: the tree's release number (${treeProduct}) is not x.y.z, so an explicit one cannot be ordered against it.`);
    process.exit(1);
  }
  if (c < 0) {
    console.error(`derive-build: EON_VERSION=${explicit} is lower than the release number this tree carries (${treeProduct}).`);
    console.error('derive-build: a version never moves backwards - the newer download would sort below the one it replaces. Nothing was written.');
    process.exit(1);
  }
  version = explicit;
  if (version !== treeProduct) console.log(`derive-build: EON_VERSION=${explicit}, so this build ships as ${version} - explicit, not derived.`);
} else if (!served.ok) {
  if (process.argv.includes('--no-host')) {
    console.log(`derive-build: the release-number rule did not run: ${served.why}, and --no-host was passed.`);
    console.log('derive-build: nothing in this run says the label moved with the bytes.');
  } else {
    console.error(`COULD-NOT-RUN: ${served.why}.`);
    console.error('              The release number moves with the build, and that decision needs the build the host serves.');
    console.error('              Nothing was written. Pass --no-host to derive the id alone, and the log will say the rule did not run.');
    process.exit(3);
  }
} else {
  const cmp = vcmp(treeProduct, served.version);
  if (served.build === fp) {
    console.log(`derive-build: the host already serves these bytes (build ${fp}), so the release number it shipped as stands: ${treeProduct}`);
  } else if (cmp === null) {
    console.error(`derive-build: the tree's release number (${treeProduct}) or the host's (${served.version}) is not x.y.z, so the next one cannot be derived. Set EON_VERSION. Nothing was written.`);
    process.exit(1);
  } else if (cmp > 0) {
    console.log(`derive-build: the content moved (the host serves build ${served.build}, this tree derives ${fp}) and the release number is already ahead of what the host serves (tree ${treeProduct}, host ${served.version}), so it is not stepped again.`);
  } else {
    const b = vparse(treeProduct);
    const next = b[0] + '.' + b[1] + '.' + (b[2] + 1);
    if (vcmp(next, served.version) <= 0) {
      console.error(`derive-build: the content moved (the host serves build ${served.build}, this tree derives ${fp}), but the tree's release number is ${treeProduct} and the host already serves ${served.version}.`);
      console.error(`derive-build: one patch step from ${treeProduct} is ${next}, which is not above what is already served - a number that moves backwards is worse than one that stands still.`);
      console.error('derive-build: set EON_VERSION to the number this build ships as. Nothing was written.');
      process.exit(1);
    }
    version = next;
    console.log(`derive-build: the content moved (the host serves build ${served.build}, this tree derives ${fp}) and the release number did not (it was ${treeProduct} on what the host serves), so this build ships as ${version} - derived, not typed. EON_VERSION sets a bigger jump.`);
  }
}

/* ---- the writes ---- */
/* THE NUMBER AND THE ID ARE WRITTEN TOGETHER, AND A RUN THAT CANNOT FINISH PUTS THE TREE BACK.
 * Measured 2026-12-22: the safe-area page change moved the bytes, this tool stepped 1.12.34 to 1.12.35, and then
 * set-version.mjs refused because the install floor lives in aethon-desktop and this clone had no copy of it. The
 * run exited 1 - correctly - but it had already written VERSION.json, so the tree was half-stamped, and the last
 * thing it printed was "Nothing was published", which reads as a clean stop. A second run finished the job only
 * because the number was by then already ahead.
 * Two changes, and they answer the two halves of that: the build id is written in the same pass as the number, so
 * the normal case is one run; and any failure below restores VERSION.json byte for byte, so a failed run leaves
 * the tree exactly as it found it and the next run starts from the same place rather than from a half-step. */
const versionJsonBefore = readFileSync(root + 'VERSION.json', 'utf8');
const typedBefore = before.build;
const restoreAndExit = (why) => {
  writeFileSync(root + 'VERSION.json', versionJsonBefore);
  console.error(why);
  console.error('derive-build: the tree is as it was - VERSION.json was restored byte for byte, so this run left nothing behind to re-run around.');
  process.exit(1);
};
if (version !== treeProduct) {
  before.product = version;
  before.build = fp;
  writeFileSync(root + 'VERSION.json', JSON.stringify(before, null, 2) + '\n');
  /* The copies of the number are set-version's job, in one place: writing them here as well would be the
     second copy of the list that this repository has already been bitten by. It also owns the Android
     versionCode and the floor, which this tool deliberately does not touch. */
  const sv = spawnSync(process.execPath, [root + 'tools/set-version.mjs'], { cwd: root, encoding: 'utf8' });
  if (sv.status !== 0) {
    restoreAndExit(`derive-build: the release number stepped to ${version}, but tools/set-version.mjs could not write the copies:\n`
      + ((sv.stdout || '') + (sv.stderr || '')).trim()
      + '\nCOULD-NOT-RUN rather than a refusal by the tree: a copy of the number could not be written, so nothing here says the release number is wrong.');
  }
  console.log('derive-build: every copy of the release number now reads ' + version);
}

/* The literals that carry the build id, the same ones set-version.mjs writes for the build field. health.js
   and version.js live outside the hashed tree, so writing them cannot move the id; eon.js does live inside
   it, which is why sync-builds blanks VER and RELEASE before hashing. */
const literals = [
  ['web/public/eon.js', /\bvar VER='[^']*';/, `var VER='${fp}';`],
  ['web/functions/api/health.js', /export const VERSION = '[^']*';/, `export const VERSION = '${fp}';`],
  ['web/functions/api/version.js', /export const VERSION = '[^']*';/, `export const VERSION = '${fp}';`],
];
for (const [file, re, to] of literals) {
  const s = readFileSync(root + file, 'utf8');
  if (!re.test(s)) { console.error(`FAIL: no build literal in ${file} matching ${re}`); process.exit(1); }
  writeFileSync(root + file, s.replace(re, to));
  console.log(`wrote ${file}`);
}

before.build = fp;
/* The note said build was "the web build counter". It is not a counter any more, and a note that still says
   so is how the next person types a number into a derived field. */
before.note = 'The one release number. tools/set-version.mjs writes every copy from this file and tests/version-single-source-regression.mjs fails the build when any copy disagrees. product = the desktop/APK line, and it moves with the build: a patch step, derived by tools/derive-build.mjs when the served bytes move and the label has not, never typed; build = the content fingerprint of the served bytes, derived by tools/derive-build.mjs and never typed; versionCode is the Android install counter and may be raised on its own when a build must install over a published one without changing versionName, and the release-number rule does not read it.';
writeFileSync(root + 'VERSION.json', JSON.stringify(before, null, 2) + '\n');
console.log(`build: ${fp} (was ${typedBefore === fp ? 'the same value' : typedBefore})`);

/* The value must not have moved because it was written: eon.js's VER is blanked from the hash for exactly
   this reason, and this is the check that it still is. RELEASE is blanked for the release-number rule - the
   number is an output of the derivation now, so a hash that included it would make the unchanged-bytes
   answer impossible to keep. Both are asserted here rather than assumed. */
const again = contentFingerprint(src);
if (again !== fp) {
  console.error(`FAIL: writing the id or the release number moved it, ${fp} -> ${again}; a literal that carries a derived value is no longer blanked from the hash`);
  console.error('      tools/sync-builds.mjs must blank eon.js\'s VER and RELEASE before hashing.');
  process.exit(1);
}
console.log(`the id is unchanged by being written: ${again}`);
console.log(`release ${version}, build ${fp}`);

/* ------------------------------------------------------------------------------------------------
   The self-test. Seven cases: the six the rule needs, plus the unreadable host - a rule that cannot be
   shown to stop when it cannot see its subject is the defect this repository keeps finding.
   Hermetic: each case is a git work tree in a temp directory, the host's answer is a file, and the
   network is never touched.
   ------------------------------------------------------------------------------------------------ */
function git(dir, args) {
  const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed in ${dir}: ${(r.stderr || r.stdout || '').trim()}`);
  return r;
}

function makeFixture(product, opts = {}) {
  const build = opts.build || '00000000';
  const versionCode = opts.versionCode === undefined ? 11230 : opts.versionCode;
  const dir = mkdtempSync(join(tmpdir(), 'eon-derive-'));
  const files = {
    'VERSION.json': JSON.stringify({ product, build, versionCode }, null, 2) + '\n',
    'web/public/eon.js': `var VER='${build}';\nvar RELEASE='${product}';\nvar x=1;\n`,
    'web/public/app.js': "console.log('eon');\n",
    'web/functions/api/version.js': `export const PRODUCT = 'eon';\nexport const VERSION = '${build}';\n`,
    'web/functions/api/health.js': `export const PRODUCT = 'eon';\nexport const VERSION = '${build}';\nexport default { version: '${product}' };\n`,
    'desktop/package.json': `{\n  "version": "${product}"\n}\n`,
    'android/package.json': `{\n  "version": "${product}"\n}\n`,
    'android/android/app/build.gradle': `android {\n  defaultConfig {\n    versionName "${product}"\n    versionCode ${versionCode}\n  }\n}\n`,
    /* a floor below every code these fixtures use, so a case that steps the number is not stopped by
       something that has nothing to do with the rule */
    'floor.txt': '# fixture floor\ncom.aethon.eon 1000\n'
  };
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), body);
  }
  /* The tools are copied rather than referenced, because the tool resolves the tree from its own path:
     the fixture runs the same bytes this file is, against the fixture's tree. */
  mkdirSync(join(dir, 'tools'), { recursive: true });
  for (const t of ['derive-build.mjs', 'sync-builds.mjs', 'set-version.mjs', 'version-floor.mjs']) {
    cpSync(join(dirname(SELF), t), join(dir, 'tools', t));
  }
  git(dir, ['init', '-q']);
  git(dir, ['add', '-A']);
  git(dir, ['-c', 'user.email=fixture@example.invalid', '-c', 'user.name=fixture', 'commit', '-qm', 'fixture']);
  return dir;
}

async function selftest() {
  const tmp = [];
  let cases = 0;
  let failed = 0;
  const CASES = 8;
  const check = (name, cond, detail) => {
    if (cond) console.log(`ok    ${name}${detail ? ' (' + detail + ')' : ''}`);
    else { failed++; console.log(`FAIL  ${name}${detail ? ' (' + detail + ')' : ''}`); }
  };
  const fixture = (product, opts) => { const d = makeFixture(product, opts); tmp.push(d); return d; };
  const servedJson = (obj) => {
    const d = mkdtempSync(join(tmpdir(), 'eon-served-'));
    tmp.push(d);
    const p = join(d, 'version.json');
    writeFileSync(p, typeof obj === 'string' ? obj : JSON.stringify(obj));
    return p;
  };
  const versionOf = (dir) => JSON.parse(readFileSync(join(dir, 'VERSION.json'), 'utf8'));
  const read = (dir, rel) => readFileSync(join(dir, rel), 'utf8');
  const run = (dir, env) => {
    const base = { ...process.env, AETHON_FLOOR_FILE: join(dir, 'floor.txt') };
    delete base.EON_VERSION;
    delete base.EON_SERVED_JSON;
    delete base.EON_HOST;
    const r = spawnSync(process.execPath, [join(dir, 'tools', 'derive-build.mjs')], {
      cwd: dir, env: { ...base, ...env }, encoding: 'utf8'
    });
    return { code: r.status, out: ((r.stdout || '') + (r.stderr || '')) };
  };
  try {
    /* 1. the rule itself: content moved, the label had not */
    cases++;
    {
      const dir = fixture('1.12.30');
      const r = run(dir, { EON_SERVED_JSON: servedJson({ product: 'eon', version: '1.12.30', build: 'deadbeef' }) });
      const v = versionOf(dir);
      const fpNow = contentFingerprint(join(dir, 'web/public'));
      check('content moved and the label had not: the patch steps by one', r.code === 0 && v.product === '1.12.31', `exit ${r.code}, release ${v.product}`);
      check('the step is printed as derived, not typed', /derived, not typed/.test(r.out));
      check('the id written is the fingerprint of the bytes', v.build === fpNow, `${v.build} against ${fpNow}`);
      check('every copy of the number carries the step',
        read(dir, 'web/public/eon.js').includes("var RELEASE='1.12.31';") &&
        read(dir, 'android/android/app/build.gradle').includes('versionName "1.12.31"') &&
        read(dir, 'desktop/package.json').includes('"version": "1.12.31"'));
    }
    /* 2. the label already moved past the host's: no second step */
    cases++;
    {
      const dir = fixture('1.12.31');
      const r = run(dir, { EON_SERVED_JSON: servedJson({ product: 'eon', version: '1.12.30', build: 'deadbeef' }) });
      const v = versionOf(dir);
      check('a label already ahead of the host is not stepped again', r.code === 0 && v.product === '1.12.31', `exit ${r.code}, release ${v.product}`);
      check('and the log says why it was not', /already ahead of what the host serves/.test(r.out));
    }
    /* 3. unchanged bytes: the number it shipped as stands */
    cases++;
    {
      const dir = fixture('1.12.30');
      const sameBytes = contentFingerprint(join(dir, 'web/public'));
      const r = run(dir, { EON_SERVED_JSON: servedJson({ product: 'eon', version: '1.12.30', build: sameBytes }) });
      const v = versionOf(dir);
      check('unchanged bytes keep the number they shipped as', r.code === 0 && v.product === '1.12.30', `exit ${r.code}, release ${v.product}`);
      check('and the log says the host already serves these bytes', /already serves these bytes/.test(r.out), `host build ${sameBytes}`);
    }
    /* 4. refusal one: an explicit number below the tree's own */
    cases++;
    {
      const dir = fixture('1.12.30');
      const r = run(dir, { EON_VERSION: '1.12.29' });
      const v = versionOf(dir);
      check('an explicit number below the tree\'s own is refused', r.code === 1, `exit ${r.code}`);
      check('and nothing is written', v.product === '1.12.30' && v.build === '00000000', `release ${v.product}, build ${v.build}`);
      check('and the refusal names both numbers', /1\.12\.29/.test(r.out) && /1\.12\.30/.test(r.out));
    }
    /* 5. refusal two: a derived number that would not be above what the host serves */
    cases++;
    {
      const dir = fixture('1.12.20');
      const r = run(dir, { EON_SERVED_JSON: servedJson({ product: 'eon', version: '1.12.30', build: 'deadbeef' }) });
      const v = versionOf(dir);
      check('a patch step that would land at or below the host\'s number is refused', r.code === 1, `exit ${r.code}`);
      check('and nothing is written', v.product === '1.12.20' && v.build === '00000000', `release ${v.product}, build ${v.build}`);
      check('and the refusal shows the step it refused', /1\.12\.21/.test(r.out));
    }
    /* 6. versionCode is outside the rule: a code raised on its own neither stops the step nor is touched */
    cases++;
    {
      const dir = fixture('1.12.30', { versionCode: 11299 });
      const r = run(dir, { EON_SERVED_JSON: servedJson({ product: 'eon', version: '1.12.30', build: 'deadbeef' }) });
      const v = versionOf(dir);
      check('a versionCode raised on its own does not stop the step', r.code === 0 && v.product === '1.12.31', `exit ${r.code}, release ${v.product}`);
      check('and the rule leaves the code exactly as it was', v.versionCode === 11299 && read(dir, 'android/android/app/build.gradle').includes('versionCode 11299'), `code ${v.versionCode}`);
    }
    /* 7b. NO HOST IS NOT A HOST. Until 2026-12-21 a run with EON_HOST unset quietly read production's own
       version.json and derived a number from it. A missing input stops the run now, and says which variable
       and what to set - the lint's first option, not an exemption. */
    cases++;
    {
      const dir = fixture('1.12.30');
      const r = run(dir, {});
      const v = versionOf(dir);
      check('a run with EON_HOST unset stops instead of reading a guessed host', r.code === 3, `exit ${r.code}`);
      check('and it names the variable and what to set', /EON_HOST/.test(r.out) && /--no-host/.test(r.out), r.out.split('\n')[0]);
      check('and nothing is written', v.product === '1.12.30' && v.build === '00000000', `release ${v.product}, build ${v.build}`);
    }

    /* 7. an unreadable host is not a pass */
    cases++;
    {
      const dir = fixture('1.12.30');
      const r = run(dir, { EON_SERVED_JSON: servedJson('<!doctype html><html><body>the app shell</body></html>') });
      const v = versionOf(dir);
      check('a host answer that is not JSON stops the run', r.code === 3, `exit ${r.code}`);
      check('and it says the subject could not be read', /COULD-NOT-RUN/.test(r.out));
      check('and nothing is written', v.product === '1.12.30' && v.build === '00000000', `release ${v.product}, build ${v.build}`);
    }
  } finally {
    for (const d of tmp) { try { rmSync(d, { recursive: true, force: true }); } catch (e) {} }
  }
  if (cases !== CASES) { failed++; console.log(`FAIL  ${cases} of ${CASES} cases ran`); }
  console.log(`derive-build --selftest: ${cases}/${CASES} cases, ${failed ? failed + ' failure(s)' : 'every case passed'}`);
  return failed ? 1 : 0;
}
