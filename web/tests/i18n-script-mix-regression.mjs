/* Junk tokens do not arrive as placeholder words: they arrive as characters from the wrong writing
   system inside an otherwise correct sentence - a Devanagari letter in a Burmese string, a whole
   Telugu sentence in the Gujarati dictionary, a Cyrillic letter in a Uyghur word. The check is
   mechanical: each dictionary has one primary script, Latin is always allowed, CJK and kana count as
   one family, anything else in a value is a fault.

   Faults that predate this check live in i18n-script-baseline.json so the suite can stay green while
   they are repaired. Any fault NOT in that list fails the run, so the class cannot grow silently.
   Repairing a string means deleting its line from the baseline; the count prints every run. */
import { readFileSync, readdirSync } from 'node:fs';
const dir = new URL('../public/i18n/', import.meta.url);
const SCRIPTS = [['Han','CJK'],['Hiragana','HIRAGANA'],['Katakana','KATAKANA'],['Hangul','HANGUL'],['Latin','LATIN'],['Cyrillic','CYRILLIC'],['Greek','GREEK'],['Arabic','ARABIC'],['Hebrew','HEBREW'],['Devanagari','DEVANAGARI'],['Bengali','BENGALI'],['Gurmukhi','GURMUKHI'],['Gujarati','GUJARATI'],['Tamil','TAMIL'],['Telugu','TELUGU'],['Kannada','KANNADA'],['Malayalam','MALAYALAM'],['Sinhala','SINHALA'],['Thai','THAI'],['Lao','LAO'],['Myanmar','MYANMAR'],['Ethiopic','ETHIOPIC'],['Georgian','GEORGIAN'],['Armenian','ARMENIAN'],['Thaana','THAANA'],['Khmer','KHMER'],['Tibetan','TIBETAN'],['Mongolian','MONGOLIAN'],['Oriya','ORIYA'],['Syriac','SYRIAC'],['Tifinagh','TIFINAGH'],['Cherokee','CHEROKEE']]
  .map(([p, name]) => [new RegExp(`\\p{Script=${p}}`, 'u'), name]);
const NEUTRAL = /[\p{P}\p{S}\p{M}\p{N}\p{Z}\p{C}]/u;
function scriptOf(ch) { if (NEUTRAL.test(ch)) return 'neutral'; for (const [re, name] of SCRIPTS) if (re.test(ch)) return name; return 'neutral'; }
/* Self-test, run every time, because a check that reports zero because it is broken is the failure
   this project keeps hitting. Two false positives found on SENTRIX are pinned here as must-be-neutral:
   the joiners that Kannada, Malayalam, Bengali and Punjabi words are written with, and the Devanagari
   danda that Punjabi and Bengali use as their full stop. The Latin range must also keep schwa and the
   Hawaiian okina, or an Azerbaijani or Hawaiian dictionary reports thousands of faults that are not
   faults. Then a negative control: a Telugu sentence planted in a Gujarati string must be caught. */
const NEUTRAL_MUST = ['\u200C', '\u200D', '\u0964', '\u0965'];
const LATIN_MUST = ['\u0259', '\u02BB', '\u02BC', '\u00E6', '\u014B'];
const control = [];
for (const ch of NEUTRAL_MUST) if (scriptOf(ch) !== 'neutral') control.push(`U+${ch.codePointAt(0).toString(16).toUpperCase()} must count as neutral punctuation, not a script`);
for (const ch of LATIN_MUST) if (!['LATIN', 'neutral'].includes(scriptOf(ch))) control.push(`U+${ch.codePointAt(0).toString(16).toUpperCase()} is a Latin or Common letter and must not read as another script`);
const guSentence = 'સંબંધો ફક્ત સ્વીકૃત હોય તો દર્શાવાય છે.';
const tePlanted = guSentence + ' ' + 'సంబంధాలు ఆమోదించబడినవి మాత్రమే చూపబడతాయి.';
const paWithDanda = 'ਰਿਸ਼ਤੇ ਦਿਖਾਏ ਜਾਂਦੇ ਹਨ। ਸਿਰਫ਼ ਸਵੀਕਾਰ ਕੀਤੇ।';
if (mixedScripts(guSentence, 'GUJARATI').size) control.push('a clean Gujarati sentence was flagged');
if (!mixedScripts(tePlanted, 'GUJARATI').has('TELUGU')) control.push('negative control did not fire: a Telugu sentence inside Gujarati was not caught');
if (mixedScripts(paWithDanda, 'GURMUKHI').size) control.push('a Punjabi sentence with dandas was flagged as mixed script');
if (control.length) { control.forEach(x => console.error('self-test: ' + x)); process.exit(1); }

function mixedScripts(value, primary) {
  const allowed = new Set([primary, 'LATIN']);
  if (['CJK', 'HIRAGANA', 'KATAKANA'].includes(primary)) ['CJK', 'HIRAGANA', 'KATAKANA'].forEach(x => allowed.add(x));
  if (primary === 'HANGUL') allowed.add('CJK');
  const bad = new Set();
  for (const ch of value) { const x = scriptOf(ch); if (x !== 'neutral' && !allowed.has(x)) bad.add(x); }
  return bad;
}
let baseline = [];
try { baseline = JSON.parse(readFileSync(new URL('./i18n-script-baseline.json', import.meta.url), 'utf8')); }
catch (e) { console.error('baseline unreadable: ' + e.message); process.exit(1); }
const known = new Set(baseline), fails = [];
let files = 0, faults = 0, fresh = 0;
for (const f of readdirSync(dir).filter(n => n.endsWith('.js') && n !== 'index.js' && n !== 'provenance.js').sort()) {
  const raw = readFileSync(new URL(f, dir), 'utf8'), m = raw.match(/\]=/);
  if (!m) { fails.push(`${f}: not a dictionary assignment`); continue; }
  let dict;
  try { dict = JSON.parse(raw.slice(raw.indexOf('{', m.index + 1), raw.lastIndexOf('}') + 1)); }
  catch (e) { fails.push(`${f}: does not parse as JSON`); continue; }
  files++;
  const lang = f.replace('.js', ''), counts = {};
  for (const v of Object.values(dict)) { if (typeof v !== 'string') continue; for (const ch of v) { const s = scriptOf(ch); if (s !== 'neutral') counts[s] = (counts[s] || 0) + 1; } }
  const primary = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
  if (!primary) continue;
  for (const [k, v] of Object.entries(dict)) {
    if (typeof v !== 'string') continue;
    const bad = mixedScripts(v, primary);
    if (!bad.size) continue;
    faults++;
    if (!known.has(`${lang}|${k}`)) { fresh++; fails.push(`${f}: "${k.slice(0, 44)}" carries ${[...bad].join('+')} inside ${primary}`); }
  }
}
if (fails.length) { fails.slice(0, 12).forEach(x => console.error(x)); console.error(`\n${fresh} new cross-script fault(s); ${faults} total, ${baseline.length} baselined and still unrepaired`); process.exit(1); }
console.log(`script mix: ${files} dictionaries, ${faults} known cross-script strings baselined, 0 new`);
