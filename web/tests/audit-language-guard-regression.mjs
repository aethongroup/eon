/* The copy audit must fail loudly rather than produce a number when it is reading a page that is not in the
 * language it claims to audit. It used to set the language key and then hash-navigate, which never reloads the
 * document: an "ar" run measured the English page and reported 732 Latin words, a number that was then treated
 * as the size of the Arabic gap.
 *
 * Control: --no-reload reproduces the original defect on purpose. The guard has to reject it (exit 3, and no
 * counts on stdout). Without that, a green run proves nothing.
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tool = path.join(root, 'tools', 'audit-packaged-latin.mjs');
const run = (args) => {
  try { return { code: 0, out: execFileSync('node', [tool, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }), err: '' }; }
  catch (e) { return { code: e.status, out: e.stdout || '', err: e.stderr || '' }; }
};
const fails = [];
const control = run(['ar', '--packaged', '--no-reload']);
if (control.code !== 3) fails.push(`the control was not refused: exit ${control.code}, expected 3`);
if (!/subject guard failed/.test(control.err)) fails.push(`the control failed without naming the guard: ${control.err.split('\n')[0]}`);
if (/"total"\s*:/.test(control.out)) fails.push('the control still printed counts');
const real = run(['ar', '--packaged']);
if (real.code !== 0) { fails.push(`the guarded run did not pass: exit ${real.code} ${real.err.split('\n')[0]}`); }
else {
  const o = JSON.parse(real.out);
  if (o.lang !== 'ar') fails.push(`the guarded run reports lang ${o.lang}`);
  if (!o.lastRoute || o.lastRoute.lang !== 'ar' || o.lastRoute.dir !== 'rtl') fails.push(`the guarded run did not read an Arabic document: ${JSON.stringify(o.lastRoute)}`);
  if (o.lastRoute && o.lastRoute.ar < 200) fails.push(`the guarded run read only ${o.lastRoute && o.lastRoute.ar} Arabic letters`);
}
if (fails.length) { fails.forEach(f => console.error('FAIL ' + f)); process.exit(1); }
console.log('audit language guard: the planted no-reload control is refused with exit 3 and no counts, and the guarded Arabic run reads an rtl document');
