/* The opening screen must hide even when the browser produces no animation frames, and it must not be late
   when the app's report arrives late.
   Measured on a packaged app on Windows: a 768 ms long task at the wrong moment stopped the frame loop, the
   app reported itself up at 3124 ms, and the screen was still there four seconds later - the leave had been
   waiting on a frame. So nothing about hiding may depend on requestAnimationFrame: the app's report drives it
   through timers, and a poll of the report is the second path.
   Two cases, both with requestAnimationFrame returning 0 and never calling back:
     a) the app announces through its own timer: the screen must go, on the app's report, well before the 8 s
        backstop. On the previous build this case hid at 8103 ms on the backstop, which is the device fault.
     b) the report is delivered from a timer at 1500 ms, as a slow bundle would: the screen must be gone by
        2500 ms, so the 3 s dead-page path cannot take the credit. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pub = path.join(root, 'public');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.webp': 'image/webp' };
const bare = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;background:#030c1b}</style></head><body><script src="/eon-open.js" data-bg="#030c1b"></script><script>setTimeout(function(){try{window.EONOpen.ready()}catch(e){}},1500)</script></body></html>`;

const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/bare.html') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(bare); }
  const p = path.join(pub, url === '/' ? 'index.html' : url);
  if (!p.startsWith(pub) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const chrome = process.env.CHROME || '/opt/google/chrome/chrome';
if (!fs.existsSync(chrome)) { server.close(); console.error('FAIL no chrome at ' + chrome + ': this test cannot run'); process.exit(1); }
const b = await puppeteer.launch({ executablePath: chrome, args: ['--no-sandbox'] });

async function run(url) {
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844 });
  await p.evaluateOnNewDocument(() => {
    window.requestAnimationFrame = function () { return 0; };   /* starved: no callback ever arrives */
    window.cancelAnimationFrame = function () {};
  });
  await p.goto(url, { waitUntil: 'domcontentloaded' });
  let seen = false;
  for (let i = 0; i < 200 && !seen; i++) { seen = await p.evaluate(() => !!document.getElementById('eonopen')); if (!seen) await new Promise(r => setTimeout(r, 10)); }
  let gone = false, state = null;
  for (let i = 0; i < 400 && !gone; i++) {
    const s = await p.evaluate(() => ({ up: !!document.getElementById('eonopen'), st: window.__eonOpenState || null }));
    gone = !s.up; state = s.st;
    if (!gone) await new Promise(r => setTimeout(r, 25));
  }
  await p.close();
  return { seen, gone, state };
}

const fails = [];
const a = await run(base + '/');
if (!a.seen) fails.push('case a: the opening screen never appeared');
if (!a.gone) fails.push('case a: the screen never hid with frames starved');
if (a.state && a.state.endedBy === 'backstop') fails.push('case a: it only hid on the 8 s backstop - the report waited on a frame');
if (a.state && a.state.frames !== 0) fails.push(`case a: frames were not starved (${a.state.frames}), so it did not reproduce the device condition`);
if (a.state && a.state.endedAt > 3000) fails.push(`case a: hid at ${a.state.endedAt} ms, too late to be the app's report`);

const c = await run(base + '/bare.html');
if (!c.seen) fails.push('case b: the opening screen never appeared');
if (!c.gone) fails.push('case b: the screen never hid after a late report');
if (c.state && c.state.endedBy === 'backstop') fails.push('case b: the late report did not end it');
if (c.state && c.state.endedAt > 2500) fails.push(`case b: a report at 1500 ms left the screen up until ${c.state.endedAt} ms`);

await b.close();
server.close();
if (fails.length) { fails.forEach(f => console.error('FAIL ' + f)); process.exit(1); }
console.log(`hides with frames starved: own report at ${a.state.endedAt} ms (frames ${a.state.frames}), late report at 1500 ms gone by ${c.state.endedAt} ms`);
