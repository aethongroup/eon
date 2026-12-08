/* A service worker's precache list has to contain only paths that answer 200 directly.
 *
 * Cloudflare Pages answers /index.html with a 308 to /. cache.add() rejects on a response that is not usable, so a
 * redirecting entry silently drops that URL from the cache - here it is the offline navigation fallback, which means
 * an offline launch shows nothing while every check on the server looks correct.
 *
 * The test emulates the host's redirect rather than trusting it: the server below 308s /index.html exactly as Pages
 * does, and a control asserts that redirect is present, so the check cannot pass by accident on a server that does
 * not redirect anything.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const pub = path.join(root, 'web', 'public');
const sw = fs.readFileSync(path.join(pub, 'sw.js'), 'utf8');
const fails = [];

const listMatch = sw.match(/Promise\.all\(\[([^\]]*)\]/);
if (!listMatch) { console.error('FAIL sw.js has no precache list to read'); process.exit(1); }
const entries = [...listMatch[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
if (!entries.length) fails.push('the precache list is empty');
/* the list has to carry the shell itself, or an offline launch depends on the browser's HTTP cache rather than on
   the service worker - which is what made the earlier offline result pass for the wrong reason */
for (const need of ['./', 'eon.js', 'eon.css', 'eon-open.js']) {
  if (!entries.some(e => e === need || e.startsWith(need + '?'))) fails.push(`the precache list does not carry ${need}`);
}
for (const e of entries) if (e !== './' && !/\?v=[0-9a-f]{8}$/.test(e)) fails.push(`precache entry "${e}" carries no content hash`);

const server = http.createServer((req, res) => {
  const u = req.url.split('?')[0];
  if (u === '/index.html') { res.writeHead(308, { location: '/' }); return res.end(); }
  const p = path.join(pub, u === '/' ? 'index.html' : u);
  if (!fs.existsSync(p)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': 'text/html' }); res.end(fs.readFileSync(p));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const control = await fetch(base + '/index.html', { redirect: 'manual' });
if (control.status !== 308) fails.push(`the redirect control is not redirecting (${control.status}) - this check would pass on any host`);

for (const e of entries) {
  const r = await fetch(base + '/' + e.replace(/^\.\//, ''), { redirect: 'manual' });
  if (r.status >= 300) fails.push(`precache entry "${e}" answers ${r.status} - cache.add would reject it and the offline fallback would be empty`);
}
server.close();
if (fails.length) { fails.forEach(f => console.error('FAIL ' + f)); process.exit(1); }
console.log(`service worker precache: ${entries.length} entr(y/ies) answer 200 directly, and the emulated host redirect on /index.html was present`);
