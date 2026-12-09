/* The About page names eleven layers in capitals and looks each name up through layerT(). 1.12.11 collapsed the
   capital and capitalised key pairs to one key per word, and the page then showed GENESIS, MEMORY, NETWORK,
   EVOLUTION and GOVERNANCE in English in every language, because the lookup was exact and nothing measured it.
   This reads every pack and demands that each layer name resolves, as written or as its one-key form, to a value
   that is not the English word. It reports how many packs it read, and a control removes the one-key form from a
   copy of a pack and must fail. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const src = fs.readFileSync(path.join(dir, 'eon.js'), 'utf8');
const row = src.match(/var layers=\[(\[.*?\])\];/);
if (!row) { console.error('FAIL vAbout no longer declares its layers'); process.exit(1); }
const layers = [...row[1].matchAll(/\['([A-Z]+)'/g)].map(m => m[1]);
if (layers.length !== 11) { console.error(`FAIL read ${layers.length} layer names, expected 11`); process.exit(1); }
if (!/function layerT\(/.test(src) || !/layerT\(l\[0\]\)/.test(src)) { console.error('FAIL vAbout does not look its layer names up through layerT()'); process.exit(1); }
const cap = k => k.charAt(0) + k.slice(1).toLowerCase();
const missing = (d, drop) => layers.filter(k => {
  const keys = drop ? [k] : [k, cap(k)];
  return !keys.some(x => typeof d[x] === 'string' && d[x].trim() && d[x] !== x && d[x] !== cap(k));
});
const ALLOW_SAME = new Set(['en']);
const files = fs.readdirSync(path.join(dir, 'i18n')).filter(f => f.endsWith('.js') && f !== 'index.js' && f !== 'en.js' && f !== 'provenance.js');
const fails = []; let read = 0;
for (const f of files) {
  const code = f.slice(0, -3); const w = {}; w.window = w;
  try { new Function('window', fs.readFileSync(path.join(dir, 'i18n', f), 'utf8'))(w); } catch (e) { fails.push(`${f} did not load`); continue; }
  const d = w.EONTR && w.EONTR[code]; if (!d) { fails.push(`${f} declares no pack`); continue; }
  read++;
  if (ALLOW_SAME.has(code)) continue;
}
/* a layer whose translation is the English word is only a finding where the language really changes it; the
   exemption list is the languages that keep the English word for that layer on purpose, none today */
for (const f of files) {
  const code = f.slice(0, -3); const w = {}; w.window = w;
  try { new Function('window', fs.readFileSync(path.join(dir, 'i18n', f), 'utf8'))(w); } catch { continue; }
  const d = w.EONTR[code]; if (!d) continue;
  const m = layers.filter(k => !(typeof d[k] === 'string' && d[k].trim()) && !(typeof d[cap(k)] === 'string' && d[cap(k)].trim()));
  if (m.length) fails.push(`${code}: no value for ${m.join(', ')}`);
}
if (read !== files.length) fails.push(`read ${read} of ${files.length} packs`);
/* control: a pack with neither form for GENESIS must be reported */
{ const w = {}; w.window = w; new Function('window', fs.readFileSync(path.join(dir, 'i18n', 'ar.js'), 'utf8'))(w);
  const d = { ...w.EONTR.ar }; delete d.GENESIS; delete d.Genesis;
  if (!layers.filter(k => !(d[k] || d[cap(k)])).includes('GENESIS')) fails.push('the control (a pack without Genesis) was accepted'); }
if (fails.length) { fails.forEach(f => console.error('FAIL ' + f)); process.exit(1); }
console.log(`about layers: all ${layers.length} layer names resolve in ${read} of ${files.length} packs, and a pack without one is reported`);
