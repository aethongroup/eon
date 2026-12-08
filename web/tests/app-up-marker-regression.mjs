/* The opening screen leaves when the app reports it is up, and its recovery path is gated on the same mark.
 *
 * The defect this guards: the mark was set only from inside the language pack's callback, so any launch where
 * that callback was late or lost left it unset - the app painted, the mark stayed empty, and EONOpen.recover()
 * never fired. The mark must survive a missing language pack, because a timer keeps running in the WebView
 * while painted frames do not.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from '/tmp/e43/web/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const pub = path.join(root, 'web', 'public');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  const p = path.join(pub, u === '/' ? 'index.html' : u);
  if (!p.startsWith(pub) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end('no'); }
  r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(r);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const fails = [];
const b = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });

async function launch({ blockPack, delayPack }) {
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844 });
  await p.setRequestInterception(true);
  p.on('request', r => {
    const u = r.url();
    if (blockPack && /i18n\//.test(u)) return r.abort();          // the language pack never arrives
    if (delayPack && /i18n\//.test(u)) {                          // ...or arrives long after the floor
      const file = path.join(pub, decodeURIComponent(new URL(u).pathname));
      const body = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
      return setTimeout(() => { try { r.respond({ status: 200, contentType: 'text/javascript', body }); } catch (e) {} }, 2600);
    }
    if (!/^http:\/\/127\.0\.0\.1/.test(u) && !/^data:/.test(u) && !/datumhq\.pages\.dev/.test(u)) return r.abort();
    r.continue();
  });
  await p.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await new Promise(r => setTimeout(r, 3000));
  const m = await p.evaluate(() => ({ upAt: window.__eonAppUpAt === undefined ? 'unset' : window.__eonAppUpAt, open: !!window.EONOpen }));
  await p.close();
  return m;
}

const normal = await launch({ blockPack: false });
if (normal.upAt === 'unset') fails.push('the mark is unset on a normal launch');
else if (!(normal.upAt >= 0 && normal.upAt < 1200)) fails.push('the mark on a normal launch came from the floor, not the app (' + normal.upAt + 'ms)');
if (!normal.open) fails.push('the opening screen controller is not present');

/* The mark has to arrive early, not eventually: the opening screen's recovery path is gated on it, so a mark
   that only lands on a later timer reads as a hang. Both a slow pack and a missing one are launches that
   really happen on a phone. */
for (const [label, opts] of [['a slow language pack', { blockPack: false, delayPack: true }], ['no language pack', { blockPack: true }]]) {
  const m = await launch(opts);
  if (m.upAt === 'unset') fails.push('the mark is unset with ' + label);
  else if (!(m.upAt < 1200)) fails.push('the mark with ' + label + ' landed at ' + m.upAt + 'ms, after the opening screen would have looked stuck');
}

await b.close();
srv.close();
if (fails.length) { console.log('FAIL'); for (const f of fails) console.log('  - ' + f); process.exit(1); }
console.log('app-up mark: set under 1.2s on a normal launch, with a slow language pack, and with no language pack at all, with the opening controller present');
