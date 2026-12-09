// Lists which English UI strings (the L('English','Arabic') calls in web/public/eon.js) each language file still lacks.
// Missing strings fall back to English at runtime. Usage: node tools/i18n-missing.mjs [--json] [lang ...]
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import { fileURLToPath } from 'node:url';
const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../web/public');
const src = fs.readFileSync(path.join(pub, 'eon.js'), 'utf8');
export const usedKeys = [...new Set([...src.matchAll(/\bL\('((?:[^'\\]|\\.)*)'/g)].map(m => m[1].replace(/\\'/g, "'")))];
export function loadLang(code) {
  const sandbox = { window: { EONTR: {} } }; vm.runInNewContext(fs.readFileSync(path.join(pub, 'i18n', code + '.js'), 'utf8'), sandbox);
  return sandbox.window.EONTR[code];
}
export const langCodes = fs.readdirSync(path.join(pub, 'i18n')).filter(f => f.endsWith('.js') && f !== 'index.js').map(f => f.slice(0, -3)).sort();
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), asJson = args.includes('--json'), only = args.filter(a => !a.startsWith('--'));
  const report = {};
  for (const code of (only.length ? only : langCodes)) { const t = loadLang(code); report[code] = usedKeys.filter(k => !(k in t)); }
  if (asJson) console.log(JSON.stringify(report, null, 1));
  else {
    console.log(`${usedKeys.length} UI strings in the app. Missing per language (English is shown for those):`);
    const rows = Object.entries(report).sort((a, b) => a[1].length - b[1].length);
    console.log(rows.map(([c, m]) => `${c.padEnd(6)} ${String(m.length).padStart(3)}${m.length ? '' : '  complete'}`).join('\n'));
  }
}
