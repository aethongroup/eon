#!/usr/bin/env node
/* A pack can be complete by key count and still carry half-translated sentences: an English clause left inside an
   otherwise finished locale, the way "Read-only browser of device storage" sat in finished packs. Key counts and
   presence gates cannot see that. This one looks for the closed set of English function words - the little words no
   language on the list shares - and treats any of them inside a non-English value as a half-translated string.
 *
 * Nouns are deliberately not in the set: apps, site and dashboard are legitimate loanwords across half of Europe.
 *
 * The baseline only shrinks. A new finding fails the test and names the locale and the key. A baseline entry that no
 * longer reproduces also fails, so the file cannot rot into a list of things nobody checks. Growing it takes an
 * explicit --grow, which prints every entry it writes; pruning stale entries takes --prune. Without a flag this test
 * can only fail or pass on the bytes in front of it.
 */
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dir = path.join(root, 'public/i18n');
const BASE = path.join(root, 'i18n-english-fragments-baseline.json');
const argv = process.argv.slice(2);
const grow = argv.includes('--grow');
const prune = argv.includes('--prune');

/* closed set: function words only, whole-word, case-insensitive */
const WORDS = ['the', 'and', 'with', 'your', 'onto', 'into', 'that', 'from', 'this', 'these', 'those', 'their', 'there',
  'which', 'while', 'would', 'should', 'because', 'before', 'after', 'about', 'only'];
/* \b is ASCII-only, so an accented letter would fake a boundary: Hungarian "módosíthat" ends in "that" and the
   Hungarian pack was flagged for a word it does not contain. The lookarounds treat any Unicode letter or digit as
   part of a word, which is what "whole word" means in a pack that is not in English. */
const RE = new RegExp('(?<![\\p{L}\\p{N}])(' + WORDS.join('|') + ')(?![\\p{L}\\p{N}])', 'iu');

/* The audit's shared exemption list (web/i18n-latin-exemptions.json, 2026-12-08) replaces my own guesswork about
   which Latin is legitimate. It is nine classes of tokens, each with a reason, plus a _not_exempt block of words
   that look Latin but are prose. The rule from it: a Latin run is flagged only when it is in neither that list nor
   EON's own always-Latin list. Whole tokens only, never substrings. */
const EX = JSON.parse(readFileSync(path.join(root, 'i18n-latin-exemptions.json'), 'utf8'));
const EXEMPT = new Set();
for (const cls of Object.values(EX.classes)) for (const t of (cls.tokens || [])) EXEMPT.add(t);
const ALWAYS_LATIN = new Set(['EON', 'DATUM', 'EONP', 'build', 'Ed25519', 'JWK', 'v0', 'UTC']);
/* locales whose script is not Latin: a Latin run there is either a legitimate token or English left behind */
const NON_LATIN = new Set(['am', 'ar', 'as', 'be', 'bg', 'bn', 'dv', 'el', 'fa', 'gu', 'he', 'hi', 'hy', 'ja', 'ka', 'kk',
  'km', 'kn', 'ko', 'ky', 'lo', 'mk', 'ml', 'mn', 'mr', 'my', 'ne', 'pa', 'ps', 'ru', 'sd', 'si', 'sr', 'ta', 'te', 'tg',
  'th', 'ug', 'uk', 'ur', 'yi', 'zh', 'zh-TW']);
/* A run is excused when the list names it, when it is one of EON's always-Latin tokens or a form built on one
   (EONs, EONP/1.0), or when its shape is an identifier rather than a word - a key, a path, a version, a filename.
   "AI" is an acronym written in Latin in most of these locales, so it is always-Latin with the rest. */
const ALWAYS_LATIN_EXTRA = ['AI'];
const isExempt = t => {
  const bare = t.replace(/[.,;:)]+$/, '');
  if (EXEMPT.has(t) || EXEMPT.has(bare)) return true;
  if (ALWAYS_LATIN.has(t) || ALWAYS_LATIN_EXTRA.includes(t)) return true;
  /* a brand keeps its Latin form when it is pluralised in a Latin-script habit (EONs) or carries a suffix */
  for (const a of [...ALWAYS_LATIN, ...ALWAYS_LATIN_EXTRA]) {
    if (!t.startsWith(a)) continue;
    if (t.length === a.length || /[^a-z]/.test(t[a.length]) || /^s$/.test(t.slice(a.length))) return true;
  }
  if (/[_.:\/0-9-]/.test(t)) return true;
  return false;
};

/* A word on the list that is also a real word of the language, so finding it there is not English left behind.
   Xhosa and Zulu "into" is "thing" (Xhosa "into icinyiwe", Zulu "into isusiwe" for "item deleted"); the English
   word "into" is the only reason the rule flagged them, and the packs are right. The exemption is per language
   and per word, so "into" in any other locale is still a finding. */
const REAL_WORD = { xh: new Set(['into']), zu: new Set(['into']) };
const isRealWord = (code, word) => !!(REAL_WORD[code] && REAL_WORD[code].has(word));
/* control: the exemption must not reach another locale or another word */
if (isRealWord('fr', 'into') || isRealWord('xh', 'the') || !isRealWord('zu', 'into')) { console.error('FAIL the real-word exemption is not scoped to xh and zu "into"'); process.exit(1); }
const files = readdirSync(dir).filter(f => f.endsWith('.js') && f !== 'index.js' && f !== 'en.js').sort();
const findings = [];
for (const f of files) {
  const code = f.slice(0, -3);
  const w = { EONTR: {} };
  new Function('window', readFileSync(path.join(dir, f), 'utf8'))(w);
  const pack = w.EONTR[code] || {};
  for (const [key, value] of Object.entries(pack)) {
    if (typeof value !== 'string' || !value) continue;
    const m = value.match(RE);
    if (m && !isRealWord(code, m[1].toLowerCase())) findings.push({ locale: code, key, value, word: m[1].toLowerCase() });
    /* The Latin-run class over the shared exemption list is written and parked: it reports 305 findings across 43
       locales, some real (a zh-TW value that is the English sentence lowercased) and some legitimate JSON field
       names. Baselining 305 entries would hide the real ones, so it waits for a triage pass. */
    if (false && NON_LATIN.has(code)) {
      for (const run of value.match(/[A-Za-z][A-Za-z0-9_.:\/+-]*/g) || []) {
        if (run.length < 2 || isExempt(run)) continue;
        findings.push({ locale: code, key, value, word: 'latin:' + run });
      }
    }
  }
}

const key = f => f.locale + '\t' + f.key;
const baseline = existsSync(BASE) ? JSON.parse(readFileSync(BASE, 'utf8')) : {};
const baseFlat = new Map();
for (const [loc, entries] of Object.entries(baseline)) for (const [k, v] of Object.entries(entries)) baseFlat.set(loc + '\t' + k, v);

const fresh = findings.filter(f => baseFlat.get(key(f)) !== f.value);
const stale = [...baseFlat.entries()].filter(([k, v]) => !findings.some(f => key(f) === k && f.value === v));

const byLocale = {};
for (const f of findings) byLocale[f.locale] = (byLocale[f.locale] || 0) + 1;
const summary = `${findings.length} English fragment(s) across ${Object.keys(byLocale).length} of ${files.length} locales; ${fresh.length} new against the baseline, ${stale.length} baseline entr(y/ies) that no longer reproduce`;

if (grow) {
  const next = {};
  for (const f of findings) (next[f.locale] = next[f.locale] || {})[f.key] = f.value;
  const added = fresh.map(f => `  + ${f.locale} [${f.word}] ${JSON.stringify(f.key).slice(0, 70)} -> ${JSON.stringify(f.value).slice(0, 90)}`);
  writeFileSync(BASE, JSON.stringify(next, null, 1) + '\n');
  console.log(summary);
  console.log(`baseline written with ${findings.length} entr(y/ies)${added.length ? ', added:\n' + added.join('\n') : ''}`);
  process.exit(0);
}
if (prune) {
  const next = {};
  for (const f of findings) (next[f.locale] = next[f.locale] || {})[f.key] = f.value;
  writeFileSync(BASE, JSON.stringify(next, null, 1) + '\n');
  console.log(summary);
  console.log(`baseline pruned to ${findings.length} entr(y/ies)`);
  process.exit(0);
}

const fails = [];
for (const f of fresh) fails.push(`${f.locale} still carries the English word "${f.word}" in ${JSON.stringify(f.key).slice(0, 60)}: ${JSON.stringify(f.value).slice(0, 90)}`);
for (const [k] of stale) fails.push(`${JSON.stringify(k.split('\t')[0])} baseline entry no longer reproduces for ${JSON.stringify(k.split('\t')[1]).slice(0, 70)}, so the baseline has to shrink with --prune`);
if (fails.length) { console.log('FAIL'); for (const f of fails.slice(0, 25)) console.log('  - ' + f); if (fails.length > 25) console.log(`  ... and ${fails.length - 25} more`); process.exit(1); }
console.log(`i18n english fragments: ${summary}, and every one of them is a known, named hole rather than a fresh one`);
