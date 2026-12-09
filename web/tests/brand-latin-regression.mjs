/* Product names stay Latin in every language, in every string and every dictionary. The words around
   them translate; the name does not. A pipeline translated "CORTEX App Marketplace" into a Cyrillic
   transliteration in Russian and did the same in nineteen other languages, so the check is mechanical:
   if the English key names a product, the translated value must still carry that Latin name. */
import { readFileSync, readdirSync } from 'node:fs';
const dir = new URL('../public/i18n/', import.meta.url);
const NAMES = ['EON', 'DATUM', 'CORTEX', 'ORION', 'PRISM', 'FORGE', 'LUCID', 'SENTRIX', 'REDLINE'];

/* Two more faults the same class of pipeline ships, both found on the company site:
   the old company name left alive inside translated values, and junk tokens emitted where a brand was.
   The old name is banned outright; a non-Cyrillic language carrying a run of Cyrillic is that junk. */
const CYRILLIC_LANGS = new Set(['ru', 'uk', 'bg', 'be', 'mk', 'sr', 'kk', 'ky', 'tg', 'mn', 'az', 'uz', 'bs', 'tg']);

/* The placeholder class: an untranslated pipeline marker or a broken glyph left in a shipped string.
   Case-sensitive on purpose - Spanish and Galician "todo" means "everything", and lower-case
   "undefined" is a real word in no language but is only a fault as the JS token.

   {0}, {1} and so on are NOT in this class, and were until this check was corrected. They are EON's
   own argument markers: eon.js fills them at runtime (AT() does `v.split('{'+n+'}').join(arg)`), and
   every one of the 97 packs carries them - sixty occurrences each in af, ar, zu and the rest. The
   check failed af.js on twenty correct Afrikaans sentences ("toets {0}", "bygevoegd: {0}") because
   {0} sat in the junk list beside the replacement character and "lorem ipsum". A rule that condemns
   the app's own format markers condemns every pack; the fault is a marker the app never fills, and
   {n} is one it does. A bare "}}" is out for the same reason: it is the tail of a real {0}. */
const PH = /\uFFFD|\?\?|[\u25A1\u25AF]|%[sd]|\{\{|lorem ipsum|\bTODO\b|\bTBD\b|\bXXX\b|\bundefined\b/;

function scanPack(f, dict, fails) {
  const lang = f.replace('.js', '');
  let keys = 0, oldName = 0, junk = 0;
  for (const [k, v] of Object.entries(dict)) {
    if (typeof v !== 'string') continue;
    for (const n of NAMES) {
      if (!k.includes(n)) continue;
      keys++;
      if (!v.includes(n)) fails.push(`${f}: "${k.slice(0, 48)}" lost the Latin name ${n} -> "${v.slice(0, 48)}"`);
    }
    if (k.includes('AETHON') || v.includes('AETHON')) { oldName++; fails.push(`${f}: the old company name is still in "${k.slice(0, 40)}"`); }
    if (/[\uFFFD\u0000]/.test(v)) { junk++; fails.push(`${f}: placeholder character in "${v.slice(0, 40)}"`); }
    if (!CYRILLIC_LANGS.has(lang) && /[\u0400-\u04ff]{3,}/.test(v)) { junk++; fails.push(`${f}: Cyrillic junk token in "${v.slice(0, 40)}"`); }
    if (PH.test(v)) { junk++; fails.push(`${f}: placeholder token in "${v.slice(0, 40)}"`); }
  }
  return { keys, oldName, junk };
}

/* Controls. A rule that has never been shown to fail is not a check, and a rule that has never been
   shown to pass a correct string is a rule that will stop a good build. Each case is a dictionary the
   scan must accept or reject, with the count of faults it must find. The first case is the one that
   was red: an Afrikaans sentence carrying the app's own markers. The second is the one that must stay
   red: a real Latin word sitting in an Arabic string. */
function selftest() {
  const cases = [
    ['an Afrikaans sentence with the app\'s own {0}/{1} markers passes', 'af', { Applied: 'toegepas {0} → v{1}' }, 0],
    ['the Latin word undefined inside an Arabic sentence fails', 'ar', { Open: 'افتح undefined' }, 1],
    ['a Russian value that lost CORTEX fails', 'ru', { 'CORTEX App Marketplace': 'Маркетплейс' }, 1],
    ['a printf marker fails', 'ar', { Open: 'افتح %s' }, 1],
    ['a box glyph in an Arabic sentence fails', 'ar', { Open: 'افتح \u25A1' }, 1],
    ['the old company name fails', 'ar', { Open: 'AETHON' }, 1],
    ['Cyrillic inside a non-Cyrillic language fails', 'de', { Open: 'Öffnen Система' }, 1],
    ['a clean Arabic string passes', 'ar', { Open: 'افتح' }, 0],
  ];
  let bad = 0;
  for (const [name, lang, dict, want] of cases) {
    const fails = [];
    scanPack(lang + '.js', dict, fails);
    const ok = fails.length === want;
    if (!ok) bad++;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` -> wanted ${want} fault(s), got ${fails.length}: ${fails.join(' | ')}`}`);
  }
  if (bad) { console.error(`${bad} of ${cases.length} controls did not hold`); process.exit(1); }
  console.log(`${cases.length} controls green`);
}

if (process.argv.includes('--selftest')) {
  selftest();
} else {
  const fails = [];
  let files = 0, keys = 0, oldName = 0, junk = 0;
  for (const f of readdirSync(dir).filter(n => n.endsWith('.js') && n !== 'index.js' && n !== 'provenance.js').sort()) {
    const raw = readFileSync(new URL(f, dir), 'utf8');
    const m = raw.match(/\]=/);
    if (!m) { fails.push(`${f}: not a dictionary assignment`); continue; }
    let dict;
    try { dict = JSON.parse(raw.slice(raw.indexOf('{', m.index + 1), raw.lastIndexOf('}') + 1)); }
    catch (e) { fails.push(`${f}: does not parse as JSON`); continue; }
    files++;
    const r = scanPack(f, dict, fails);
    keys += r.keys; oldName += r.oldName; junk += r.junk;
  }

  if (files < 90) fails.push(`only ${files} dictionaries checked: the scan is not covering the language set`);
  if (keys < 1000) fails.push(`only ${keys} product-name keys found: the scan is not finding them`);
  if (fails.length) { fails.slice(0, 20).forEach(f => console.error(f)); process.exit(1); }
  console.log(`brand names stay Latin: ${keys} product-name keys across ${files} dictionaries, every value carries the Latin name; old name ${oldName}, junk tokens ${junk}`);
}
