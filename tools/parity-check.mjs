#!/usr/bin/env node
/* Does the app the user can install carry everything the site carries?

   The phone build is a wrapper around a bundled copy of the web payload, so parity is not a porting
   question: it is whether the APK was rebuilt after the last web change. This compares the payload
   inside the shipped APK with the live build.

   Three things are compared, because each one hides a different fault:

   1. THE MARKERS. Named functions present on one side and not the other. Found by diffing the two eon.js
      files, never from a list kept by hand, because a hand-kept list rots exactly the way the app does.

   2. THE PACKS. A hash of the i18n directory, computed here from the payload's own bytes, then held
      against the payload's own version.json and against the hash the live site publishes. This exists
      because of a real miss: 240 sentences were fixed in the translations, and a check that read the
      build stamp, the markers and the number of locale files printed IN PARITY while the shipped app
      carried the old sentences. A translation fix moves no marker and changes no file count.
      The payload's claim about itself is checked separately from the payload's agreement with the site:
      an app whose version.json does not describe its own bytes is a different fault from an app that is
      behind the site, and it gets its own message.

   3. THE FINGERPRINT. The hash of the whole payload the site published when the app was built, carried
      inside the app and compared with the live one. This is what catches a web change that is neither a
      marker nor a pack.

   An absent or empty value never passes. A payload with no version.json, a site that publishes no pack
   hash, a field that is not a string: each fails, or is named out loud, in its own words. A check that can
   be satisfied by a missing value is worse than no check.

   node tools/parity-check.mjs [--apk path.apk | --apk-url url] [--live https://aethon-eon.pages.dev]
   node tools/parity-check.mjs --self-test
*/
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, existsSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { packFingerprint } from './sync-builds.mjs';

/* A marker is a named function: declared, or assigned to a name. Minified locals are short and get
   renamed between builds, so counting variables produced 60 lines of noise and buried the real ones;
   a named function survives minification and is exactly what a screen or a behaviour is built from. */
const markers = (s) => {
  const out = new Set();
  for (const m of s.matchAll(/\bfunction\s+([A-Za-z_$][\w$]{2,})\s*\(/g)) out.add(m[1]);
  for (const m of s.matchAll(/([A-Za-z_$][\w$]{2,})\s*=\s*function\s*\(/g)) out.add(m[1]);
  return out;
};
const stamp = (s) => ({ build: (s.match(/var VER='([^']+)'/) || [])[1] || '?', product: (s.match(/var RELEASE='([^']+)'/) || [])[1] || '?' });
const localeCount = (d) => (existsSync(d) ? readdirSync(d).length : 0);
const str = (v) => (typeof v === 'string' && v.length > 0 ? v : null);

/* THE ID'S WIDTH IS THE ONE DIFFERENCE THAT IS NOT A DIFFERENT PAYLOAD.
 *
 * The content id was eight hex until eon 8d30a4d made it twelve, so an APK cut before that records the eight
 * it was stamped with while the site derives twelve from the same bytes. Measured 2026-12-28: the served APK
 * carried a76bb431, the site published a76bb431204e, and the two payloads' eon.js files were byte-identical
 * once the id inside them was normalised - zero differing bytes, and the same i18n pack hash on both sides.
 * A check that calls that "the app is behind" produces a verdict it cannot support, and a gate that reds on a
 * number getting wider is a gate people learn to skip.
 *
 * So: one id is a prefix of the other, the shorter is at least eight hex characters, and both are hex. That is
 * the same payload written at two widths. Anything else is a different payload.
 *
 * THE RELEASE STAMP IS THE SECOND THING THIS RULE NORMALISES, AND FOR THE SAME REASON. A site deploy moves
 * the release number and writes it into the payload, so a comparison that reds on the number alone demands a
 * new APK for bytes that did not change - which is exactly the cut the 2026-12-23 policy stopped making. The
 * content hash, the packs and the named markers are the gate; the numbers are printed on the report so nobody
 * reads a normalised comparison as "the app is current".
 */
const MIN_ID_HEX = 8;
export function samePayloadId(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length < MIN_ID_HEX) return false;
  if (!/^[0-9a-f]+$/i.test(short)) return false;
  return long.toLowerCase().startsWith(short.toLowerCase());
}

/* Compare one payload directory with the live site's /version.json and the live eon.js.
   Returns { problems, notes, lines } - problems are failures, notes are things the reader must see. */
export function comparePayload(payload, liveVersion, liveEonJs, where = 'the shipped app', readAt = null) {
  const problems = [];
  const notes = [];
  const lines = [];
  let packsCompared = false;
  const eonPath = join(payload, 'eon.js');
  if (!existsSync(eonPath)) {
    problems.push(`${where} carries no eon.js, so nothing about its payload can be compared`);
    return { problems, notes, lines, packsCompared };
  }
  const app = readFileSync(eonPath, 'utf8');
  const web = typeof liveEonJs === 'string' ? liveEonJs : '';
  if (!web) problems.push('the live site served no eon.js, so there is nothing to compare the app against');

  /* the payload's own description of itself */
  let pv = null;
  const vjPath = join(payload, 'version.json');
  if (!existsSync(vjPath)) {
    problems.push(`${where} carries no version.json, so which payload it was built from, and which packs it holds, cannot be compared`);
  } else {
    try { pv = JSON.parse(readFileSync(vjPath, 'utf8')); }
    catch (e) { problems.push(`${where}'s version.json is not readable JSON (${e.message}), so its packs cannot be compared`); }
  }
  const lv = liveVersion && typeof liveVersion === 'object' ? liveVersion : null;
  if (!lv) problems.push('the live site served no readable /version.json, so there is no published pack hash or fingerprint to compare against');

  const A = markers(app), W = markers(web);
  const sa = stamp(app), sw = stamp(web);
  const onlyApp = [...A].filter((x) => !W.has(x)).sort();
  const onlyWeb = [...W].filter((x) => !A.has(x)).sort();

  lines.push(`${where} : build ${sa.build}, product ${sa.product}, ${localeCount(join(payload, 'i18n'))} locale files`);
  /* WHEN the site was read, not just what it said. A gate that grades the app against a reading taken
     before the deploy landed reports a stale site as drift in the app. The reading is honest either
     way; without its time it cannot be told apart from a real mismatch. */
  if (lv) lines.push(`live site           : build ${lv.build || '?'}, product ${lv.version || '?'}${readAt ? ` (read at ${readAt})` : ' (read time not recorded)'}`);
  if (web) lines.push(`markers             : ${A.size} in the app, ${W.size} live`);

  if (sa.build !== '?' && sw.build !== '?' && !samePayloadId(sa.build, sw.build)) {
    problems.push(`the app is build ${sa.build} and the site is build ${sw.build}${readAt ? ` (the site was read at ${readAt})` : ' (the site read time was not recorded)'}`);
  } else if (sa.build !== '?' && sw.build !== '?' && sa.build !== sw.build) {
    lines.push(`build id            : ${sa.build} in the app, ${sw.build} on the site - the same id at two widths, ${sa.build.length} and ${sw.build.length} hex, which is the one difference this rule reads as the same payload`);
  }
  /* THE RELEASE NUMBER IS PRINTED, NOT GRADED. The app is a release behind whenever the site has deployed since
     the APK was cut, and the payload is usually the same bytes with a new number written into it - so grading
     it would demand a release for unchanged content. It is a fact on the report instead: named on its own line,
     with the reason it is not the gate, so a reader cannot mistake a normalised comparison for a current app. */
  if (sa.product !== '?' && sw.product !== '?' && sa.product !== sw.product) {
    lines.push(`release             : ${sa.product} in the app, ${sw.product} on the site - the app is one release behind, and this gate reads the content hash and the markers, not the number${readAt ? ` (the site was read at ${readAt})` : ''}`);
  }
  if (onlyWeb.length) {
    lines.push(`on the site, not in the app (${onlyWeb.length}): ${onlyWeb.join(', ')}`);
    problems.push(`${onlyWeb.length} named function(s) exist on the site and not in the app: ${onlyWeb.join(', ')}`);
  }
  if (onlyApp.length) {
    lines.push(`in the app, not on the site (${onlyApp.length}): ${onlyApp.join(', ')}`);
    problems.push(`${onlyApp.length} named function(s) exist in the app and not on the site: ${onlyApp.join(', ')}`);
  }

  /* the packs: computed from the payload's bytes, then held against the payload's claim, then the site */
  const i18nDir = join(payload, 'i18n');
  if (!existsSync(i18nDir)) {
    problems.push(`${where} carries no i18n directory, so its packs cannot be compared`);
  } else if (pv) {
    const appPacks = packFingerprint(payload);
    const declared = str(pv.packs);
    const livePacks = lv ? str(lv.packs) : null;
    lines.push(`packs               : ${appPacks} in the app${declared ? ` (version.json says ${declared})` : ', version.json declares none'}${livePacks ? `, ${livePacks} live` : ', the site publishes none'}`);
    if (!declared && !livePacks) {
      /* both sides predate the field: nothing is being hidden, and the note says the packs went uncompared */
      notes.push('neither the app nor the site carries a pack hash yet, so the packs were not compared - the fingerprint and the markers still were');
    } else if (!declared) {
      problems.push(`${where} predates the pack hash: its version.json names none, and the site publishes ${livePacks}, so the app is behind a site it cannot be checked against`);
    } else if (declared !== appPacks) {
      problems.push(`${where}'s version.json says its packs hash to ${declared}, and its own pack bytes hash to ${appPacks}: the app does not describe itself`);
    } else if (!livePacks) {
      notes.push('the live site publishes no pack hash yet, so the app packs were only checked against the app');
    } else if (appPacks !== livePacks) {
      problems.push(`the app packs are not the site packs: the app bytes hash to ${appPacks}, the site publishes ${livePacks}`);
    } else {
      packsCompared = true;
    }
  }

  /* the payload the app was built from */
  const appFp = pv ? str(pv.fingerprint) : null;
  const liveFp = lv ? str(lv.fingerprint) : null;
  if (pv) {
    if (!appFp) problems.push(`${where}'s version.json names no payload fingerprint, so which payload it was built from cannot be compared`);
    else if (!liveFp) problems.push('the live site publishes no payload fingerprint, so there is nothing to compare the app fingerprint against');
    else if (!samePayloadId(appFp, liveFp)) problems.push(`the app was built from a different payload than the site is serving: the app carries ${appFp}, the site publishes ${liveFp}`);
    else if (appFp !== liveFp) lines.push(`fingerprint         : ${appFp} in the app, ${liveFp} on the site - the same id at two widths, ${appFp.length} and ${liveFp.length} hex`);
    else lines.push(`fingerprint         : ${appFp}, the same payload the site publishes`);
  }
  return { problems, notes, lines, packsCompared };
}

async function fetchLive(live) {
  /* taken before the first request, so it is a lower bound on the age of both readings */
  const readAt = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const get = async (p) => {
    const res = await fetch(live + p + (p.includes('?') ? '&' : '?') + 'parity=' + Date.now(), { headers: { 'cache-control': 'no-cache' } });
    if (!res.ok) throw new Error(`${p} answered ${res.status}`);
    return res.text();
  };
  let eonJs = '';
  try { eonJs = await get('/eon.js'); } catch (e) { console.error('live eon.js: ' + e.message); }
  let version = null;
  try {
    const body = await get('/version.json');
    /* a static host answers 200 with HTML for a route it does not have, so the shape is the check */
    version = JSON.parse(body);
  } catch (e) { console.error('live /version.json: ' + e.message); }
  return { eonJs, version, readAt };
}

async function main() {
  const args = process.argv.slice(2);
  const flag = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
  const live = flag('live', 'https://aethon-eon.pages.dev').replace(/\/$/, '');
  let apk = flag('apk', null);
  const apkUrl = flag('apk-url', null);
  if (!apk && apkUrl) {
    const out = join(mkdtempSync(join(tmpdir(), 'eon-apk-')), 'app.apk');
    execFileSync('curl', ['-sSL', apkUrl, '-o', out], { stdio: 'inherit' });
    apk = out;
  }
  if (!apk || !existsSync(apk)) { console.error('need --apk <file> or --apk-url <url>'); process.exit(2); }
  const dir = mkdtempSync(join(tmpdir(), 'eon-payload-'));
  execFileSync('unzip', ['-o', '-q', apk, 'assets/public/*', '-d', dir]);
  const payload = join(dir, 'assets/public');
  const { eonJs, version, readAt } = await fetchLive(live);
  const { problems, notes, lines, packsCompared } = comparePayload(payload, version, eonJs, 'the shipped app', readAt);
  for (const l of lines) console.log(l);
  for (const n of notes) console.log('note: ' + n);
  if (problems.length) {
    console.log('');
    for (const p of problems) console.log('DRIFT: ' + p);
    console.log('\nDRIFT: the installable app does not carry what the site carries. Rebuild the APK from the current payload.');
    process.exit(1);
  }
  /* the sentence says what was actually compared, not what the check can compare in principle */
  console.log('\nIN PARITY: the shipped app carries the live build' + (packsCompared ? ' and the live packs' : '') + ', built from the payload the site publishes.');
}

/* The check has to break at the level it sets, so each control plants the fault the check claims to catch. */
function selfTest() {
  let fails = 0;
  const ok = (cond, msg) => { if (!cond) { console.error('FAIL ' + msg); fails++; } else console.log('ok   ' + msg); };
  const mk = (opts = {}) => {
    const dir = mkdtempSync(join(tmpdir(), 'eon-fixture-'));
    mkdirSync(join(dir, 'i18n'), { recursive: true });
    writeFileSync(join(dir, 'eon.js'), `var VER='${opts.ver || '0.84'}';var RELEASE='1.12.10';function alpha(){}\n`);
    writeFileSync(join(dir, 'i18n', 'a.js'), 'window.EONTR={};\n' + (opts.salt || ''));
    writeFileSync(join(dir, 'i18n', 'b.js'), 'window.EONTR={};\n');
    const packs = packFingerprint(dir);
    writeFileSync(join(dir, 'version.json'), JSON.stringify({ product: 'eon', version: opts.version || '1.12.10', build: '0.84', fingerprint: opts.fingerprint || 'aaaa1111', packs: opts.declaredPacks === undefined ? packs : opts.declaredPacks }));
    return { dir, packs };
  };
  const eon = "var VER='0.84';var RELEASE='1.12.10';function alpha(){}\n";
  const live = (packs, fp = 'aaaa1111') => ({ product: 'eon', version: '1.12.10', build: '0.84', fingerprint: fp, packs });

  { const f = mk(); const r = comparePayload(f.dir, live(f.packs), eon);
    ok(r.problems.length === 0, 'an untouched payload is in parity' + (r.problems.length ? ' :: ' + r.problems[0] : '')); }
  { const f = mk(); writeFileSync(join(f.dir, 'i18n', 'a.js'), 'window.EONTR={"x":"y"};\n');
    const r = comparePayload(f.dir, live(f.packs), eon);
    ok(r.problems.some((p) => p.includes('does not describe itself')), 'a pack changed after the app described itself fails, naming the app own version.json'); }
  { const f = mk(); const other = mk({ salt: 'window.EONTR["a"]={"x":"y"};\n' });
    const r = comparePayload(f.dir, live(other.packs), eon);
    ok(r.problems.some((p) => p.includes('not the site packs')), 'packs that are not the site packs fail, naming the packs'); }
  { const f = mk(); const r = comparePayload(f.dir, live(f.packs, 'bbbb2222'), eon);
    ok(r.problems.some((p) => p.includes('built from a different payload')), 'a different payload fingerprint fails, naming the payload'); }
  /* THE WIDTH CASES. An id that grew from eight hex to twelve is the same id, and the release number is not. */
  const idEon = (id, release = '1.12.10') => `var VER='${id}';var RELEASE='${release}';function alpha(){}\n`;
  { const f = mk({ ver: 'aaaa1111' }); const r = comparePayload(f.dir, live(f.packs, 'aaaa11112222'), idEon('aaaa11112222'));
    ok(r.problems.length === 0, 'an id recorded at eight hex and published at twelve is the same payload' + (r.problems.length ? ' :: ' + r.problems[0] : ''));
    ok(r.lines.filter((l) => l.includes('two widths')).length === 2, 'both the build id and the fingerprint lines name the two widths they compared, so a reader sees what was folded'); }
  { const f = mk({ ver: 'bbbb2222' }); const r = comparePayload(f.dir, live(f.packs, 'aaaa11112222'), idEon('aaaa11112222'));
    ok(r.problems.some((p) => p.includes('built from a different payload')) || r.problems.some((p) => p.includes('the app is build bbbb2222')),
      'an id that is not a prefix of the site id is a different payload, whatever its length'); }
  { const f = mk({ fingerprint: 'aaaa11', ver: 'aaaa11' }); const r = comparePayload(f.dir, live(f.packs, 'aaaa11112222'), idEon('aaaa11112222'));
    ok(r.problems.some((p) => p.includes('built from a different payload')), 'a six-hex id is too short to be read as the same id at a narrower width'); }
  { const f = mk({ ver: 'aaaa1111' }); const r = comparePayload(f.dir, live(f.packs, 'aaaa11112222'), idEon('aaaa11112222', '1.12.11'));
    ok(r.problems.length === 0, 'the same payload one release behind is in parity on content' + (r.problems.length ? ' :: ' + r.problems[0] : ''));
    ok(r.lines.some((l) => l.includes('1.12.10 in the app, 1.12.11 on the site') && l.includes('one release behind')),
      'the release drift is printed as its own line naming both numbers, so a normalised comparison is not read as a current app'); }
  { const f = mk({ declaredPacks: null }); const r = comparePayload(f.dir, live(f.packs), eon);
    ok(r.problems.some((p) => p.includes('predates the pack hash')), 'a payload with no pack hash fails in its own words when the site publishes one'); }
  { const f = mk({ declaredPacks: null }); const r = comparePayload(f.dir, { product: 'eon', version: '1.12.10', build: '0.84', fingerprint: 'aaaa1111' }, eon);
    ok(r.problems.length === 0 && r.notes.some((n) => n.includes('neither the app nor the site')), 'an app and a site that both predate the pack hash are named as uncompared, not failed and not silently passed'); }
  { const f = mk(); rmSync(join(f.dir, 'version.json')); const r = comparePayload(f.dir, live(f.packs), eon);
    ok(r.problems.some((p) => p.includes('carries no version.json')), 'a payload with no version.json fails in its own words'); }
  { const f = mk(); const r = comparePayload(f.dir, { product: 'eon', version: '1.12.10', build: '0.84', fingerprint: 'aaaa1111' }, eon);
    ok(r.problems.length === 0 && r.notes.some((n) => n.includes('publishes no pack hash')), 'a site with no pack hash yet is named out loud, not silently passed'); }
  { const f = mk(); const r = comparePayload(f.dir, live(f.packs), eon.replace('function alpha', 'function beta'));
    ok(r.problems.some((p) => p.includes('named function')), 'a marker on one side and not the other still fails'); }
  { const f = mk(); const r = comparePayload(f.dir, live(f.packs), eon, 'the shipped app', '2026-12-14T06:01:49Z');
    ok(r.problems.length === 0 && r.lines.some((l) => l.includes('read at 2026-12-14T06:01:49Z')), 'the live-site line carries when the site was read'); }
  { const f = mk(); const r = comparePayload(f.dir, { ...live(f.packs), build: '9fa375e' }, eon.replace("var VER='0.84'", "var VER='e0c941ba'"), 'the shipped app', '2026-12-14T06:01:49Z');
    ok(r.problems.some((p) => p.includes('the site was read at 2026-12-14T06:01:49Z')), 'a build mismatch names the time the site was read, so a stale reading is not read as drift'); }
  { const f = mk(); const r = comparePayload(f.dir, live(f.packs), eon, 'the shipped app', null);
    ok(r.lines.some((l) => l.includes('read time not recorded')), 'a caller that records no read time says so rather than implying the reading is current'); }
  if (fails) { console.error(`\n${fails} control(s) failed`); process.exit(1); }
  console.log('\nall parity controls pass');
}

if (process.argv.includes('--self-test')) selfTest();
else await main();
