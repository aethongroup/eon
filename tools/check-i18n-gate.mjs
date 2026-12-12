#!/usr/bin/env node
/* The i18n gate: what the app asks for, against what the Arabic pack carries.
 *
 * A missing translation used to be invisible. The lookup falls back to the English key, so an Arabic
 * screen with one English sentence in it looks like a design choice rather than a hole, and nothing
 * compared the two sides. This does the comparison, from an extraction of the call sites rather than a
 * search for English text: L(), T() and the state pill lookup, plus the two data tables whose strings
 * are pack keys (the permission rows and the six starter genomes).
 *
 *   node tools/check-i18n-gate.mjs           # fail on a hole, print the mirror
 *   node tools/check-i18n-gate.mjs --json
 *
 * Fails (exit 1) when:
 *   a key a call site asks for is absent from the Arabic pack
 *   the Arabic pack carries the English key as its own value, for a key that is prose
 *   a language file has no provenance line, or a provenance line has no language file
 *   a language file is missing a key another language file carries
 * Reports, and does not fail, when:
 *   the Arabic pack carries a key no call site and no data table asks for (the dead set, kept countable)
 *   two keys in a pack differ only by case and carry different values (one word, two translations)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.EON_ROOT || path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const pub = path.join(root, 'web/public');
const dir = path.join(pub, 'i18n');
const asJson = process.argv.includes('--json');
/* The self-test needs the gap list as data, not as the ten names a FAIL line prints: it completes its own copy
   of the tree before it judges the gate, and it cannot do that from a truncated report. */
const gapsJson = process.argv.includes('--gaps-json');

const load = (file, name) => { const w = {}; new Function('window', fs.readFileSync(file, 'utf8'))(w); return w[name]; };
const packs = {};
const codes = fs.readdirSync(dir).filter(f => f.endsWith('.js') && f !== 'index.js' && f !== 'provenance.js').map(f => f.slice(0, -3)).sort();
for (const c of codes) packs[c] = load(path.join(dir, c + '.js'), 'EONTR')[c] || {};
const prov = load(path.join(dir, 'provenance.js'), 'EONPROV') || {};

/* ---------- what the app asks for ---------- */
const appFiles = fs.readdirSync(pub).filter(f => f.endsWith('.js') && !fs.statSync(path.join(pub, f)).isDirectory());
const read = f => fs.readFileSync(path.join(pub, f), 'utf8');
const appSrc = appFiles.map(f => ({ f, s: read(f) })).filter(x => !['sw.js'].includes(x.f));

/* a JS single-quoted literal, escapes honoured */
function litAt(s, i) {
  if (s[i] !== "'") return null;
  let j = i + 1, out = '';
  while (j < s.length) {
    const c = s[j];
    if (c === '\\') { out += s[j + 1] === "'" ? "'" : s[j + 1] === '\\' ? '\\' : s[j + 1]; j += 2; continue; }
    if (c === "'") return { value: out, end: j + 1 };
    out += c; j++;
  }
  return null;
}
const asked = new Map();   // key -> where it was asked
for (const { f, s } of appSrc) {
  for (const m of s.matchAll(/(^|[^A-Za-z0-9_$.])(L|T|stT)\(/g)) {
    const open = m.index + m[0].length - 1;
    const lit = litAt(s, open + 1);
    if (lit) { if (!asked.has(lit.value)) asked.set(lit.value, f + ' ' + m[2] + '()'); }
  }
}

/* the data tables whose strings are pack keys, extracted by block so a literal anywhere in them counts. The block
   is found by matching the bracket that follows `var NAME=`, not by looking for a closing line: an array can end
   `\n];` and an object literal `};function ...` on the same line, and a search for one shape silently reads
   nothing when it meets the other. Reading nothing is the dangerous failure here - the gate would then report the
   mapping's keys as unasked and invite someone to delete them, which is exactly what a planted control caught. */
const DATA_TABLES = [
  { name: 'XD', ids: true },        /* entries are [id, [label], [description], platform] */
  { name: 'STARTERS', ids: false },
  { name: 'STATEKEY', ids: false },  /* the values are the pack keys and are lowercase by design */
];
for (const { f, s } of appSrc) {
  for (const { name, ids } of DATA_TABLES) {
    const start = s.indexOf('var ' + name + '=');
    if (start < 0) continue;
    const eq = s.indexOf('=', start);
    let k = eq + 1;
    while (k < s.length && /\s/.test(s[k])) k++;
    const openCh = s[k];
    if (openCh !== '[' && openCh !== '{') continue;
    const closeCh = openCh === '[' ? ']' : '}';
    let depth = 0, inStr = false, esc = false, end = -1;
    for (let j = k; j < s.length; j++) {
      const c = s[j];
      if (inStr) {
        if (esc) { esc = false; continue; }
        if (c === '\\') { esc = true; continue; }
        if (c === '"' || c === "'") inStr = false;
        continue;
      }
      if (c === '"' || c === "'") { inStr = true; continue; }
      if (c === openCh) depth++;
      else if (c === closeCh && --depth === 0) { end = j; break; }
    }
    if (end < 0) continue;
    const block = s.slice(k, end + 1);
    for (let i = 0; i < block.length; i++) {
      const lit = litAt(block, i);
      if (!lit) continue;
      const v = lit.value;
      /* in the permission table a bare lowercase word is an id or a platform, not a label the app asks the pack
         for: camera, mic, geo, web. The labels beside them (Camera, Microphone) are the keys, and those are read.
         A table without ids keeps every literal, because there the lowercase word is the key itself. */
      if (ids && /^[a-z][a-z0-9_-]*$/.test(v)) { i = lit.end - 1; continue; }
      if (/[A-Za-z]/.test(v) && !asked.has(v)) asked.set(v, f + ' data');
      i = lit.end - 1;
    }
  }
}

/* The audit-kind namespace. The feed prints the label for an event as AK(a.k), and AK is L(k) - so the key is
   the bare kind name, and nothing else in the app asks for it. The L()/T() scan above cannot see these, and a
   pack can carry every one of the 408 strings the app asks for by name while an Arabic line still reads
   "<entity> · memory": that is how "memory" shipped. Read the kinds from the two places they are written - the
   second argument to audit() and a literal handed to AK() - and require each one in the Arabic pack. */
const KIND_LIT = /(?:^|[^A-Za-z0-9_$.])audit\([^,()]{0,80}?,\s*'([a-z][a-z_]{1,24})'/g;
const AK_LIT = /(?:^|[^A-Za-z0-9_$.])AK\(\s*'([a-z][a-z_]{1,24})'/g;
const kinds = new Set();
for (const { f, s } of appSrc) {
  for (const m of s.matchAll(KIND_LIT)) { kinds.add(m[1]); if (!asked.has(m[1])) asked.set(m[1], f + ' audit kind'); }
  for (const m of s.matchAll(AK_LIT)) { kinds.add(m[1]); if (!asked.has(m[1])) asked.set(m[1], f + ' AK()'); }
}

/* ---------- the comparison ---------- */
const ar = packs.ar || {};
const arKeys = Object.keys(ar);
const failures = [];
const holes = [...asked.keys()].filter(k => !(k in ar));
if (holes.length) failures.push({ check: 'missing-from-arabic', count: holes.length, keys: holes.slice(0, 20) });

/* named separately from the holes, so the next person can see the namespace was read at all rather than trusting
   that a green tick covered it: a scan that silently found zero kinds would look exactly like a pass. */
const kindHoles = [...kinds].filter(k => !(k in ar));
console.error(`audit kinds: ${kinds.size} read from the app, ${kinds.size - kindHoles.length} in the Arabic pack`);
if (kindHoles.length) failures.push({ check: 'kind-without-arabic', count: kindHoles.length, keys: kindHoles.slice(0, 20) });

/* a prose key whose Arabic value is still the English key: a hole that looks filled */
const SAME_OK = new Set(['EON AI', 'EONP', 'EONP/1.0 tasks and results', 'build', 'online', 'LIVE', 'ON', 'OFF', 'OK', 'IDLE']);
const english = arKeys.filter(k => ar[k] === k && /[A-Za-z]/.test(k) && !SAME_OK.has(k));
if (english.length) failures.push({ check: 'arabic-value-is-english', count: english.length, keys: english.slice(0, 20) });

/* A value identical to its key is not a translation, in any pack, not just Arabic. This check used to look
   only at the Arabic pack, so 192 lifecycle values - state_validating and state_evolving, the states added
   in 1.12.11 - shipped in 96 languages with the key written back as the value, and this gate went green over
   every one of them: it asks whether a key is present, and a key is present. The two shapes that are
   legitimately the same word in both places are a key that is only a brand name (EON, CORTEX) and a key with
   no Latin letter in it at all; everything else is a hole with a value in it. */
const BRAND_ONLY = /^(EON|DATUM|CORTEX|ORION|PRISM|FORGE|LUCID|SENTRIX|REDLINE|EONP)([ /.-][A-Za-z0-9.]*)*$/;
const PROPER = new Set(['Scout', 'Tutor', 'Planner', 'Writer', 'Coach', 'Analyst']);
/* An identifier key is not a word in any language: state_validating has no translation that equals itself, so a
   value that does is the key written back. The other shape is a plain word in every pack at once - a cognate
   lives in a handful of related languages (af:Begin, de:Chat, da:OPTIMAL are real words), while a write-back
   lands in every pack that got the batch. Both are measured here rather than assumed, and the counts are
   printed so the next person can see which rule fired. */
const IDENT_KEY = /^[a-z][a-z0-9]*(_[a-z0-9]+)+$/;
const sameCount = new Map();
for (const c of codes) for (const [k, v] of Object.entries(packs[c])) {
  if (typeof v !== 'string' || v !== k || k.length < 2 || !/[A-Za-z]/.test(k)) continue;
  if (SAME_OK.has(k) || PROPER.has(k) || BRAND_ONLY.test(k)) continue;
  sameCount.set(k, (sameCount.get(k) || 0) + 1);
}
const WRITE_BACK_PACKS = 20;
const sameAsKey = [];
for (const c of codes) {
  for (const [k, v] of Object.entries(packs[c])) {
    if (typeof v !== 'string' || v !== k || k.length < 2) continue;
    if (!/[A-Za-z]/.test(k) || SAME_OK.has(k) || PROPER.has(k) || BRAND_ONLY.test(k)) continue;
    if (IDENT_KEY.test(k) || (sameCount.get(k) || 0) >= WRITE_BACK_PACKS) sameAsKey.push(`${c}:${k}`);
  }
}
if (sameAsKey.length) failures.push({ check: 'value-is-key', count: sameAsKey.length, keys: sameAsKey.slice(0, 20) });

/* the declaration and the files must match each other */
const declared = new Set(Object.keys(prov));
const undeclared = codes.filter(c => !declared.has(c));
const phantom = [...declared].filter(c => c !== 'en' && !codes.includes(c));
if (undeclared.length) failures.push({ check: 'language-without-provenance', count: undeclared.length, keys: undeclared });
if (phantom.length) failures.push({ check: 'provenance-without-language', count: phantom.length, keys: phantom });
const badMode = Object.entries(prov).filter(([c, p]) => !['source', 'hand-written', 'machine-assisted'].includes(p.mode)).map(([c]) => c);
if (badMode.length) failures.push({ check: 'provenance-mode-unknown', count: badMode.length, keys: badMode });
if (prov.ar && prov.ar.mode !== 'hand-written') failures.push({ check: 'arabic-not-declared-hand-written', count: 1, keys: ['ar=' + (prov.ar.mode || 'none')] });

/* every language carries the same keys, so no language silently falls back - except for the gaps named in the
   baseline. A gap is a key the machine pass could not fill: a single word the endpoint echoes back unchanged, or a
   sentence whose product name it translates. The baseline is a list of (locale, key) pairs and it only shrinks: a
   gap that is not in it fails by name, and a baseline entry that is no longer a gap is reported as stale so it
   gets removed rather than sitting there forgiving a future hole. An exemption is invisible; a baseline entry has
   a locale and a key next to it. */
const ref = new Set(arKeys);
const gaps = codes.filter(c => c !== 'ar').map(c => ({ c, keys: [...ref].filter(k => !(k in packs[c])) })).filter(x => x.keys.length);
const gapFile = path.join(root, 'web', 'i18n-missing-keys-baseline.json');   /* the same file the tokens test pins against - one list, not two */
const baselineRaw = fs.existsSync(gapFile) ? JSON.parse(fs.readFileSync(gapFile, 'utf8')) : {};
/* Entries whose key starts with an underscore are notes about the list itself - the reason and the date a
   batch was added - not locales. They are skipped everywhere, or a note would read as a locale with no keys. */
const baseline = Object.fromEntries(Object.entries(baselineRaw).filter(([k]) => !k.startsWith('_')));
const baselinePairs = Object.values(baseline).reduce((n, ks) => n + (Array.isArray(ks) ? ks.length : 0), 0);
/* Printed every run, because a baseline is where honesty goes to die: a list that grows from 17 to 40 pairs
   between two runs has to be visible in the log rather than inferred from a green tick. */
console.error(`baseline: ${baselinePairs} named pair(s) across ${Object.keys(baseline).length} locale(s) - ${baselineRaw._why ? 'reason recorded: ' + String(baselineRaw._why.added || 'undated') : 'no reason recorded for this list'}`);
const newGaps = gaps.flatMap(g => g.keys.filter(k => !(baseline[g.c] || []).includes(k)).map(k => `${g.c}:${k}`));
const stale = Object.entries(baseline).flatMap(([c, ks]) => ks.filter(k => !(gaps.find(g => g.c === c) || { keys: [] }).keys.includes(k)).map(k => `${c}:${k}`));
if (gapsJson) { console.log(JSON.stringify({ gaps, newGaps, stale })); process.exit(0); }

if (stale.length) console.error(`  note: ${stale.length} baseline entr${stale.length === 1 ? 'y is' : 'ies are'} stale (filled since) - remove them: ${stale.slice(0, 6).join(', ')}`);

/* the mirror: pack keys nothing asks for */
const askedLower = new Set([...asked.keys()].map(k => k.toLowerCase().replace(/\s+/g, ' ')));
const allSrcLower = appSrc.map(x => x.s.toLowerCase()).join('\n');

/* One number was saying three different things at once. "language-missing-keys (288)" reads as a
   translation regression, and on 2026-12-11 the language lane could not reproduce it from the packs
   (592 declared keys, 72 missing cells): the number counts pairs, and the pairs are not all the same kind
   of problem. So each gap goes in one of three boxes, and the count that fails is the two boxes that are
   about the product:
     asked   - the product source calls L()/T()/stT() with this key, or a data table carries it. A real
               string with no translation in this locale: a fill, and it is the language lane's.
     unasked - no call site and no data table carries the key. The pack declares a key nothing asks for;
               that is a declaration gap, and the owner is whoever added the key, not a translator.
     harness - the string appears only in tools/ as a test fixture. A check that counts its own scaffolding
               as a missing product key is measuring itself, and that pair must not be in the count at all.
   The split prints every time the check fails, so the red says which of the three it is. */
const toolsText = (() => {
  const tdir = path.join(root, 'tools');
  const out = [];
  const walk = (d) => {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const fp = path.join(d, f.name);
      if (f.isDirectory()) { if (f.name !== 'node_modules') walk(fp); }
      else if (/\.(mjs|js|json|tsv|md)$/.test(f.name)) out.push(fs.readFileSync(fp, 'utf8'));
    }
  };
  try { walk(tdir); } catch (e) {}
  return out.join('\n');
})();
const normKey = (k) => k.toLowerCase().replace(/\s+/g, ' ');
const asksKey = (k) => askedLower.has(normKey(k)) || allSrcLower.includes(normKey(k));
const boxes = { asked: [], unasked: [], harness: [] };
for (const pair of newGaps) {
  const k = pair.slice(pair.indexOf(':') + 1);
  if (asksKey(k)) boxes.asked.push(pair);
  else if (toolsText.includes(k)) boxes.harness.push(pair);
  else boxes.unasked.push(pair);
}
const productGaps = boxes.asked.length + boxes.unasked.length;
if (newGaps.length) {
  const keysOf = (arr) => new Set(arr.map((x) => x.slice(x.indexOf(':') + 1))).size;
  const localesOf = (arr) => new Set(arr.map((x) => x.slice(0, x.indexOf(':')))).size;
  console.log(`  language gaps: ${newGaps.length} pair(s) over ${keysOf(newGaps)} key(s) and ${localesOf(newGaps)} locale(s)`);
  console.log(`    asked   ${String(boxes.asked.length).padStart(4)} pair(s), ${keysOf(boxes.asked)} key(s): the product asks for this key and the locale has no value - a fill, the language lane's`);
  console.log(`    unasked ${String(boxes.unasked.length).padStart(4)} pair(s), ${keysOf(boxes.unasked)} key(s): no call site and no data table carries this key - a declaration gap, not a translation one`);
  console.log(`    harness ${String(boxes.harness.length).padStart(4)} pair(s), ${keysOf(boxes.harness)} key(s): the string exists only in tools/ as a fixture, so it is not a product key and is not counted`);
  if (boxes.harness.length) console.log(`    harness keys: ${[...new Set(boxes.harness.map((x) => x.slice(x.indexOf(':') + 1)))].slice(0, 8).join(' | ')}`);
  const prodKeys = [...new Set([...boxes.asked, ...boxes.unasked].map((x) => x.slice(x.indexOf(':') + 1)))];
  if (prodKeys.length && prodKeys.length <= 12) {
    for (const k of prodKeys) {
      const n = newGaps.filter((x) => x.slice(x.indexOf(':') + 1) === k).length;
      console.log(`    - "${k}" missing from ${n} locale(s)`);
    }
  }
  if (productGaps) failures.push({ check: 'language-missing-keys', count: productGaps, keys: [...boxes.asked, ...boxes.unasked].slice(0, 10) });
  else console.log('    every one of those pairs is a harness fixture, so nothing the product ships is missing a translation');
}
const unused = arKeys.filter(k => {
  const n = k.toLowerCase().replace(/\s+/g, ' ');
  return !askedLower.has(n) && !allSrcLower.includes(n);
});

/* case collisions: two keys in one pack that differ only by case and carry different values. That is one
   English word with two translations in the same language, and which one a screen shows depends on the casing
   of the literal the call site happened to use - L and T match the key exactly, while stT tries the exact key,
   then its uppercase, and then invents a label out of the key itself, so a call site in the wrong case does not
   fail, it gets a different word or an invented one. Case must never be the only thing separating two keys.

   Counted and printed every run, never failed: on the day this was written it listed 35 packs out of 57 that a
   hand-rolled reader could parse, and every pack the gate itself loads carries some. A gate that goes red on that
   many packs on the day it is installed is switched off inside a week, and then it protects nothing. It shrinks
   by deciding, pair by pair, whether the two keys are the same word (collapse the call sites to one key and
   delete the other) or two different labels (make the keys visibly different). */
const collisions = [];
for (const c of codes) {
  const p = packs[c] || {};
  for (const k of Object.keys(p)) {
    const up = k.toUpperCase();
    if (up === k || !(up in p)) continue;
    if (p[k] === p[up]) continue;   /* same value: a duplicate, not a collision */
    /* two kinds, and only one of them is a translation problem. A value and its uppercase are the same word
       written twice - harmless, and collapsing it is mechanical. Two values that differ beyond case are two
       different words for one English key, and that needs a decision. */
    const same = String(p[k]).toLowerCase() === String(p[up]).toLowerCase();
    collisions.push({ c, lo: k, hi: up, loV: p[k], hiV: p[up], kind: same ? 'same-word' : 'two-words' });
  }
}
const collisionLangs = [...new Set(collisions.map(x => x.c))];
const twoWords = collisions.filter(x => x.kind === 'two-words');
const sameWord = collisions.length - twoWords.length;

const report = {
  asked: asked.size, arabicKeys: arKeys.length, languages: codes.length,
  declared: declared.size, unused: unused.length, caseCollisions: collisions.length, caseTwoWords: twoWords.length, failures,
};
const quiet = process.argv.includes('--self-test');
if (quiet) { /* the control below prints its own lines */ }
else if (asJson) { console.log(JSON.stringify({ ...report, unusedKeys: unused, caseKeys: collisions }, null, 1)); }
else {
  console.log(`asked by call sites: ${report.asked}   arabic keys: ${report.arabicKeys}   languages: ${report.languages}   declared: ${report.declared}`);
  if (unused.length) console.log(`\nmirror: ${unused.length} key(s) in the arabic pack that no call site and no data table asks for`);
  for (const u of unused.slice(0, 12)) console.log('   ? ' + u);
  if (collisions.length) {
    console.log(`\ncase: ${collisions.length} key pair(s) in ${collisionLangs.length} language(s) differ only by case and carry different values`);
    console.log(`      ${sameWord} are the same word in two casings (mechanical), ${twoWords.length} are two different words for one key (a decision)`);
    console.log('      which one a screen shows depends on the casing of the literal its call site used - a report, not a failure');
    for (const x of twoWords.slice(0, 12)) console.log(`   ${x.c}  '${x.lo}' = ${x.loV}   '${x.hi}' = ${x.hiV}`);
  }
  if (failures.length) {
    console.log('');
    for (const f of failures) console.log(`FAIL ${f.check} (${f.count}): ${f.keys.join(' | ')}`);
  }
}
/* The control. A gate that has never been seen to fail is a regex with a green light, so this builds a
   copy of the tree, breaks it four ways, and requires the gate to catch each break through the real
   code path (a child process over the copy), then requires the untouched copy to pass. */
if (process.argv.includes('--self-test')) {
  const { execFileSync, spawnSync } = await import('node:child_process');
  const os = await import('node:os');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'i18n-gate-'));
  const copy = path.join(tmp, 'web/public');
  fs.mkdirSync(path.join(copy, 'i18n'), { recursive: true });
  for (const f of fs.readdirSync(pub)) if (f.endsWith('.js')) fs.copyFileSync(path.join(pub, f), path.join(copy, f));
  for (const f of fs.readdirSync(dir)) if (f.endsWith('.js')) fs.copyFileSync(path.join(dir, f), path.join(copy, 'i18n', f));
  /* the gap baseline travels with the copy: the gate reads it from the tree it is pointed at, and without it
     every named gap reads as a fresh hole */
  fs.copyFileSync(path.join(root, 'web', 'i18n-missing-keys-baseline.json'), path.join(tmp, 'web', 'i18n-missing-keys-baseline.json'));
  const self = fileURLToPath(import.meta.url);
  const run = () => spawnSync(process.execPath, [self], { env: { ...process.env, EON_ROOT: tmp }, encoding: 'utf8' });
  const results = [];
  /* The copy is completed before this control judges anything, and that is the fix for a real false alarm: the
     suite used to anchor on the live tree, so its two "must pass" cases failed whenever the product had holes -
     on 2026-12-11 they failed on 288 of them, and its other controls printed ok only because the gate was red for
     an unrelated reason. That is a control reporting on its own noise. A red from this suite must mean the suite
     is broken; a red from the check beside it means the product is.
     Each gap in the copy is filled with a sentinel that is neither English nor the key itself, so it cannot trip
     the holes this suite plants. Only the copy is written - the tree on disk is never touched. */
  const FILL = '\u241f';
  const fillCopy = () => {
    const probe = spawnSync(process.execPath, [self, '--gaps-json'], { env: { ...process.env, EON_ROOT: tmp }, encoding: 'utf8' });
    let gaps = [];
    try { gaps = JSON.parse(probe.stdout).gaps || []; } catch (e) { return 'the copy would not say what it is missing: ' + String(e.message).split('\n')[0]; }
    for (const g of gaps) {
      const f = path.join(copy, 'i18n', g.c + '.js');
      const add = g.keys.map(k => JSON.stringify(k) + ':' + JSON.stringify(FILL)).join(',');
      fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/\}(;?\s*)$/, ',' + add + '}$1'));
    }
    return gaps.reduce((n, g) => n + g.keys.length, 0);
  };
  const filled = fillCopy();
  if (typeof filled === 'string') results.push(['the control can complete its own copy', false, filled]);
  else console.log('the control completed its copy: ' + filled + ' gap(s) filled with a sentinel, so this suite judges the gate and not the tree');
  const ok = run(); results.push(['untouched copy passes', ok.status === 0, ok.stdout.split('\n').filter(l => l.startsWith('FAIL')).slice(0, 1).join('')]);
  const arFile = path.join(copy, 'i18n/ar.js');
  const pristine = fs.readFileSync(arFile, 'utf8');
  const askedKey = [...asked.keys()].find(k => k.length > 6 && !k.includes('"'));
  fs.writeFileSync(arFile, pristine.replace(new RegExp('"' + askedKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '": "[^"]*", '), ''));
  const miss = run(); results.push(['a removed key fails the gate', miss.status === 1 && miss.stdout.includes('missing-from-arabic'), '']);
  fs.writeFileSync(arFile, pristine.replace(new RegExp('("' + askedKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '": )"[^"]*"'), '$1"' + askedKey.replace(/"/g, '\\"') + '"'));
  const eng = run(); results.push(['an english value fails the gate', eng.status === 1 && eng.stdout.includes('arabic-value-is-english'), '']);
  fs.writeFileSync(arFile, pristine);
  /* A value identical to its key in a machine pack is a hole too, and this gate could not see one: it asked
     the Arabic pack alone. Two controls, in both directions - the break has to fail, and the one shape that
     is allowed to look like a break (a key that is only a brand name) has to pass. */
  const deFile = path.join(copy, 'i18n/de.js');
  const dePristine = fs.readFileSync(deFile, 'utf8');
  const escDe = (k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const deKey = Object.keys(packs.de || {}).find(k => IDENT_KEY.test(k) && dePristine.includes('"' + k + '":'));
  if (!deKey) results.push(['a machine pack has a key this control can break', false, 'no usable key in de']);
  else {
    fs.writeFileSync(deFile, dePristine.replace(new RegExp('("' + escDe(deKey) + '": ?)"[^"]*"'), '$1"' + deKey.replace(/"/g, '\\"') + '"'));
    const sameAsKeyRun = run();
    results.push(['a value identical to its key in a machine pack fails the gate', sameAsKeyRun.status === 1 && sameAsKeyRun.stdout.includes('value-is-key'), '']);
    fs.writeFileSync(deFile, dePristine.replace(/\}(;?\s*)$/, ', "CORTEX": "CORTEX"}$1'));
    const brandRun = run();
    results.push(['a brand-only key equal to itself still passes', brandRun.status === 0, brandRun.stdout.split('\n').filter(l => l.startsWith('FAIL')).slice(0, 1).join('')]);
    fs.writeFileSync(deFile, dePristine);
  }
  /* a key that only a data table asks for must be checked too. The gate once read nothing at all from those
     tables and stayed green, so this removes a data-table label and requires the gate to catch it by name. */
  const esc1 = (k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let dataKey = null, dataStripped = null;
  for (const [k, v] of asked) {
    if (!String(v).includes('data')) continue;
    const stripped = pristine.replace(new RegExp('"' + esc1(k) + '": "[^"]*", '), '');
    if (stripped !== pristine) { dataKey = k; dataStripped = stripped; break; }
  }
  if (!dataKey) results.push(['a data-table key is in the asked set', false, 'no removable key was attributed to a data table']);
  else {
    fs.writeFileSync(arFile, dataStripped);
    const dm = run();
    results.push(['a removed data-table key fails the gate', dm.status === 1 && dm.stdout.includes('missing-from-arabic'), '']);
    fs.writeFileSync(arFile, pristine);
  }
  /* The kind namespace is read from audit() and AK(), not from L(), so a gate that reads the pack alone stays
     green while an Arabic line prints an English word. This removes a kind from the copy's Arabic pack and
     requires the gate to name it: the check has to be seen failing on its own namespace, not on the holes
     beside it. */
  let kindName = null, kindStripped = null;
  for (const k of kinds) {
    const stripped = pristine.replace(new RegExp('"' + esc1(k) + '": ?"[^"]*"(, )?'), '');
    if (stripped !== pristine) { kindName = k; kindStripped = stripped; break; }
  }
  if (!kindStripped) results.push(['a kind name is in the arabic pack', false, 'no removable kind entry']);
  else {
    fs.writeFileSync(arFile, kindStripped);
    const kr = run();
    results.push(['a kind with no arabic entry fails the gate', kr.status === 1 && kr.stdout.includes('kind-without-arabic'), '']);
    fs.writeFileSync(arFile, pristine);
  }
  const provFile = path.join(copy, 'i18n/provenance.js');
  /* the lifecycle mapping's keys are written down only in that table, so a mapping value with no pack entry has
     to fail. Without this control the gate could read the table and still not use it. */
  const ejsFile = path.join(copy, 'eon.js');
  const ejsPristine = fs.readFileSync(ejsFile, 'utf8');
  const brokenMap = ejsPristine.replace(/ACTIVE:'state_active'/, "ACTIVE:'state_not_a_key'");
  if (brokenMap === ejsPristine) results.push(['the lifecycle mapping is in the source', false, 'STATEKEY value not found']);
  else {
    fs.writeFileSync(ejsFile, brokenMap);
    const mm = run();
    results.push(['a mapping key with no pack entry fails the gate', mm.status === 1 && mm.stdout.includes('missing-from-arabic'), '']);
    fs.writeFileSync(ejsFile, ejsPristine);
  }
  const provPristine = fs.readFileSync(provFile, 'utf8');
  fs.writeFileSync(provFile, provPristine.replace(/"ar": \{"mode": "hand-written"\}/, '"ar": {"mode": "machine-assisted"}'));
  const mode = run(); results.push(['arabic declared machine fails the gate', mode.status === 1 && mode.stdout.includes('arabic-not-declared-hand-written'), '']);
  fs.writeFileSync(provFile, provPristine);
  /* a gap that is not in the baseline has to fail: the baseline forgives a named hole, not a new one */
  const base = JSON.parse(fs.readFileSync(path.join(root, 'web', 'i18n-missing-keys-baseline.json'), 'utf8'));
  const victim = ['fr', 'it', 'pt', 'nl'].find(c => fs.existsSync(path.join(copy, 'i18n', c + '.js')) && !base[c]);
  if (victim) {
    const vFile = path.join(copy, 'i18n', victim + '.js');
    const vPristine = fs.readFileSync(vFile, 'utf8');
    const vKey = [...asked.keys()].find(k => k.length > 6 && !k.includes('"'));
    /* packs are written compact by the fill tool and spaced by hand elsewhere, so the hole is cut with a pattern
       that does not care which */
    fs.writeFileSync(vFile, vPristine.replace(new RegExp('"' + vKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '": ?"[^"]*", ?'), ''));
    const hole = run(); results.push(['a gap outside the baseline fails the gate', hole.status === 1 && hole.stdout.includes('language-missing-keys'), '']);
    fs.writeFileSync(vFile, vPristine);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  let bad = 0;
  for (const [name, pass, extra] of results) { console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${extra ? ' :: ' + extra : ''}`); if (!pass) bad++; }
  process.exit(bad ? 1 : 0);
}

if (failures.length) process.exit(1);
