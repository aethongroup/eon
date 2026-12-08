/* Every visible string in the installed app has to come from the app's own bundle, in the app's language.
 *
 * Arabic only: see the note in web/packaged-latin-baseline.json. French cannot be measured by counting Latin
 * words, and the fr block that used to sit in the baseline was byte-identical to the ar block - the symptom of
 * an audit that read the English page twice.
 *
 * A translation that lives in a host-injected script does not exist in a packaged app: the site looks right in
 * a browser tab, and the desktop app or APK - which serve the same files themselves - ship the English. This
 * gate reads the packaged desktop bundle with the shared account script blocked, the way an offline launch
 * behaves, and counts the Latin words still visible in Arabic and in French. The baseline can only shrink: a
 * route that grows fails, and a route that improves is reported so the file can be tightened.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tool = path.join(root, 'tools', 'audit-packaged-latin.mjs');
const baseline = JSON.parse(fs.readFileSync(path.join(root, 'web', 'packaged-latin-baseline.json'), 'utf8'));
const fails = [];
let improved = 0;
for (const lang of Object.keys(baseline)) {
  let out;
  try { out = JSON.parse(execFileSync('node', [tool, lang, '--packaged'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); }
  catch (e) { fails.push(`${lang}: the audit did not run (${e.message.split('\n')[0]})`); continue; }
  if (!/packaged desktop bundle/.test(out.subject)) fails.push(`${lang}: the audit measured ${out.subject}, not the packaged bundle`);
  if (out.lang !== lang) fails.push(`${lang}: the audit reports lang ${out.lang}`);
  if (!out.lastRoute || out.lastRoute.lang !== lang) fails.push(`${lang}: the page it read was not in ${lang} (${JSON.stringify(out.lastRoute)})`);
  for (const [route, want] of Object.entries(baseline[lang])) {
    const got = (out.byRoute[route] || []).length;
    if (got > want) fails.push(`${lang} ${route}: ${got} Latin words visible, baseline ${want} - a new string was added outside the bundle's dictionary`);
    if (got < want) improved++;
  }
}
if (fails.length) { fails.forEach(f => console.error('FAIL ' + f)); process.exit(1); }
console.log(`packaged latin: ${Object.keys(baseline).filter(k => !k.startsWith('_')).join(', ')} at or below the baseline on every route (${improved} route(s) improved - tighten web/packaged-latin-baseline.json)`);
