// Runs the shared CORTEX checker against EON's own locale files.
//
// The checker reads .json locales; EON ships .js (window.EONTR) for size, so this dumps them
// first and then runs the checker against the product wrapper in src/i18n.js. It fails when any
// numeric or protocol token flips, and it fails when the scan measured nothing, because a scan
// that saw no values would otherwise report clean.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const here = new URL('.', import.meta.url).pathname;
const root = path.resolve(here, '..');
const src = path.join(root, 'public/i18n');
const dump = path.join(root, 'i18n-json');
fs.rmSync(dump, { recursive: true, force: true });
fs.mkdirSync(dump, { recursive: true });
let n = 0;
for (const f of fs.readdirSync(src).filter((f) => f.endsWith('.js') && f !== 'index.js')) {
  const code = f.slice(0, -3);
  const w = { EONTR: {} };
  new Function('window', fs.readFileSync(path.join(src, f), 'utf8'))(w);
  fs.writeFileSync(path.join(dump, code + '.json'), JSON.stringify(w.EONTR[code] || {}));
  n++;
}

const RTL = 'ar,he,fa,ur,ps,sd,ug,yi';
// The corpus floor comes from .rtl-bidi-floors.json at the product root: the tool refuses to run
// without one, so a sweep that measures nothing cannot report clean.
let out;
try {
  out = execFileSync(process.execPath, [path.join(here, 'rtl-bidi-check.mjs'), '--i18n', 'i18n-json', '--locales', RTL, '--json'], { cwd: root, encoding: 'utf8' });
} catch (e) {
  out = e.stdout || '';
  if (e.status !== 1) { console.error(e.stderr || e.message); process.exit(2); }
}
const r = JSON.parse(out);
console.log(`rtl check: ${n} locales dumped, ${r.values_with_tokens} values with tokens, ${r.protocol_tokens} protocol and ${r.numeric_tokens} numeric tokens, flips ${r.flips_protocol + r.flips_numeric}, failing values ${r.failing_values} (${r.isolation})`);
if (!r.numeric_tokens) { console.error('rtl check: measured no numeric tokens, so this run proves nothing'); process.exit(2); }
if (r.failing_values) { console.error(JSON.stringify(r.failures, null, 1)); process.exit(1); }
