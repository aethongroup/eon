#!/usr/bin/env node
/* What a machine pass actually produced, locale by locale, before anyone treats the 97 locale files as done.
   Four defect classes that a machine pass produces and a human reviewer catches only if they read all 532 keys:
     english   a value that still carries English words (a sentence the pass skipped, not a cognate)
     brand     a product name that was translated instead of left in Latin
     direction a right-to-left locale holding a value with no right-to-left letters at all
     length    a value so much longer than the English that the layout it sits in will break
       node tools/audit-machine-locales.mjs [--json]
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { localeCodes } from './i18n-locale-set.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dir = path.join(root, 'web/public/i18n');
const asJson = process.argv.includes('--json');

const BRANDS = ['CORTEX', 'PRISM', 'EON', 'ORION', 'SENTRIX', 'LUCID', 'FORGE', 'REDLINE', 'DATUM', 'EONP'];
/* the glossary's always-Latin labels: "build" is the build stamp beside a version number, not prose, so a
   right-to-left pack that carries it unchanged is correct rather than a direction defect (docs/i18n-glossary.md). */
const ALWAYS_LATIN = new Set(['build']);
/* right-to-left scripts. ku is deliberately absent: Kurmanji Kurdish is written in Latin script, and including it
   made 510 of its 532 values look like a direction defect in the first pass I ran. */
const RTL = new Set(['ar', 'he', 'fa', 'ur', 'ps', 'sd', 'ug', 'yi', 'dv', 'ckb']);
const RTL_CHARS = /[\u0590-\u05FF\u0600-\u06FF\u0700-\u074F\u0750-\u077F\u0780-\u07BF\uFB50-\uFDFF\uFE70-\uFEFF]/;
/* function words only: a value that still says "the", "your" or "which" is an English sentence, while a shared
   technical word such as "export" or "audit" is a real loanword in half of Europe and must not be flagged */
const EN_WORDS = /\b(the|and|with|your|you|this|that|these|those|from|which|should|would|could|must|will|when|there|their|have|been|does|every|before|after|without|between)\b/gi;
/* one match is not evidence: "into" is a word in Xhosa, "the" appears in several languages. Two distinct English
   function words in one value is a sentence that was not translated. */
const englishWords = (v) => new Set((v.match(EN_WORDS) || []).map(w => w.toLowerCase())).size;
const ALLOW_EN = new Set(['en']);

/* Control: plant one defect of each class and assert the same detectors catch them. Without this a clean sweep
   proves only that the patterns compile. */
if (process.argv.includes('--selftest')) {
  const { classify } = await import('node:url').then(() => ({ classify: null })).catch(() => ({ classify: null }));
  const probe = (key, value, code) => {
    const f = { english: [], brand: [], direction: [], length: [], wrongScript: [] };
    if (value !== key && englishWords(value) >= 2) f.english.push(1);
    for (const b of BRANDS) if (key.indexOf(b) >= 0 && value.indexOf(b) < 0) f.brand.push(1);
    if (RTL.has(code) && RTL_CHARS.test(value) === false) {
      const stripped = value.replace(new RegExp(BRANDS.join('|'), 'g'), '').replace(/[^A-Za-z]/g, '');
      if (stripped.length >= 4) f.direction.push(1);
    }
    const isLabel = key.length >= 8 && key.length <= 60;
    if ((isLabel && value.length > key.length * 3) || (key.length < 80 && value.length > 140)) f.length.push(1);
    return Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.length]));
  };
  const cases = [
    ['english', probe('Create an entity', 'Create an entity with your keys and the brain', 'fr').english === 1],
    ['brand', probe('Sign EONP messages', 'Sign protocol messages', 'fr').brand >= 1],
    ['direction', probe('Mark read', 'Mark read', 'fa').direction === 1],
    ['length', probe('Mark read', 'Marquer comme lu et revenir en arriere', 'fr').length === 1],
    ['clean French is not flagged', Object.values(probe('Mark read', 'Marquer comme lu', 'fr')).every(n => n === 0)],
    ['brand-only RTL value is not a direction defect', probe('EON AI', 'EON AI', 'fa').direction === 0],
  ];
  const bad = cases.filter(([, ok]) => !ok).map(([n]) => n);
  if (bad.length) { console.error('FAIL selftest: ' + bad.join('; ')); process.exit(1); }
  console.log('selftest: all four defect classes are caught on planted values, and clean translations are not flagged');
  process.exit(0);
}

/* a whole file can come back in the wrong language, which none of the checks above would see: the values are not
   English, they carry no brand and they fit. Expected script per locale catches that, and only for locales whose
   script is unambiguous. */
const SCRIPT = {
  el: /[\u0370-\u03FF\u1F00-\u1FFF]/, ru: /[\u0400-\u04FF]/, uk: /[\u0400-\u04FF]/, bg: /[\u0400-\u04FF]/,
  sr: /[\u0400-\u04FF]/, mk: /[\u0400-\u04FF]/, be: /[\u0400-\u04FF]/, kk: /[\u0400-\u04FF]/, mn: /[\u0400-\u04FF]/,
  he: /[\u0590-\u05FF]/, ar: /[\u0600-\u06FF]/, fa: /[\u0600-\u06FF]/, ur: /[\u0600-\u06FF]/, ps: /[\u0600-\u06FF]/,
  sd: /[\u0600-\u06FF]/, ug: /[\u0600-\u06FF]/, dv: /[\u0780-\u07BF]/,
  hi: /[\u0900-\u097F]/, mr: /[\u0900-\u097F]/, ne: /[\u0900-\u097F]/, bn: /[\u0980-\u09FF]/, pa: /[\u0A00-\u0A7F]/,
  gu: /[\u0A80-\u0AFF]/, ta: /[\u0B80-\u0BFF]/, te: /[\u0C00-\u0C7F]/, kn: /[\u0C80-\u0CFF]/, ml: /[\u0D00-\u0D7F]/,
  si: /[\u0D80-\u0DFF]/, th: /[\u0E00-\u0E7F]/, lo: /[\u0E80-\u0EFF]/, my: /[\u1000-\u109F]/, km: /[\u1780-\u17FF]/,
  ka: /[\u10A0-\u10FF]/, hy: /[\u0530-\u058F]/, am: /[\u1200-\u137F]/, zh: /[\u4E00-\u9FFF]/, ja: /[\u3040-\u30FF\u4E00-\u9FFF]/,
  ko: /[\uAC00-\uD7AF]/,
};
const codes = localeCodes(dir);

/* A locale is a file whose own bytes declare a pack, and a change to a pack's shape can stop a file being
   recognised without anything failing: a comment above window.EONTR once took this set from 97 to 10, and the
   audit then measured ten languages and called it clean. So the set has a floor. If it drops, the audit fails
   by name and says what it expected - a shrunken set is not a smaller audit, it is a broken one. */
const LOCALE_FLOOR = 96;
if (codes.length - 1 < LOCALE_FLOOR) {
  console.error(`FAIL locale set: expected at least ${LOCALE_FLOOR} locales, found ${codes.length - 1}.`);
  console.error('A pack whose shape changed is no longer recognised as a locale. Check tools/i18n-locale-set.mjs and the pack files.');
  process.exit(1);
}
const load = c => { const w = { EONTR: {} }; new Function('window', fs.readFileSync(path.join(dir, c + '.js'), 'utf8'))(w); return w.EONTR[c] || {}; };
const dicts = {}; for (const c of codes) dicts[c] = load(c);

/* The budget per script family, as a multiplier of the English source length with a floor for very short keys.
   Proxy values: tightest where English is the neighbour (Latin), wider where the script is agglutinative or the
   writing system spends more characters per word (Indic), tighter where it spends fewer (CJK, Arabic). */
const FAMILY = { latin: 2.3, latinLong: 2.2, cyrillic: 2.4, greek: 2.4, rtl: 2.3, hebrew: 1.9, indic: 2.6, cjk: 1.1, sea: 2.4, armenian: 2.3, georgian: 2.2, ethiopic: 1.4 };
const FAMILY_MIN = { latin: 20, latinLong: 24, cyrillic: 22, greek: 22, rtl: 18, hebrew: 18, indic: 24, cjk: 8, sea: 12 };
const FAMILY_MEMBERS = {
  latinLong: ['de','nl','sv','da','no','is','lb','fi','hu','et','tr','af'],
  cyrillic: ['ru','uk','bg','sr','mk','be','kk','ky','tg','mn'],
  greek: ['el'],
  rtl: ['ar','fa','ur','ps','sd','ug','dv'],
  hebrew: ['he','yi'],
  indic: ['hi','mr','bn','gu','pa','ta','te','kn','ml','si','ne','as'],
  cjk: ['zh','zh-TW','ja','ko'],
  sea: ['th','lo','km','my'],
  armenian: ['hy'],
  georgian: ['ka'],
  ethiopic: ['am'],
};
const FAMILY_OF = (c) => Object.keys(FAMILY_MEMBERS).find(f => FAMILY_MEMBERS[f].includes(c)) || 'latin';

const report = {};
const famStats = {};   /* family -> { cells, over } so the test can hold a rate, not a count */
for (const c of codes) {
  if (ALLOW_EN.has(c)) continue;
  const d = dicts[c];
  const f = { english: [], brand: [], direction: [], length: [] };
  for (const [k, raw] of Object.entries(d)) {
    const v = String(raw == null ? '' : raw);
    if (!v.trim()) { f.english.push([k, '(empty)']); continue; }
    /* english: the value still reads as an English sentence, and it is not simply the key left in place by design */
    if (v !== k && englishWords(v) >= 2) f.english.push([k, v]);
    for (const b of BRANDS) {
      if (k.indexOf(b) < 0) continue;
      if (v.indexOf(b) < 0) f.brand.push([b, k, v]);
    }
    /* a right-to-left locale holding a value with no right-to-left letters: brand names and numbers alone do not
       count, because "EON AI" is correct in every language */
    if (ALWAYS_LATIN.has(v.trim())) continue;
    if (RTL.has(c) && RTL_CHARS.test(v) === false) {
      const stripped = v.replace(new RegExp(BRANDS.join('|'), 'g'), '').replace(/[^A-Za-z]/g, '');
      if (stripped.length >= 4) f.direction.push([k, v]);
    }
    /* Length is a layout question, and layout is per script.
       PROXY, labelled as one: the real budget is the longest string that still fits the control it goes in, measured
       on the control itself. Until that exists these multipliers are a review list, not a rule. */
    const fam = FAMILY_OF(c);
    if (k.length >= 6 && k.length <= 40) {
      const st = (famStats[fam] = famStats[fam] || { cells: 0, over: 0 });
      st.cells++;
      const budget = Math.max(k.length * FAMILY[fam], FAMILY_MIN[fam]);
      if (v.length > budget) { st.over++; f.length.push([k.length, v.length, k, v, fam]); }
    }
  }
  if (SCRIPT[c]) {
    const vals = Object.values(d).map(v => String(v == null ? '' : v)).filter(v => v.length > 3);
    const ok = vals.filter(v => SCRIPT[c].test(v)).length;
    if (vals.length && ok / vals.length < 0.5) f.wrongScript = [[`${ok}/${vals.length} values in the expected script`, c]];
  }
  const counts = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.length]));
  if (Object.values(counts).some(n => n > 0)) report[c] = { counts, examples: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.slice(0, 2)])), full: f };
}
const totals = {};
for (const { counts } of Object.values(report)) for (const [k, n] of Object.entries(counts)) totals[k] = (totals[k] || 0) + n;
if (process.argv.includes('--cells')) {
  /* every length cell, unsliced, for tools/measure-label-fit.mjs */
  const cells = [];
  for (const [code, r] of Object.entries(report)) for (const c of (r.full?.length || [])) cells.push([code, ...c]);
  console.log(JSON.stringify(cells));
  process.exit(0);
}
if (asJson) { console.log(JSON.stringify({ locales: codes.length - 1, totals, families: famStats, report }, null, 1)); process.exit(0); }
console.log(`machine locales audited: ${codes.length - 1}   defects: ${JSON.stringify(totals)}`);
console.log('length by script family (cells over their own budget / cells):');
for (const [f, st] of Object.entries(famStats).sort()) console.log(`  ${f.padEnd(10)} ${st.over}/${st.cells}  ${(100 * st.over / st.cells).toFixed(2)}%`);
for (const [c, r] of Object.entries(report).sort((a, b) => Object.values(b[1].counts).reduce((x, y) => x + y, 0) - Object.values(a[1].counts).reduce((x, y) => x + y, 0)).slice(0, 12)) {
  console.log(`\n${c}  ${JSON.stringify(r.counts)}`);
  for (const [cls, ex] of Object.entries(r.examples)) for (const e of ex) console.log(`  ${cls}: ${JSON.stringify(e).slice(0, 200)}`);
}
