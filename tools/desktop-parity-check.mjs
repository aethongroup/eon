#!/usr/bin/env node
/* Does the desktop package carry the same web build the site serves?

   desktop/renderer is generated from web/public by tools/sync-builds.mjs, but nothing ran that check
   before a package was built, so 1.12.11 shipped an eon.js that was 35 token-lines behind the site: the
   About page printed five English layer names in the Arabic UI, the header could paint "Sign in" over a
   signed-in button, and the page read who is signed in from a second source. The drift was invisible
   because the tree it was generated from was in sync - only the package was old.

   This compares the two trees file for file. One difference is allowed: the build stamps
   <meta name="fingerprint"> into index.html, so that attribute's value is normalised on both sides
   before the bytes are compared. Everything else must match exactly.

   node tools/desktop-parity-check.mjs            compare web/public with desktop/renderer
   node tools/desktop-parity-check.mjs --self-test planted cases that must fail, and one that must pass

   The same comparison answers the same question about any package that bundles this site. The phone is
   the one that got away with it: eon-android-src packages the site into assets/public, and until now the
   APK build compared six shell files against the copy it had just fetched - both sides of that
   comparison came from the same fetch, so a payload a build behind could never fail it. Point it at the
   two trees instead:

   node tools/desktop-parity-check.mjs --web <site tree> --package <bundled tree> [--label <name>]

   Absent the flags, the defaults above are used, so the desktop gate is unchanged.
*/
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function flag(name) {
  const i = process.argv.indexOf(name);
  if (i < 0) return null;
  const v = process.argv[i + 1];
  if (!v || v.startsWith('--')) throw new Error(name + ' needs a directory');
  return v;
}

const WEB = path.resolve(flag('--web') || path.join(root, 'web/public'));
const DESK = path.resolve(flag('--package') || path.join(root, 'desktop/renderer'));
// What the second tree is called in the output. Named from the flag rather than assumed, because a
// message that says "desktop/renderer" while comparing an APK sends the reader to the wrong tree - which
// is the class of defect this file exists to catch.
const PKG_LABEL = flag('--label') || (flag('--package') ? path.basename(DESK) : 'desktop/renderer');

function walk(dir, base = dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f, base, out);
    else out.push(path.relative(base, f));
  }
  return out.sort();
}

/* The only permitted difference. A missing meta is not normalised away: a page with no fingerprint is a
   page that cannot say which build it is, and that fails like any other drift. */
export function normalise(rel, buf) {
  if (rel !== 'index.html') return buf;
  const s = buf.toString('utf8');
  if (!/<meta name="fingerprint" content="[^"]*">/.test(s)) return buf;
  return Buffer.from(s.replace(/<meta name="fingerprint" content="[^"]*">/, '<meta name="fingerprint" content="*">'), 'utf8');
}

/* The sync only ever copies, so a file deleted from web/public stays in the generated tree. That is stale
   weight, not drift the user can see - unless the page still loads it, in which case the package ships a
   file the site does not have. Those two cases are told apart here rather than lumped into one verdict. */
export function compare(web, desk, label = 'desktop/renderer') {
  const problems = [];
  const stale = [];
  const a = new Set(walk(web));
  const b = new Set(walk(desk));
  for (const rel of [...a].sort()) if (!b.has(rel)) problems.push(`missing from ${label}: ${rel}`);
  const pagePath = path.join(desk, 'index.html');
  const page = fs.existsSync(pagePath) ? fs.readFileSync(pagePath, 'utf8') : '';
  for (const rel of [...b].sort()) {
    if (a.has(rel)) continue;
    const referenced = page.includes(rel) || page.includes(rel.split('/').pop());
    if (referenced) problems.push(`present only in ${label} and still loaded by index.html: ${rel}`);
    else stale.push(rel);
  }
  for (const rel of [...a].sort()) {
    if (!b.has(rel)) continue;
    const x = normalise(rel, fs.readFileSync(path.join(web, rel)));
    const y = normalise(rel, fs.readFileSync(path.join(desk, rel)));
    if (!x.equals(y)) problems.push(`differs: ${rel} (web ${x.length} B, ${label} ${y.length} B)`);
  }
  return { problems, stale };
}

if (process.argv.includes('--self-test')) {
  const tmp = fs.mkdtempSync(path.join(fs.realpathSync('/tmp'), 'dpc-'));
  const mk = (dir, files) => { for (const [rel, body] of Object.entries(files)) { const p = path.join(dir, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body); } };
  const page = (fp) => `<meta name="build" content="0.85">\n<meta name="fingerprint" content="${fp}">\n<script src="eon.js?v=1"></script>\n`;
  let failures = 0;
  const check = (name, files, expectFail) => {
    const w = path.join(tmp, 'w' + Math.random()), d = path.join(tmp, 'd' + Math.random());
    mk(w, files.web); mk(d, files.desk);
    const { problems } = compare(w, d);
    const ok = expectFail ? problems.length > 0 : problems.length === 0;
    if (!ok) failures++;
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${problems.length ? ' -> ' + problems[0] : ''}`);
  };
  check('identical trees pass', { web: { 'index.html': page('aaa'), 'eon.js': 'x' }, desk: { 'index.html': page('aaa'), 'eon.js': 'x' } }, false);
  check('a different fingerprint alone passes', { web: { 'index.html': page('aaa'), 'eon.js': 'x' }, desk: { 'index.html': page('bbb'), 'eon.js': 'x' } }, false);
  check('a stale eon.js fails', { web: { 'index.html': page('aaa'), 'eon.js': 'x2' }, desk: { 'index.html': page('aaa'), 'eon.js': 'x1' } }, true);
  check('a stale pack fails', { web: { 'index.html': page('aaa'), 'i18n/ar.js': 'new' }, desk: { 'index.html': page('aaa'), 'i18n/ar.js': 'old' } }, true);
  check('a file the desktop lacks fails', { web: { 'index.html': page('aaa'), 'eon.css': 'c' }, desk: { 'index.html': page('aaa') } }, true);
  check('a page with no fingerprint fails', { web: { 'index.html': '<meta name="build" content="1">\n' }, desk: { 'index.html': '<meta name="build" content="2">\n' } }, true);
  check('an extra file nothing loads is stale, not drift', { web: { 'index.html': page('aaa') }, desk: { 'index.html': page('aaa'), 'splash.css': 's' } }, false);
  check('an extra file the page still loads fails', { web: { 'index.html': page('aaa') }, desk: { 'index.html': page('aaa') + '<script src="ghost.js"></script>', 'ghost.js': 'g' } }, true);
  // The flags have to be proven the way the trees are: a comparison that cannot go red on a stale
  // payload is not a comparison, and the APK gate is the caller that depends on it.
  const cli = (name, files, expectFail) => {
    const w = path.join(tmp, 'cw' + Math.random()), d = path.join(tmp, 'cp' + Math.random());
    mk(w, files.web); mk(d, files.pkg);
    let code = 0;
    try {
      execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--web', w, '--package', d, '--label', 'apk assets/public'], { encoding: 'utf8', stdio: 'pipe' });
    } catch (e) {
      code = e.status === undefined ? 99 : e.status;
    }
    const ok = expectFail ? code === 1 : code === 0;
    if (!ok) failures++;
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  --web/--package: ${name} (exit ${code})`);
  };
  cli('identical trees pass', { web: { 'index.html': page('aaa'), 'eon.js': 'x' }, pkg: { 'index.html': page('aaa'), 'eon.js': 'x' } }, false);
  cli('a stale payload fails through the flags', { web: { 'index.html': page('aaa'), 'eon.js': 'new' }, pkg: { 'index.html': page('aaa'), 'eon.js': 'old' } }, true);
  cli('a payload one file behind fails through the flags', { web: { 'index.html': page('aaa'), 'eon.js': 'x', 'layerT.js': 't' }, pkg: { 'index.html': page('aaa'), 'eon.js': 'x' } }, true);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failures === 0 ? 'self-test: 11 cases, 0 failed' : `self-test: ${failures} case(s) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

const { problems, stale } = compare(WEB, DESK, PKG_LABEL);
if (stale.length) console.log(`${PKG_LABEL} parity: ${stale.length} stale file(s) in ${PKG_LABEL} that index.html does not load: ${stale.join(', ')}`);
if (problems.length) {
  console.error(`The package in ${PKG_LABEL} would carry a different web build than ${path.basename(WEB)}:`);
  for (const p of problems.slice(0, 40)) console.error('  ' + p);
  if (problems.length > 40) console.error(`  ... and ${problems.length - 40} more`);
  console.error('\nThe only permitted difference is index.html\'s fingerprint. Run: node tools/sync-builds.mjs');
  process.exit(1);
}
console.log(`${PKG_LABEL} parity: ${walk(WEB).length} files compared against ${path.basename(WEB)}, 0 differ (fingerprint normalised)`);
