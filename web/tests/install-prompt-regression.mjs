/* An install control that cannot install anything is worse than no control: the browser only offers installation
 * through beforeinstallprompt, and that event never fires on a browser that cannot install (desktop Firefox, iOS
 * Safari, an app already installed). So the control has to be hidden by default, shown only while the captured
 * event is held, and dropped once the choice has been made.
 *
 * Same pattern as PRISM's About panel. Behaviour is checked in a real page, not by reading the source.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from '/tmp/e43/web/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const pub = path.join(root, 'web', 'public');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.webp': 'image/webp' };
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  const p = path.join(pub, u === '/' ? 'index.html' : u);
  if (!p.startsWith(pub) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end('no'); }
  r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(r);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const b = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844 });
await p.setRequestInterception(true);
p.on('request', r => { const u = r.url(); if (!/^http:\/\/127\.0\.0\.1/.test(u) && !/^data:/.test(u)) return r.abort(); r.continue(); });
const fails = [];
await p.goto(base + '/#/about', { waitUntil: 'domcontentloaded' });
await new Promise(r => setTimeout(r, 1200));

const visible = () => p.evaluate(() => {
  const c = document.getElementById('instCard');
  if (!c) return 'missing';
  const cs = getComputedStyle(c);
  return cs.display !== 'none' && cs.visibility !== 'hidden' ? 'shown' : 'hidden';
});

if (await p.evaluate(() => !!document.getElementById('instCard')) === false) fails.push('the About screen has no install card');
else {
  /* headless Chrome on localhost is installable, so the real beforeinstallprompt may already have fired by the time
     this runs and the control being visible would be correct. What has to hold regardless is the authored default
     and the transitions below, so the state is reset through appinstalled first. */
  if (!/id="instCard"[^>]*style="display:none"/.test(fs.readFileSync(path.join(pub, 'eon.js'), 'utf8'))) fails.push('the install card is not authored hidden');
  await p.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await new Promise(r => setTimeout(r, 200));
  if (await visible() !== 'hidden') fails.push('the install control is visible with no beforeinstallprompt held');
  await p.evaluate(() => {
    const e = new Event('beforeinstallprompt');
    e.prompt = () => { window.__prompted = true; };
    e.userChoice = Promise.resolve({ outcome: 'accepted' });
    window.dispatchEvent(e);
  });
  await new Promise(r => setTimeout(r, 200));
  if (await visible() !== 'shown') fails.push('the install control did not appear after beforeinstallprompt');
  await p.evaluate(() => document.getElementById('btnInstall').click());
  await new Promise(r => setTimeout(r, 300));
  if (!(await p.evaluate(() => window.__prompted === true))) fails.push('clicking the control did not call prompt() on the captured event');
  if (await visible() !== 'hidden') fails.push('the install control stayed visible after the choice was made');
  await p.evaluate(() => {
    const e = new Event('beforeinstallprompt');
    e.prompt = () => { window.__prompted2 = true; };
    e.userChoice = Promise.resolve({ outcome: 'dismissed' });
    window.dispatchEvent(e);
  });
  await new Promise(r => setTimeout(r, 200));
  await p.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await new Promise(r => setTimeout(r, 200));
  if (await visible() !== 'hidden') fails.push('the install control reappeared after appinstalled');
}
await b.close(); srv.close();
if (fails.length) { fails.forEach(f => console.error('FAIL ' + f)); process.exit(1); }
console.log('install prompt: hidden until beforeinstallprompt, prompt() called on click, hidden again after the choice and after appinstalled');
