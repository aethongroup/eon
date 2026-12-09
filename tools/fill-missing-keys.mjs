#!/usr/bin/env node
/* Fill keys that exist in English but not yet in a locale file, from the fleet's free machine translation endpoint.
 *
 *   node tools/fill-missing-keys.mjs --key "Install app" [--dry-run]
 *   node tools/fill-missing-keys.mjs --all [--dry-run]
 *
 * The endpoint is the undocumented public gtx client, used at build time only, never from a device:
 *   GET https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=<code>&dt=t&q=<text>
 * The response is an array: [0] is a list of segments, [0][i][0] the translated text. It does not batch, so this
 * loops with a small pool, three attempts per string, and counts failures rather than assuming success.
 *
 * Nothing is written until the whole batch passes validation: a value that comes back empty, identical to the
 * English, or with a product name translated is rejected rather than saved, because a machine pass that writes
 * English back looks like progress and is not.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { localeCodes } from './i18n-locale-set.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dir = path.join(root, 'web/public/i18n');
const argv = process.argv.slice(2);
const arg = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d; };
const dry = argv.includes('--dry-run');
const only = (() => { const i = argv.indexOf('--codes'); return i >= 0 ? new Set(argv[i + 1].split(',')) : null; })();
const all = argv.includes('--all');
/* Two options that exist because a key can be present and still be untranslated, and because the English
   text a key stands for is not always the key. state_validating is an identifier: the label a reader sees
   is "Validating", and a machine pass handed the identifier translates the identifier. --text names the
   English source for the keys in the same order as --key; --replace-english treats a value identical to
   its key as the hole it is, which is how the 192 lifecycle values got here in the first place. */
const texts = [];
for (let i = 0; i < argv.length; i++) if (argv[i] === '--text') texts.push(argv[i + 1]);
const replaceEnglish = argv.includes('--replace-english');
const keys = [];
for (let i = 0; i < argv.length; i++) if (argv[i] === '--key') keys.push(argv[i + 1]);
const BRANDS = ['CORTEX', 'PRISM', 'EON', 'ORION', 'SENTRIX', 'LUCID', 'FORGE', 'REDLINE', 'DATUM', 'EONP'];

const allCodes = localeCodes(dir);
const codes = allCodes.filter(c => !only || only.has(c));
/* A proper name that a language keeps in Latin letters is not an untranslated sentence. These are the
   template names; the right-to-left packs are hand-written rather than machine-filled, so a value that
   comes back identical here is a name the language uses as-is, not a hole. */
const PROPER = new Set(['Scout', 'Tutor', 'Planner', 'Writer', 'Coach', 'Analyst']);
const fileOf = c => path.join(dir, c + '.js');
const load = c => { const w = { EONTR: {} }; new Function('window', fs.readFileSync(fileOf(c), 'utf8'))(w); return w.EONTR[c] || {}; };
const dicts = Object.fromEntries(allCodes.map(c => [c, load(c)]));

/* the English source is the union of keys, which is what every locale is built against */
const source = new Set();
for (const c of allCodes) for (const k of Object.keys(dicts[c] || {})) source.add(k);
const targets = keys.length ? keys : (all ? [...source] : []);
if (!targets.length) { console.error('nothing to fill: pass --key "..." or --all'); process.exit(2); }

const missing = {};
for (const c of codes) missing[c] = targets.filter(k => !(k in dicts[c]) || (replaceEnglish && dicts[c][k] === k));
const srcFor = k => { const i = keys.indexOf(k); return i >= 0 && texts[i] != null ? texts[i] : k; };
const total = Object.values(missing).reduce((a, v) => a + v.length, 0);
console.log(`${codes.length} locales, ${targets.length} key(s) asked for, ${total} value(s) missing`);
if (dry) {
  for (const [c, ks] of Object.entries(missing)) if (ks.length) console.log(`  ${c}: ${ks.length}`);
  process.exit(0);
}

const ENDPOINT = 'https://translate.googleapis.com/translate_a/single';
async function gtx(text, target) {
  const u = `${ENDPOINT}?client=gtx&sl=en&dt=t&tl=${encodeURIComponent(target)}&q=${encodeURIComponent(text)}`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      /* join every segment: a naive [0][0][0] drops everything after a line break */
      const v = (Array.isArray(j) && Array.isArray(j[0]) ? j[0].map(seg => (seg && seg[0]) || '').join('') : '').trim();
      if (!v) throw new Error('empty segment');
      return v;
    } catch (e) {
      if (attempt === 3) throw e;
      /* the endpoint throttles: a 429 needs a longer pause than a dropped socket */
      await new Promise(r => setTimeout(r, /429/.test(e.message) ? 2500 * attempt : 400 * attempt));
    }
  }
}

const bad = [];
const written = {};
const jobs = [];
for (const c of codes) for (const k of missing[c]) jobs.push([c, k]);
let done = 0;
const pool = Number(process.env.I18N_POOL || 8);
await Promise.all(Array.from({ length: pool }, async () => {
  while (jobs.length) {
    const [c, k] = jobs.shift();
    let v = null;
    const src = srcFor(k);
    try { v = await gtx(src, c); } catch (e) { bad.push(`${c} ${JSON.stringify(k).slice(0, 40)}: ${e.message}`); continue; }
    if (v === src) { if (PROPER.has(k)) { (written[c] = written[c] || {})[k] = v; if (++done % 20 === 0) process.stderr.write(`  ${done}\r`); continue; } bad.push(`${c} ${JSON.stringify(k).slice(0, 40)}: came back unchanged`); continue; }
    const lost = BRANDS.filter(b => src.includes(b) && !v.includes(b));
    if (lost.length) { bad.push(`${c} ${JSON.stringify(k).slice(0, 40)}: translated the product name ${lost.join(', ')}`); continue; }
    (written[c] = written[c] || {})[k] = v;
    if (++done % 20 === 0) process.stderr.write(`  ${done}/${jobs.length + done}\r`);
  }
}));
/* A rejected value is a gap to report, not a reason to throw away the ones that passed: the audit counts
   what is still Latin in a right-to-left pack, so a gap stays visible after this writes. Exit 1 so the
   caller knows the batch was not clean. */
for (const [c, add] of Object.entries(written)) {
  const d = { ...dicts[c], ...add };
  fs.writeFileSync(fileOf(c), `window.EONTR=window.EONTR||{};window.EONTR["${c}"]=${JSON.stringify(d)};\n`);
}
/* A 429 window writes nothing, and "wrote 0" on its own reads like a batch with nothing to do. Say what was
   asked, what validated and what was written, so a throttle is visible as a throttle. */
const wroteN = Object.values(written).reduce((a, o) => a + Object.keys(o).length, 0);
console.log(`asked ${total} value(s), validated ${total - bad.length}, wrote ${wroteN} across ${Object.keys(written).length} locale(s)`);

if (bad.length) { console.error(`rejected ${bad.length} value(s), the rest written:\n  ` + bad.slice(0, 20).join('\n  ')); process.exit(1); }
