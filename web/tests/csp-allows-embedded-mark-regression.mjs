/* The embedded mark is a data: URI. If the page's Content-Security-Policy does not allow data: images,
   that URI can never render and something else must be drawing the mark - which means the first frame
   is waiting on that something else. Three separate fixes were defeated tonight; this is the third. */
import { readFileSync, existsSync } from 'node:fs';

const root = new URL('../../', import.meta.url).pathname;
const { cspFor } = await import('../functions/_csp.js');
const fails = [];

// The document's policy is built per response, so the served policy is the one to check.
const csp = await cspFor(readFileSync(root + 'web/public/index.html', 'utf8'));
const img = csp.match(/img-src([^;]*)/i);
if (img && !/\bdata:/.test(img[1])) fails.push('the served policy: img-src does not allow data:, so the embedded mark cannot render');
if (!img && /default-src([^;]*)/i.test(csp) && !/\bdata:/.test(csp.match(/default-src([^;]*)/i)[1]))
  fails.push('the served policy: no img-src and default-src does not allow data:, so the embedded mark cannot render');

// A static header file that carries its own CSP would override or contradict the built one.
for (const f of ['web/public/_headers', 'android/www/_headers']) {
  const p = root + f;
  if (!existsSync(p)) continue;
  if (/Content-Security-Policy:/i.test(readFileSync(p, 'utf8'))) fails.push(`${f}: carries its own CSP, which fights the one built per response`);
}

if (fails.length) { fails.forEach(f => console.error(f)); process.exit(1); }
console.log('csp: the served policy allows data: images, so the embedded mark can render, and no static file overrides it');
