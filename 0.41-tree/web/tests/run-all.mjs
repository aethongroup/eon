// npm test: runs every *-regression.mjs in this folder and fails if any of them fails.
import { readdirSync } from 'node:fs'; import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import path from 'node:path';
const dir = path.dirname(fileURLToPath(import.meta.url));
const files = readdirSync(dir).filter(f => f.endsWith('-regression.mjs')).sort();
let failed = 0;
for (const f of files) {
  const r = spawnSync(process.execPath, [path.join(dir, f)], { encoding: 'utf8' });
  const last = ((r.stdout || '').trim().split('\n').pop() || '').trim();
  if (r.status === 0) console.log('ok   ' + f.padEnd(46) + last); else { failed++; console.log('FAIL ' + f + '\n' + ((r.stderr || r.stdout || '').split('\n').slice(0, 8).join('\n'))); }
}
console.log(`\n${files.length - failed}/${files.length} test files passed`);
process.exit(failed ? 1 : 0);
