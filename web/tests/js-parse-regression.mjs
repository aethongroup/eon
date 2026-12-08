/* Every JavaScript file the site actually serves must parse. A syntax error in one of them is a
   blank screen for every visitor while the deploy still reports success, so this runs on the
   served files themselves, not on a source copy. */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const root = new URL('../public/', import.meta.url).pathname;
const files = [];
(function walk(d) {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p);
    else if (n.endsWith('.js') || n.endsWith('.mjs')) files.push(p);
  }
})(root);

let bad = 0;
for (const f of files) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); }
  catch (e) {
    bad++;
    console.error('does not parse: ' + f.replace(root, 'public/') + '\n' + String(e.stderr).split('\n').slice(0, 4).join('\n'));
  }
}
if (!files.length) { console.error('no served js found'); process.exit(1); }
console.log(`js-parse: ${files.length - bad}/${files.length} served files parse`);
process.exit(bad ? 1 : 0);
