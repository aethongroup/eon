#!/usr/bin/env node
// The language queue as a number, so "all 98 languages" is a count and not a claim.
//
// 98 languages = English (the source, inline in the app) + 97 locale files.
// Per locale this reports three things:
//   coverage  - does the file carry every key the others carry (the app asks for keys that are English sentences)
//   English   - how many values are still the English key itself, from web/i18n-english-baseline.json, the pinned
//               list the build gate enforces. Product names, protocol tokens and pure cognates are excluded there,
//               which is why this uses the baseline rather than a raw value === key scan.
//   review    - a speaker has read it, or not. Only Arabic is hand-written; every other locale is machine-assisted
//               and gate-checked, which is not the same thing as reviewed (see web/I18N-MACHINE-ASSISTED.md).
//
//   node tools/i18n-census.mjs            # the numbers
//   node tools/i18n-census.mjs --locales  # one line per locale, worst first
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dir = path.join(root, 'web/public/i18n');
const baseline = JSON.parse(fs.readFileSync(path.join(root, 'web/i18n-english-baseline.json'), 'utf8'));
/* the declaration is the source of truth for how a file was produced, not a list kept here */
const PROV = (() => { const w = {}; new Function('window', fs.readFileSync(path.join(dir, 'provenance.js'), 'utf8'))(w); return w.EONPROV || {}; })();
const HAND_WRITTEN = new Set(Object.keys(PROV).filter(c => PROV[c].mode === 'hand-written'));
const verbose = process.argv.includes('--locales');

const codes = fs.readdirSync(dir).filter(f => f.endsWith('.js') && f !== 'index.js' && f !== 'provenance.js').map(f => f.slice(0, -3)).sort();
const load = c => { const w = { EONTR: {} }; new Function('window', fs.readFileSync(path.join(dir, c + '.js'), 'utf8'))(w); return w.EONTR[c] || {}; };
const dicts = {}; for (const c of codes) dicts[c] = load(c);

const ref = new Set(); for (const c of codes) for (const k of Object.keys(dicts[c])) ref.add(k);
const rows = codes.map(c => {
  const d = dicts[c];
  const missing = [...ref].filter(k => !(k in d)).length;
  const english = (baseline[c] || []).filter(k => d[k] === k);
  return { c, keys: Object.keys(d).length, missing, english: english.length, englishWords: english.filter(k => !/\s/.test(k)).length, review: HAND_WRITTEN.has(c) ? 'hand-written' : 'machine-assisted, unreviewed' };
});

const full = rows.filter(r => !r.missing && !r.english);
const openEnglish = rows.filter(r => r.english);
const incomplete = rows.filter(r => r.missing);
const totalEnglish = rows.reduce((a, r) => a + r.english, 0);

if (verbose) {
  for (const r of [...rows].sort((a, b) => b.english - a.english)) {
    console.log([r.c.padEnd(6), String(r.english).padStart(3), String(r.missing).padStart(2), r.review].join('  '));
  }
  console.log('');
}
console.log(JSON.stringify({
  languages: codes.length + 1,
  englishSource: 1,
  localeFiles: codes.length,
  keysPerLocale: ref.size,
  fullCoverage: full.length,
  openOnEnglish: openEnglish.length,
  englishValuesLeft: totalEnglish,
  incompleteKeySets: incomplete.length,
  review: { handWritten: rows.filter(r => r.review === 'hand-written').length, machineUnreviewed: rows.filter(r => r.review !== 'hand-written').length },
  worst: [...rows].sort((a, b) => b.english - a.english).slice(0, 6).map(r => `${r.c}=${r.english}`).join(' ')
}, null, 1));
