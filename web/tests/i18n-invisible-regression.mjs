// Invisible and bidi-control characters are not allowed in translation values,
// with one named exception: the LTR isolate pair U+2066 (LRI) and U+2069 (PDI),
// which the app inserts at paint time in RTL locales so a Latin token keeps its
// own order inside a right-to-left sentence. The pair is allowed only in the
// right-to-left locales and only when it wraps a Latin token; anything else,
// anywhere, fails. The planted cases at the bottom prove that.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const LRI = '\u2066', PDI = '\u2069';
const RTL = new Set(['ar', 'he', 'fa', 'ur', 'ps', 'sd', 'ug', 'yi', 'dv', 'ku']);
// U+200C (ZWNJ) and U+200D (ZWJ) are orthography, not bidi control: Persian, Urdu,
// Dhivehi and the Indic scripts need them, so they are not scanned here. Dhivehi
// alone carries U+200C in 606 values, so blocking it would break real text. Do not
// add them to this regex.
const INVISIBLE = /[\u00AD\u061C\u180E\u200B\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;
// U+200B is the one invisible character that is also orthography: Khmer, Lao and Thai do not put spaces
// between words, and a zero-width space is how their text offers a line break. Five Khmer values and one
// Lao value carried one, and they were the reason this check read red for weeks while nothing was wrong
// with them. In every other language a U+200B is a machine pass leaving a mark, and it still fails.
const ZWSP_ORTHOGRAPHY = new Set(['km', 'lo', 'th']);

// A run needs an isolate when its edges or interior punctuation are neutral
// (ASCII punctuation), or when it is a URL. Same rule the app uses at paint time.
// ASCII punctuation and the Unicode dashes: an en dash between two numbers is what
// makes "1-2" read as "2-1" inside a right-to-left sentence.
const ASCIIN = /[\x21-\x2F\x3A-\x40\x5B-\x60\x7B-\x7E\u2010-\u2015\u2212\u2030\u2031\u066A\u00d7]/;
function needsIsolate(t) {
  if (!/[A-Za-z0-9]/.test(t)) return false;
  if (t.includes('://')) return true;
  if (ASCIIN.test(t.charAt(0)) || ASCIIN.test(t.charAt(t.length - 1))) return true;
  for (let i = 1; i < t.length - 1; i++) {
    if (ASCIIN.test(t[i]) && /[A-Za-z0-9]/.test(t[i - 1]) && /[A-Za-z0-9]/.test(t[i + 1])) return true;
  }
  // a range written with spaces around its separator ("1 - 2", "10:00 - 11:30") is
  // several whitespace tokens, so the interior test above never fires on it and it
  // reverses in Arabic. It needs one isolate around the whole range.
  if (/\d[ \t]*[\x21-\x2F\x3A-\x40\u2010-\u2015\u2212\u00d7][ \t]*\d/.test(t)) return true;
  if (/\d[ \t]*[%\u2030\u2031\u066A]/.test(t)) return true;
  return false;
}

// Returns a list of problems for one value. Pure, so the planted cases below
// exercise exactly what the locale scan uses.
function checkValue(locale, value) {
  const problems = [];
  const hits = [...String(value).matchAll(INVISIBLE)];
  for (const h of hits) {
    const ch = h[0];
    if (ch !== LRI && ch !== PDI) {
      if (ch === '\u200B' && ZWSP_ORTHOGRAPHY.has(locale)) continue;
      problems.push(`U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')} (not allowed anywhere)`);
      continue;
    }
    if (!RTL.has(locale)) { problems.push(`isolate in a non-RTL locale (${locale})`); continue; }
  }
  if (RTL.has(locale) && hits.length) {
    const opens = (value.match(new RegExp(LRI, 'g')) || []).length;
    const closes = (value.match(new RegExp(PDI, 'g')) || []).length;
    if (opens !== closes) problems.push(`unpaired isolate (${opens} LRI, ${closes} PDI)`);
    // every isolate pair must wrap a token that actually needs one, never RTL text
    // and never a plain alphanumeric Latin run: the bidi algorithm already keeps
    // those left to right, so isolating them costs copied text and brittle assertions.
    const pairs = [...String(value).matchAll(new RegExp(`${LRI}([^${PDI}]*)${PDI}`, 'g'))];
    if (pairs.some(m => !/[A-Za-z0-9]/.test(m[1]))) problems.push('isolate that does not wrap a Latin or numeric token');
    if (pairs.some(m => !needsIsolate(m[1]))) problems.push('isolate around a run that needs none (plain Latin run)');
  }
  return problems;
}

const D = new URL('../public/i18n/', import.meta.url);
const files = fs.readdirSync(D).filter(f => f.endsWith('.js') && f !== 'index.js');
let scanned = 0;
const bad = [];
for (const f of files) {
  const c = f.slice(0, -3);
  const w = { EONTR: {} };
  new Function('window', fs.readFileSync(new URL(f, D), 'utf8'))(w);
  for (const [k, v] of Object.entries(w.EONTR[c] || {})) {
    scanned++;
    for (const p of checkValue(c, v)) bad.push(`${c} | ${k.slice(0, 50)} | ${p}`);
  }
}
assert.deepEqual(bad, [], 'no invisible or stray bidi characters in translations:\n' + bad.slice(0, 8).join('\n'));

// planted failures: the same checker must reject these
const planted = [
  ['de', 'Synchronisiert mit deinem\u2066DATUM\u2069-Konto', false, 'isolate in a non-RTL locale'],
  ['ar', 'مهام ونتائج\u2066EONP/1.0', false, 'unpaired isolate'],
  ['ar', 'مهام ونتائج\u2066EONP/1.0\u2069', true, 'paired isolate around a Latin token is allowed'],
  ['ar', 'مهام\u2066ونتائج\u2069 EONP/1.0', false, 'isolate that does not wrap a Latin token'],
  ['ar', 'مهام\u200bونتائج', false, 'U+200B'],
  ['tr', 'iletilen sonuç\u200b {0}', false, 'U+200B in a Latin-script locale is junk, not orthography'],
  ['km', 'បានបង្កើត\u200bដោយ {0}', true, 'U+200B is a Khmer word break and is allowed'],
  ['lo', 'ສ້າງ\u200bແລ້ວ {0}', true, 'U+200B is a Lao word break and is allowed'],
  ['he', 'משימות\u202bותוצאות\u202c', false, 'U+202B'],
  ['ar', 'مهام \u2066EONP/1.0\u2069 و\u2066v0.54\u2069', true, 'two risky pairs are fine'],
  ['fa', 'می\u200cشود \u2066EONP/1.0\u2069', true, 'ZWNJ is orthography and is allowed'],
  ['ar', 'مهام \u2066EON\u2069 ونتائج', false, 'isolate around a plain Latin word needs no isolate'],
  ['ar', 'مهام EON ونتائج', true, 'a plain Latin word inside Arabic takes no isolate'],
  ['ar', 'مهام \u2066Ed25519\u2069 ونتائج', false, 'Ed25519 needs no isolate'],
  ['ar', 'الفترة \u206610:00–11:30\u2069 متاحة', true, 'a time range with an en dash needs and gets an isolate'],
  ['ar', 'الإصدار \u2066v1.0.55\u2069 متاح', true, 'a version needs and gets an isolate'],
  ['ar', 'الفترة \u20661–2\u2069 ثانية', true, 'a dash-joined pair needs an isolate'],
  ['ar', 'العدد \u206625\u2069 ثانية', false, 'a bare number needs no isolate'],
  ['ar', 'الفترة \u20661 - 2\u2069 ثانية', true, 'a spaced dash range needs and gets an isolate'],
  ['ar', 'من \u206610:00 - 11:30\u2069 يومياً', true, 'a spaced time range needs and gets an isolate'],
  ['ar', 'النسبة \u206650%\u2069 من الحصة', true, 'a percentage is isolated with its sign inside'],
  ['ar', 'النسبة \u206650 %\u2069 من الحصة', true, 'a percentage written with a space is isolated whole'],
  ['ar', 'النسبة \u206650\u2030\u2069 من الحصة', true, 'a per-mille value is isolated with its sign inside'],
  ['ar', 'من \u20662\u00d73\u2069 بكسل', true, 'a multiplication sign is neutral like a dash'],
];
for (const [loc, val, ok, why] of planted) {
  const got = checkValue(loc, val);
  if (ok) assert.deepEqual(got, [], `planted case should pass: ${why}`);
  else assert.ok(got.length > 0, `planted case must fail: ${why}`);
}

// the paint-time wrapper only isolates in right-to-left locales
const eon = fs.readFileSync(new URL('../public/eon.js', import.meta.url), 'utf8');
assert.match(eon, /var RTLX=\/\^\(ar\|he\|fa\|ur\|ps\|sd\|ug\|yi\|dv\|ku\|ckb\)\$\/;/, 'the RTL locale list is explicit');
assert.match(eon, /function bidi\(s\)\{if\(!RTLX\.test\(lang\)\)return s;/, 'bidi() does nothing outside RTL locales');
// the neutral set must include the Unicode dashes and the token test must accept digits,
// otherwise "1-2" and "10:00-11:30" slip through unwrapped and read reversed
assert.match(eon, /var ASCIIN=\/\[\\x21-\\x2F\\x3A-\\x40\\x5B-\\x60\\x7B-\\x7E\\u2010-\\u2015\\u2212\\u2030\\u2031\\u066A\\u00d7\]\//, 'neutral set covers ASCII punctuation, the Unicode dashes, percent and per-mille');
assert.match(eon, /function bidiTok\(t\)\{if\(!\/\[A-Za-z0-9\]\/\.test\(t\)\)return false;/, 'bidiTok() accepts numeric tokens, not only Latin ones');

// src/i18n.js is what the shared RTL checker imports, so it must be the same wrapper the app
// paints with. Byte-identical block, or the two drift and the checker measures a fiction.
const mirror = fs.readFileSync(new URL('../src/i18n.js', import.meta.url), 'utf8');
const block = (s, from, to) => s.slice(s.indexOf(from), s.indexOf(to));
const eonBlock = block(eon, 'var RTLX=', 'function L(').replace(/^var /gm, 'const ');
assert.equal(block(mirror, 'const RTLX=', 'export function wrapLtrRuns'), eonBlock, 'src/i18n.js wrapper matches public/eon.js');


// A value with no translation is a whole English sentence and must be isolated once, as one run:
// per-token isolation splits it and an RTL paragraph then orders the pieces right to left.
{
  const lines = eon.split('\n');
  const a = lines.findIndex((l) => l.startsWith('var RTLX='));
  const b = lines.findIndex((l) => l.startsWith('function T(x)'));
  const api = new Function('var lang="ar"; var window={EONTR:{}};' + lines.slice(a, b + 1).join('\n') + '\nreturn {T:T, bidi:bidi};')();
  const fb = api.T('Version 5.81.0 is available.');
  assert.ok(fb.startsWith('\u2066') && fb.endsWith('\u2069'), 'an untranslated fallback is isolated once, as one run');
  assert.equal((fb.match(/\u2066/g) || []).length, 1, 'the fallback carries a single isolate, not one per token');
  assert.ok(!/\u2069[^\u2066]*\u2066/.test(fb), 'no interior isolate splits the English sentence');
  const tok = api.bidi('الإصدار {v} متوفر.');
  assert.ok(tok.includes('{v}'), 'a placeholder is not split by the isolate pass');
  assert.notEqual(tok.replace('{v}', '1.2.3'), tok, 'substitution into an isolated string still works');
}


// An appended value skips the passes above, so it gets them applied itself and is isolated once.
{
  const lines = eon.split('\n');
  const a = lines.findIndex((l) => l.startsWith('var RTLX='));
  const b = lines.findIndex((l) => l.startsWith('function T(x)'));
  const api = new Function('var lang="ar"; var window={EONTR:{}};' + lines.slice(a, b + 1).join('\n') + '\nreturn {isoV:isoV, bidi:bidi};')();
  const size = api.isoV('2.5 GB');
  assert.ok(size.startsWith('\u2066') && size.endsWith('\u2069'), 'an appended value is isolated as one run');
  assert.ok(size.indexOf('2.5') < size.indexOf('GB'), 'a size keeps number before unit inside the isolate');
  assert.equal(api.isoV('0.57'), '\u20660.57\u2069', 'a plain count or version is isolated whole');
  assert.ok(api.isoV('50 %').indexOf('50') < api.isoV('50 %').indexOf('%'), 'a spaced percent keeps its sign after the number');
}

console.log(`i18n invisible regression: ${scanned} values scanned, 0 invisible characters, ${planted.length} planted cases behave`);
