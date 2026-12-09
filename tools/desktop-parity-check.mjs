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
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WEB = path.join(root, 'web/public');
const DESK = path.join(root, 'desktop/renderer');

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
export function compare(web, desk) {
  const problems = [];
  const stale = [];
  const a = new Set(walk(web));
  const b = new Set(walk(desk));
  for (const rel of [...a].sort()) if (!b.has(rel)) problems.push(`missing from desktop/renderer: ${rel}`);
  const pagePath = path.join(desk, 'index.html');
  const page = fs.existsSync(pagePath) ? fs.readFileSync(pagePath, 'utf8') : '';
  for (const rel of [...b].sort()) {
    if (a.has(rel)) continue;
    const referenced = page.includes(rel) || page.includes(rel.split('/').pop());
    if (referenced) problems.push(`present only in desktop/renderer and still loaded by index.html: ${rel}`);
    else stale.push(rel);
  }
  for (const rel of [...a].sort()) {
    if (!b.has(rel)) continue;
    const x = normalise(rel, fs.readFileSync(path.join(web, rel)));
    const y = normalise(rel, fs.readFileSync(path.join(desk, rel)));
    if (!x.equals(y)) problems.push(`differs: ${rel} (web ${x.length} B, desktop ${y.length} B)`);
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
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failures === 0 ? 'self-test: 8 cases, 0 failed' : `self-test: ${failures} case(s) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

const { problems, stale } = compare(WEB, DESK);
if (stale.length) console.log(`desktop parity: ${stale.length} stale file(s) in desktop/renderer that index.html does not load: ${stale.join(', ')}`);
if (problems.length) {
  console.error('The desktop package would carry a different web build than the site serves:');
  for (const p of problems.slice(0, 40)) console.error('  ' + p);
  if (problems.length > 40) console.error(`  ... and ${problems.length - 40} more`);
  console.error('\nThe only permitted difference is index.html\'s fingerprint. Run: node tools/sync-builds.mjs');
  process.exit(1);
}
console.log(`desktop parity: ${walk(WEB).length} files compared against web/public, 0 differ (fingerprint normalised)`);
