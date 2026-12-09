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
function vAbout(){return '<b data-i="Genesis">'+T('Genesis')+'</b>'}
function vNav(){return T('Cancel')+T('Stray')}`);
  const pack = (lang, map) => { fs.writeFileSync(path.join(dir, lang + '.js'), `window.EONTR=window.EONTR||{};window.EONTR["${lang}"]=${JSON.stringify(map)};`); };
  pack('en', { Genesis: 'Genesis', Cancel: 'Cancel', Loose: 'Loose', Stray: 'Stray' });
  pack('ar', { Genesis: 'التكوين', Cancel: 'إلغاء' });                    // Loose and Stray missing
  pack('de', { Genesis: 'Genesis', Cancel: 'Abbrechen', Loose: 'Loose', Stray: 'Streu' }); // Genesis and Loose render as English
  pack('fr', { Genesis: 'Genèse', Cancel: 'Annuler', Loose: 'Libre', Stray: 'Égaré' });    // complete
  const packs = loadPacks(dir);
  const ks = surfaces(path.join(dir, 'eon.js'));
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
  const ar = rows.find((r) => r.lang === 'ar');
  if (ar) console.log(`\nar: missing ${ar.missing.length}, english ${ar.english.length}${ar.missing.length ? ' - e.g. ' + ar.missing.slice(0, 5).map((k) => `${k} (${keySurface.get(k) || 'unattributed'})`).join(', ') : ''}`);
}
if (process.argv.includes('--strict')) {
  const bad = rows.filter((r) => r.missing.length + r.english.length > 0);
  if (bad.length) { console.error(`\nstrict: ${bad.length} pack(s) have untranslated keys`); process.exit(1); }
}
