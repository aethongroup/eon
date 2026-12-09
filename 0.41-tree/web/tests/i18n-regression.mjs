import assert from 'node:assert/strict';
import { usedKeys, loadLang, langCodes } from '../../tools/i18n-missing.mjs';
const ph = s => (String(s).match(/\{\w+\}/g) || []).sort().join();
assert.ok(langCodes.length >= 90, 'language files present');
let checked = 0;
for (const code of langCodes) {
  const t = loadLang(code);
  assert.ok(t && typeof t === 'object', code + ' parses');
  for (const [k, v] of Object.entries(t)) {
    assert.ok(typeof v === 'string' && v.length > 0, `${code}: empty value for "${k}"`);
    assert.equal(ph(v), ph(k), `${code}: placeholders differ for "${k}"`);
    checked++;
  }
}
// Languages that were translated in full must stay complete: a new L() string needs adding to them (node tools/i18n-missing.mjs).
const complete = ['es', 'fr', 'de', 'pt', 'it', 'ru', 'tr', 'zh', 'ja', 'ko', 'hi', 'ur', 'fa', 'id'];
for (const code of complete) { const t = loadLang(code); const missing = usedKeys.filter(k => !(k in t)); assert.deepEqual(missing, [], `${code} lacks: ${missing.slice(0, 3).join(' | ')}`); }
// Strings with placeholders must be filled by the app, never shown raw.
for (const k of usedKeys.filter(k => /\{\w+\}/.test(k))) assert.ok(new RegExp(`replace\\('${k.match(/\{\w+\}/)[0].replace(/[{}]/g, m => '\\' + m)}'`).test(await (await import('node:fs')).promises.readFile(new URL('../public/eon.js', import.meta.url), 'utf8')), 'placeholder is substituted: ' + k);
console.log(`i18n regression: ${checked} translations and ${complete.length} complete languages checked`);
