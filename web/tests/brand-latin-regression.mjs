/* Product names stay Latin in every language, in every string and every dictionary. The words around
   them translate; the name does not. A pipeline translated "CORTEX App Marketplace" into a Cyrillic
   transliteration in Russian and did the same in nineteen other languages, so the check is mechanical:
   if the English key names a product, the translated value must still carry that Latin name. */
import { readFileSync, readdirSync } from 'node:fs';
const dir = new URL('../public/i18n/', import.meta.url);
const NAMES = ['EON', 'DATUM', 'CORTEX', 'ORION', 'PRISM', 'FORGE', 'LUCID', 'SENTRIX', 'REDLINE'];
const fails = [];
let files = 0, keys = 0;
for (const f of readdirSync(dir).filter(n => n.endsWith('.js') && n !== 'index.js' && n !== 'provenance.js').sort()) {
  const raw = readFileSync(new URL(f, dir), 'utf8');
  const m = raw.match(/\]=/);
  if (!m) { fails.push(`${f}: not a dictionary assignment`); continue; }
  let dict;
  try { dict = JSON.parse(raw.slice(raw.indexOf('{', m.index + 1), raw.lastIndexOf('}') + 1)); }
  catch (e) { fails.push(`${f}: does not parse as JSON`); continue; }
  files++;
  for (const [k, v] of Object.entries(dict)) {
    if (typeof v !== 'string') continue;
    for (const n of NAMES) {
      if (!k.includes(n)) continue;
      keys++;
      if (!v.includes(n)) fails.push(`${f}: "${k.slice(0, 48)}" lost the Latin name ${n} -> "${v.slice(0, 48)}"`);
    }
  }
}

/* Two more faults the same class of pipeline ships, both found on the company site:
   the old company name left alive inside translated values, and junk tokens emitted where a brand was.
   The old name is banned outright; a non-Cyrillic language carrying a run of Cyrillic is that junk. */
const CYRILLIC_LANGS = new Set(['ru', 'uk', 'bg', 'be', 'mk', 'sr', 'kk', 'ky', 'tg', 'mn', 'az', 'uz', 'bs', 'tg']);
let oldName = 0, junk = 0;
for (const f of readdirSync(dir).filter(n => n.endsWith('.js') && n !== 'index.js' && n !== 'provenance.js').sort()) {
  const raw = readFileSync(new URL(f, dir), 'utf8');
  const m = raw.match(/\]=/);
  if (!m) continue;
  let dict;
  try { dict = JSON.parse(raw.slice(raw.indexOf('{', m.index + 1), raw.lastIndexOf('}') + 1)); } catch (e) { continue; }
  const lang = f.replace('.js', '');
  for (const [k, v] of Object.entries(dict)) {
    if (typeof v !== 'string') continue;
    if (k.includes('AETHON') || v.includes('AETHON')) { oldName++; fails.push(`${f}: the old company name is still in "${k.slice(0, 40)}"`); }
    if (/[\uFFFD\u0000]/.test(v)) { junk++; fails.push(`${f}: placeholder character in "${v.slice(0, 40)}"`); }
    if (!CYRILLIC_LANGS.has(lang) && /[\u0400-\u04ff]{3,}/.test(v)) { junk++; fails.push(`${f}: Cyrillic junk token in "${v.slice(0, 40)}"`); }
    /* The placeholder class: an untranslated pipeline marker or a broken glyph left in a shipped string.
       Case-sensitive on purpose - Spanish and Galician "todo" means "everything", and lower-case
       "undefined" is a real word in no language but is only a fault as the JS token. */
    const ph = /\uFFFD|\?\?|[\u25A1\u25AF]|%[sd]|\{\{|\{0\}|\}\}|lorem ipsum|\bTODO\b|\bTBD\b|\bXXX\b|\bundefined\b/;
    if (ph.test(v)) { junk++; fails.push(`${f}: placeholder token in "${v.slice(0, 40)}"`); }
  }
}

if (files < 90) fails.push(`only ${files} dictionaries checked: the scan is not covering the language set`);
if (keys < 1000) fails.push(`only ${keys} product-name keys found: the scan is not finding them`);
if (fails.length) { fails.slice(0, 20).forEach(f => console.error(f)); process.exit(1); }
console.log(`brand names stay Latin: ${keys} product-name keys across ${files} dictionaries, every value carries the Latin name; old name ${oldName}, junk tokens ${junk}`);
