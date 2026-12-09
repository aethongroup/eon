// Every locale must carry every key, and the tokens that must survive translation must match the English source:
// placeholders, tags, URLs, backticked code and product names (EON, EONP, DATUM).
import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const D = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'i18n');
const load = c => { const w = { EONTR: {} }; new Function('window', fs.readFileSync(path.join(D, c + '.js'), 'utf8'))(w); return w.EONTR[c]; };
/* Two conventions the tokens have to understand, or a correct translation reads as a defect:
   1. a counted noun names the match group it replaces - "{n2:members}" is {1} in the English key;
   2. a pack that counts a noun four ways writes the forms pipe-separated in one value, and the {n} inside them
      is our count placeholder, not part of the text. */
const norm = s => String(s)
  .replace(/\{n(\d):[^}]*\}/g, (_, g) => '{' + (+g - 1) + '}')
  .split('|').map(x => x.replace(/\{n\}/g, '')).join(' ');
const tok = s => { const t = []; const n = norm(s); for (const re of [/\{[^}]*\}/g, /%(?:\d+\$)?[sdif]/g, /<\/?[a-z][^>]*>/gi, /https?:\/\/[^\s"')]+/g, /`[^`]*`/g, /EONP|EON|DATUM/g, /(?<![A-Za-z])(?:API|JSON|HTTPS|Ed25519|P-256)(?![A-Za-z])/g]) t.push(...(n.match(re) || [])); return t; };
const cnt = a => a.reduce((m, x) => (m[x] = (m[x] || 0) + 1, m), {});
/* The reference is the keys the app asks for, not the key set of the other packs. Packs are copies, the app
   is the truth: a parity check that measures copies against copies agrees happily while every one of them is
   missing the same strings, which is how 97 packs came to agree with each other and all be wrong about
   "NO ENTITIES". i18n-asked-keys.json is that list; the guard below keeps it honest against the app source. */
const ROOT = path.join(D, '..', '..');
const keys = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n-asked-keys.json'), 'utf8'));
const ASKED = new Set(keys);
/* A key the app asks for and a locale does not carry is a hole. The known holes are pinned here so a NEW one
   fails the build while a fix is only reported: never grow this file to make a run pass. */
const MB = path.join(ROOT, 'i18n-missing-keys-baseline.json');
const missingBase = fs.existsSync(MB) ? JSON.parse(fs.readFileSync(MB, 'utf8')) : {};
let n = 0; const bad = [], gaps = [], dead = [];
for (const f of fs.readdirSync(D)) {
  if (!f.endsWith('.js') || f === 'index.js' || f === 'provenance.js') continue; const c = f.slice(0, -3); const d = load(c);
  const miss = keys.filter(k => !(k in d));
  const known = new Set(missingBase[c] || []);
  const fresh = miss.filter(k => !known.has(k));
  if (fresh.length) gaps.push(c + ':' + fresh.length + ' (' + fresh.slice(0, 3).join(' / ') + ')');
  /* A pack must not carry strings the app never asks for: a dead key is a translation nobody will ever see. */
  for (const k of Object.keys(d)) if (!ASKED.has(k)) dead.push(c + ' | ' + k.slice(0, 40));
  for (const [k, v] of Object.entries(d)) { n++;
    /* the protocol name is the same in every language, so its value is the name rather than a translation */
    if (k === 'eonp') { if (v !== 'EONP') bad.push(c + ' | eonp | value is ' + JSON.stringify(v) + ', not EONP'); continue; }
    const A = cnt(tok(k)), B = cnt(tok(v));
    for (const x of new Set([...Object.keys(A), ...Object.keys(B)])) if (A[x] !== B[x]) bad.push(c + ' | ' + k.slice(0, 40) + ' | ' + x); }
}
const PROTO = /API|JSON|HTTPS|Ed25519|P-256/g; const glue = [];
for (const f of fs.readdirSync(D)) {
  if (!f.endsWith('.js') || f === 'index.js' || f === 'provenance.js') continue; const c = f.slice(0, -3); const d = load(c);
  for (const v of Object.values(d)) for (const m of v.matchAll(PROTO)) {
    const b = v[m.index - 1] || ' ', a = v[m.index + m[0].length] || ' ';
    if (/[a-z]/.test(b) || /[a-z]/.test(a)) glue.push(c + ' | ' + m[0] + ' | ' + v.slice(Math.max(0, m.index - 15), m.index + m[0].length + 15));
  }
}
assert.equal(glue.length, 0, 'protocol tokens stay Latin and standalone: ' + glue.slice(0, 5).join(' ; '));
assert.equal(gaps.length, 0, 'every locale has every key the app asks for (new holes, not the pinned ones): ' + gaps.join(', '));
assert.equal(dead.length, 0, 'no pack carries a key the app does not ask for: ' + dead.slice(0, 5).join(' ; '));
/* The asked list is only worth anything if it tracks the app: every L()/MT() English literal in the shipped
   script has to be in it, or a new string can ship with no pack entry and no failure. */
{
  const appSrc = fs.readdirSync(path.join(D, '..')).filter(f => f.endsWith('.js')).map(f => fs.readFileSync(path.join(D, '..', f), 'utf8')).join('\n');
  const lits = new Set(); const re = /\b(?:L|T|stT)\(\s*'((?:[^'\\]|\\.)*)'\s*\)/g; let m;
  while ((m = re.exec(appSrc))) lits.add(m[1].replace(/\\'/g, "'"));
  const absent = [...lits].filter(k => !ASKED.has(k));
  assert.equal(absent.length, 0, 'every string the app asks for is in i18n-asked-keys.json: ' + absent.slice(0, 5).join(' ; '));
}
assert.equal(bad.length, 0, 'tokens survive translation: ' + bad.slice(0, 5).join(' ; '));
/* Read the values, not the file text: a pack rewritten with different spacing made this regex match nothing and
   the check threw instead of asserting, which is the one way a check can fail without telling you anything. */
{
  const fa = load('fa');
  const kept = [fa['Starter EONs'], fa['Create this EON']].filter(Boolean).join(' ');
  assert.ok(!/ایون|ئون/.test(kept), 'Persian keeps EON in Latin letters');
}
console.log(`i18n token regression: ${n} values checked, 0 violations`);
