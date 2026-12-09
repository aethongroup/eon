#!/usr/bin/env node
/* What each pack does not translate, and where it shows.

   1.12.11 printed five English layer names on the About page in the Arabic UI. Nothing was mistranslated:
   the page asked T('GENESIS') while every pack keys the name "Genesis", T() found nothing and returned the
   key, and the fallback is silent by design. Any of the 97 packs can miss any key the same way, and until
   now nothing anywhere counted it.

   Two numbers per pack, because they are different faults:
     MISSING  - a key another pack translates and this one has no entry for: T() prints English.
     ENGLISH  - an entry whose value is the English source: it was translated to itself, so it also prints English.

   Both are reported per surface, because "1,400 strings" is not actionable and "the About page's layer
   names" is. A surface is the view function a key is used in, read from eon.js (data-i="key" and T('key')),
   never from a list kept by hand.

   node tools/i18n-coverage.mjs [--json] [--strict]
   node tools/i18n-coverage.mjs --self-test
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PACKS = path.join(root, 'web/public/i18n');
const EONJS = path.join(root, 'web/public/eon.js');

/* A pack is a file that assigns window.EONTR. Anything else in the directory (eon.js in a test fixture, a
   future helper) is skipped rather than evaluated: evaluating app code to read translations is how a report
   tool starts throwing ReferenceError. */
function loadPack(file) {
  const src = fs.readFileSync(file, 'utf8');
  if (!/window\.EONTR/.test(src)) return null;
  const ctx = { EONTR: {} };
  try { new Function('window', src)(ctx); } catch (e) { return null; }
  const lang = Object.keys(ctx.EONTR)[0];
  if (!lang) return null;
  return { lang, map: ctx.EONTR[lang] || {} };
}

function loadPacks(dir) {
  const out = [];
  for (const f of fs.readdirSync(dir).sort()) {
    if (!f.endsWith('.js') || f === 'index.js' || f === 'provenance.js') continue;
    const got = loadPack(path.join(dir, f));
    if (got) out.push({ file: f, lang: got.lang, map: got.map });
  }
  return out;
}

/* Which view a key is used in. The scan walks eon.js once, remembers the last function it entered, and
   attributes every quoted key it meets to that function. Keys used at top level land in "app". */
export function surfaces(jsPath) {
  const src = fs.readFileSync(jsPath, 'utf8');
  const map = new Map();
  const fnRe = /function\s+([A-Za-z_$][\w$]*)\s*\(/g;
  const keyRe = /data-i="([^"]+)"|T\(\s*'([^']+)'\s*\)|T\(\s*"([^"]+)"\s*\)/g;
  const events = [];
  let m;
  while ((m = fnRe.exec(src))) events.push({ at: m.index, fn: m[1] });
  events.sort((a, b) => a.at - b.at);
  let cursor = 0, current = 'app';
  const surfaceAt = (pos) => {
    while (cursor < events.length && events[cursor].at <= pos) { current = events[cursor].fn; cursor++; }
    return current;
  };
  while ((m = keyRe.exec(src))) {
    const key = m[1] || m[2] || m[3];
    const s = surfaceAt(m.index);
    if (!map.has(key)) map.set(key, s);
  }
  return map;
}

/* Every literal a call site asks a pack for, with the name of the function that asks. `T('GENESIS')` while the
   packs key "Genesis" is the case that beat every gate we had: nothing is missing, the lookup misses by one
   character, and the fallback prints English forever. A key handed to a helper that bridges case forms on
   purpose (layerT, stT) is recorded as bridged, not as a near miss, because there the difference is the fix. */
export function callSites(jsPath) {
  const src = fs.readFileSync(jsPath, 'utf8');
  const asks = [];
  const bridged = new Set();
  for (const m of src.matchAll(/([A-Za-z_$][\w$]*)\s*\(\s*'([^']+)'\s*\)/g)) {
    const fn = m[1], key = m[2];
    if (/(^|_)(layerT|stT)$/.test(fn) || fn === 'layerT' || fn === 'stT') { bridged.add(key); continue; }
    if (fn === 'T') asks.push(key);
  }
  for (const m of src.matchAll(/data-i="([^"]+)"/g)) asks.push(m[1]);
  /* Not every key is passed as a literal argument: the About page's layer names are a table of literals that
     the render hands to T() as a variable, so T('GENESIS') never appears and a scan of call arguments finds
     nothing. Every single-quoted literal is treated as a candidate key - a few false positives, and the only
     way this instrument sees the case that started it. */
  /* Only literals shaped like a display string: trimmed, starting with a capital letter or containing a space.
     Without that filter the list fills with object field names ('name', 'purpose', 'home') and the report
     becomes the noise it was meant to cut through. */
  /* A literal that still contains a quote or a backslash is an artefact of scanning minified source, not a
     display string: it shows up as `squad "` and `" mission:`. Excluded here rather than left in the findings,
     because a report where three of ten entries are known noise teaches people to skim the other seven. */
  const literals = [...new Set([...src.matchAll(/'([^'\\\n]{2,80})'/g)].map((m) => m[1].trim()))]
    .filter((s) => s && (/^[A-Z]/.test(s) || / /.test(s)) && !/["\\]/.test(s));
  return { asks: [...new Set(asks)], literals, bridged };
}

const squash = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/* A near miss is a call site whose key is absent but whose case, spacing or one character is not. Anything
   else absent is unresolved: a key no pack carries and nothing resembles, which is a different bug. */
export function nearMisses(asks, refKeys, bridged = new Set()) {
  const near = [];
  const unresolved = [];
  for (const key of asks) {
    if (refKeys.has(key) || bridged.has(key)) continue;
    const k = squash(key);
    /* A difference of surrounding whitespace is not a near miss; it is the same string spelled the same way,
       and folding it in here would bury the case differences under "Run failed:" against "Run failed: ". */
    const hit = [...refKeys].find((r) => r !== key && r.trim() !== key.trim() && (squash(r) === k || (r.toLowerCase() === key.toLowerCase())));
    if (hit) near.push({ asks: key, packs: hit });
    else unresolved.push(key);
  }
  return { near, unresolved };
}

export function coverage(packs, keySurface) {
  const ref = new Set();
  for (const p of packs) for (const k of Object.keys(p.map)) ref.add(k);
  const rows = [];
  for (const p of packs) {
    if (p.lang === 'en') continue;
    const missing = [];
    const english = [];
    for (const k of ref) {
      if (!(k in p.map)) missing.push(k);
      else if (String(p.map[k]).trim() === k.trim()) english.push(k);
    }
    rows.push({ lang: p.lang, file: p.file, keys: Object.keys(p.map).length, missing, english });
  }
  const bySurface = new Map();
  const add = (surface, row, kind) => {
    if (!bySurface.has(surface)) bySurface.set(surface, new Map());
    const per = bySurface.get(surface);
    if (!per.has(row.lang)) per.set(row.lang, { missing: 0, english: 0 });
    per.get(row.lang)[kind]++;
  };
  for (const row of rows) {
    for (const k of row.missing) add(keySurface.get(k) || 'unattributed', row, 'missing');
    for (const k of row.english) add(keySurface.get(k) || 'unattributed', row, 'english');
  }
  return { refSize: ref.size, rows, bySurface };
}

if (process.argv.includes('--self-test')) {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync('/tmp'), 'i18n-'));
  fs.writeFileSync(path.join(dir, 'eon.js'), `T('Loose')
T('GENESIS')
T('Zzz')
layerT('Governance')
function vAbout(){return '<b data-i="Genesis">'+T('Genesis')+'</b>'}
function vNav(){return T('Cancel')+T('Stray')}`);
  const pack = (lang, map) => { fs.writeFileSync(path.join(dir, lang + '.js'), `window.EONTR=window.EONTR||{};window.EONTR["${lang}"]=${JSON.stringify(map)};`); };
  pack('en', { Genesis: 'Genesis', Cancel: 'Cancel', Loose: 'Loose', Stray: 'Stray' });
  pack('ar', { Genesis: 'التكوين', Cancel: 'إلغاء' });                    // Loose and Stray missing
  pack('de', { Genesis: 'Genesis', Cancel: 'Abbrechen', Loose: 'Loose', Stray: 'Streu' }); // Genesis and Loose render as English
  pack('fr', { Genesis: 'Genèse', Cancel: 'Annuler', Loose: 'Libre', Stray: 'Égaré' });    // complete
  const packs = loadPacks(dir);
  const ks = surfaces(path.join(dir, 'eon.js'));
  const { asks, bridged } = callSites(path.join(dir, 'eon.js'));
  const ref = new Set(packs.flatMap((p) => Object.keys(p.map)));
  const { near, unresolved } = nearMisses(asks, ref, bridged);
  const { rows, bySurface } = coverage(packs, ks);
  const ar = rows.find((r) => r.lang === 'ar');
  const de = rows.find((r) => r.lang === 'de');
  const fr = rows.find((r) => r.lang === 'fr');
  const at = (s, l) => (bySurface.get(s) && bySurface.get(s).get(l)) || { missing: 0, english: 0 };
  const cases = [
    ['a missing key is counted for that pack', ar.missing.length === 2],
    ['a value equal to its English key is counted as English', de.english.length === 2],
    ['a complete pack reports nothing', fr.missing.length === 0 && fr.english.length === 0],
    ['a miss is attributed to the view function that uses it', at('vNav', 'ar').missing === 1],
    ['a top-level key is attributed to app', at('app', 'ar').missing === 1],
    ['an English value is attributed to the view that shows it', at('vAbout', 'de').english === 1],
    ['a call site one character from a pack key is a near miss, not a miss', near.length === 1 && near[0].asks === 'GENESIS' && near[0].packs === 'Genesis'],
    ['a key a case-bridging helper handles is not reported as a near miss', !near.some((n) => n.asks === 'Governance')],
    ['an absent key nothing resembles is unresolved, not a near miss', unresolved.includes('Zzz') && !near.some((n) => n.asks === 'Zzz')],
  ];
  let bad = 0;
  for (const [name, ok] of cases) { if (!ok) bad++; console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}`); }
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(bad === 0 ? `self-test: ${cases.length} cases, 0 failed` : `self-test: ${bad} case(s) FAILED`);
  process.exit(bad === 0 ? 0 : 1);
}

const packs = loadPacks(PACKS);
const keySurface = surfaces(EONJS);
const { refSize, rows, bySurface } = coverage(packs, keySurface);
const ref = new Set();
for (const p of packs) for (const k of Object.keys(p.map)) ref.add(k);
const json = process.argv.includes('--json');
if (json) {
  const out = rows.map((r) => ({ lang: r.lang, missing: r.missing.length, english: r.english.length, missingKeys: r.missing.slice(0, 50), englishKeys: r.english.slice(0, 50) }));
  console.log(JSON.stringify({ referenceKeys: refSize, packs: rows.length, rows: out, bySurface: Object.fromEntries([...bySurface].map(([s, m]) => [s, Object.fromEntries(m)])) }, null, 2));
} else {
  console.log(`i18n coverage: ${refSize} keys across ${packs.length} packs (reference: the union of every pack's keys)\n`);
  const worst = [...rows].sort((a, b) => (b.missing.length + b.english.length) - (a.missing.length + a.english.length));
  console.log('per pack, worst first:');
  for (const r of worst.slice(0, 15)) console.log(`  ${r.lang.padEnd(6)} ${String(r.keys).padStart(5)} keys   missing ${String(r.missing.length).padStart(4)}   english ${String(r.english.length).padStart(4)}`);
  const placed = [...keySurface.keys()].filter((k) => keySurface.get(k) !== 'app' && keySurface.get(k) !== 'unattributed').length;
  const totalMiss = rows.reduce((n, r) => n + r.missing.length + r.english.length, 0);
  const placedMiss = rows.reduce((n, r) => n + [...r.missing, ...r.english].filter((k) => { const s = keySurface.get(k); return s && s !== 'app' && s !== 'unattributed'; }).length, 0);
  const pct = totalMiss ? Math.round((placedMiss / totalMiss) * 100) : 0;
  console.log(`\nper surface: this map is PARTIAL. ${placed} of ${refSize} keys can be placed in a view (the rest are`);
  console.log(`built as expressions, not written as data-i="key" or T('key')), so the surface lines below cover`);
  console.log(`${placedMiss} of ${totalMiss} misses (${pct}%). The per-pack counts above are the complete number.`);
  console.log('\nper surface (packs with at least one miss):');
  const surf = [...bySurface].map(([s, m]) => ({ s, langs: [...m].filter(([, v]) => v.missing + v.english > 0), total: [...m].reduce((n, [, v]) => n + v.missing + v.english, 0) })).sort((a, b) => b.total - a.total);
  for (const { s, langs, total } of surf.slice(0, 20)) {
    const worstLang = langs.sort((a, b) => (b[1].missing + b[1].english) - (a[1].missing + a[1].english))[0];
    console.log(`  ${s.padEnd(22)} ${String(total).padStart(5)} misses in ${String(langs.length).padStart(2)} packs   worst: ${worstLang[0]} (${worstLang[1].missing} missing, ${worstLang[1].english} english)`);
  }
  const { asks, literals, bridged } = callSites(EONJS);
  const near = nearMisses([...new Set([...asks, ...literals])], ref, bridged).near;
  /* Unresolved is counted only for keys a call site actually asks for. Every other literal in the source is
     not a key, and listing them as unresolved keys would bury the real ones under "use strict". */
  const { unresolved } = nearMisses(asks, ref, bridged);
  console.log(`\ncall sites: ${asks.length} keys asked for by name, ${literals.length} string literals in the source, ${bridged.size} handed to a case-bridging helper`);
  console.log(`near miss (a pack is complete and the sentence still serves English): ${near.length}`);
  for (const n of near.slice(0, 20)) console.log(`  asks "${n.asks}"  but the packs key "${n.packs}"`);
  if (unresolved.length) {
    console.log(`unresolved (no pack carries it and nothing resembles it): ${unresolved.length}`);
    for (const u of unresolved.slice(0, 10)) console.log(`  ${u}`);
  }
  const ar = rows.find((r) => r.lang === 'ar');
  if (ar) console.log(`\nar: missing ${ar.missing.length}, english ${ar.english.length}${ar.missing.length ? ' - e.g. ' + ar.missing.slice(0, 5).map((k) => `${k} (${keySurface.get(k) || 'unattributed'})`).join(', ') : ''}`);
}
if (process.argv.includes('--strict')) {
  const bad = rows.filter((r) => r.missing.length + r.english.length > 0);
  const { asks, bridged } = callSites(EONJS);
  const { near } = nearMisses(asks, ref, bridged);
  if (near.length) console.error(`\nstrict: ${near.length} near miss(es) - a complete pack serving English`);
  if (bad.length || near.length) { console.error(`strict: ${bad.length} pack(s) with untranslated keys, ${near.length} near miss(es)`); process.exit(1); }
}
