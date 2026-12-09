/* Arabic in EON is Modern Standard Arabic (فصحى), hand-written. House register across the fleet is فصحى, not
 * Egyptian dialect, and the two must not end up mixed in one app.
 *
 * Measured rather than judged: this scans every Arabic literal in the app bundle and every value in the Arabic
 * locale file for Egyptian dialect markers, and fails on the first hit. The control plants a dialect sentence in
 * a copy of the locale file and asserts the same scanner rejects it, so a green run means something.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
/* high-precision markers only: every one of these is Egyptian usage with no ordinary فصحى reading. Ambiguous
   words are left out on purpose - "حاجة" means "need" in فصحى, "بقى" and "يبقى" mean "remained" and "so that it
   remains", "فيه" means "in it" - and a scanner that flags those trains people to ignore it. Arabic has no
   reliable \b in JS, so each marker is matched as a whole word between real boundaries. */
const MARKERS = ['دلوقتي','دلوقت','عايز','عاوز','كده','اللي','بتاع','بتاعة','بتاعك','بتاعتك','خليك','لسه','أوي','اوي','ازاي','عشان','علشان','مفيش','برضه','معاك','ليك','هتعمل','هتكون','هيحصل','بتشتغل','امتى','إمتى','جوه','بره','شوية','كتير','خالص','مش','عندك','منين','هيكون'];
const B = '[\\s،؛:.!؟()"\'–—\\-]';
const DIALECT = new RegExp('(^|' + B + ')(' + MARKERS.join('|') + ')(?=$|' + B + ')');

/* every Arabic string in the bundle: single- and double-quoted literals that contain Arabic letters */
export function arabicLiterals(src) {
  const re = /['"]([^'"\\]*[\u0600-\u06FF][^'"\\]*)['"]/g;
  const out = []; let m;
  while ((m = re.exec(src))) out.push(m[1]);
  return [...new Set(out)];
}
export function dialectHits(strings) {
  return strings.filter(s => DIALECT.test(s));
}

const fails = [];
const bundle = fs.readFileSync(path.join(root, 'web/public/eon.js'), 'utf8');
const inline = arabicLiterals(bundle);
/* Every Arabic UI string now lives in i18n/ar.js - the last two tables in the bundle (the category words and the
   activity rewrites) were folded into the pack - so the bundle carries almost no Arabic. The full-set guard is the
   locale check below, which requires the whole key set; this one stays non-zero so a scanner reading an empty or
   wrong file still fails, and it is deliberately not the number it used to be, because the bundle changed shape
   on purpose and a stale floor here would fail for the change rather than for a defect. */
if (inline.length < 1) fails.push(`no Arabic literals found in the bundle at all - the scanner is looking at the wrong file`);
const inlineHits = dialectHits(inline);
if (inlineHits.length) fails.push(`bundle has ${inlineHits.length} dialect string(s), first: ${inlineHits[0]}`);

const localePath = path.join(root, 'web/public/i18n/ar.js');
const w = { EONTR: {} };
new Function('window', fs.readFileSync(localePath, 'utf8'))(w);
const values = Object.values(w.EONTR.ar || {});
if (values.length < 400) fails.push(`the Arabic locale file carries ${values.length} values - expected the full key set`);
const localeHits = dialectHits(values);
if (localeHits.length) fails.push(`ar locale has ${localeHits.length} dialect value(s), first: ${localeHits[0]}`);

/* control: the same scanner must reject a planted dialect string, or the check above proves nothing */
const tmp = path.join(os.tmpdir(), 'eon-ar-control-' + process.pid + '.js');
fs.writeFileSync(tmp, 'window.EONTR=window.EONTR||{};window.EONTR.ar={"planted":"دلوقتي نعمل كده"};\n');
const cw = { EONTR: {} };
new Function('window', fs.readFileSync(tmp, 'utf8'))(cw);
const controlHits = dialectHits(Object.values(cw.EONTR.ar));
fs.unlinkSync(tmp);
if (controlHits.length !== 1) fails.push('the planted dialect control was not caught - the scanner is blind');

if (fails.length) { fails.forEach(f => console.error('FAIL ' + f)); process.exit(1); }
console.log(`arabic register: ${inline.length} bundle literals and ${values.length} locale values are فصحى; the planted dialect control was caught`);
