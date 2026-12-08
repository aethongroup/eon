/* A gate that photographs the wrong subject and still prints numbers is worse than one that fails, because
   the picture gets quoted. This proves the guard that every screenshot gate now goes through: a decoy page
   (the phone's home screen, in miniature) must be refused, a flat capture must be refused and deleted, and
   the real app must pass. The decoy is the planted control: if the guard ever stops checking the subject,
   this test passes the decoy and fails here. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { assertSubject, shoot } from './subject-guard.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pub = path.join(root, 'public');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.webp': 'image/webp', '.mp4': 'video/mp4' };
const decoy = `<!doctype html><html><head><title>Home screen</title><style>html,body{margin:0;height:100%;background:#2b6cb0}
.dock{position:fixed;bottom:12px;left:10%;right:10%;height:70px;background:#1a365d;border-radius:18px}
.w{position:absolute;top:60px;left:24px;width:180px;height:90px;background:#cbd5e0;border-radius:12px}</style></head>
<body><div class="w"></div><div class="dock"></div></body></html>`;
const flat = `<!doctype html><html><head><title>EON</title></head><body style="margin:0;background:#030c1b"><div id="app" style="height:100vh"></div></body></html>`;

const server = http.createServer((req, res) => {
  const u = req.url.split('?')[0];
  if (u === '/decoy.html' || u === '/flat.html') {
    res.writeHead(200, { 'content-type': 'text/html' });
    return res.end(u === '/decoy.html' ? decoy : flat);
  }
  const p = path.join(pub, u === '/' ? 'index.html' : u);
  if (!p.startsWith(pub) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end('nope'); }
  res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const chrome = process.env.CHROME || '/opt/google/chrome/chrome';
if (!fs.existsSync(chrome)) { server.close(); console.error('FAIL no chrome at ' + chrome); process.exit(1); }
const b = await puppeteer.launch({ executablePath: chrome, args: ['--no-sandbox'] });
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); };
const APP = { origin: base, title: /EON/, selector: '#app', label: 'app' };
const shot = '/tmp/subject-guard-check.png';
const clean = () => { try { fs.unlinkSync(shot); } catch (e) {} };

/* 1. the decoy: the phone's home screen, not the app */
{
  clean();
  const p = await b.newPage(); await p.setViewport({ width: 390, height: 844 });
  await p.goto(base + '/decoy.html', { waitUntil: 'domcontentloaded' });
  let threw = null;
  try { await assertSubject(p, APP); } catch (e) { threw = e; }
  ok(threw && threw.wrongSubject, 'the guard accepted a decoy page as the app');
  ok(threw && /title is "Home screen"/.test(threw.message), 'the guard did not name the title it found: ' + (threw && threw.message));
  let shotThrew = null;
  try { await shoot(p, shot, APP); } catch (e) { shotThrew = e; }
  ok(shotThrew && shotThrew.wrongSubject, 'shoot() captured the decoy instead of refusing it');
  ok(!fs.existsSync(shot), 'shoot() left a picture of the decoy on disk');
  await p.close();
}

/* 2. right title and element, but a flat frame: refused, and the file is deleted rather than quoted */
{
  clean();
  const p = await b.newPage(); await p.setViewport({ width: 390, height: 844 });
  await p.goto(base + '/flat.html', { waitUntil: 'domcontentloaded' });
  let threw = null;
  try { await shoot(p, shot, { ...APP, selector: '#app' }); } catch (e) { threw = e; }
  ok(threw && /flat image/.test(threw.message), 'a flat capture was accepted: ' + (threw && threw.message));
  ok(!fs.existsSync(shot), 'the flat capture was left on disk');
  await p.close();
}

/* 3. the real app: the guard passes and the picture is a real one */
{
  clean();
  const p = await b.newPage(); await p.setViewport({ width: 390, height: 844 });
  await p.goto(base + '/', { waitUntil: 'domcontentloaded' });
  let seen = null, threw = null;
  try { seen = await assertSubject(p, { ...APP, selector: '#app' }); } catch (e) { threw = e; }
  ok(!threw, 'the guard refused the real app: ' + (threw && threw.message));
  ok(seen && seen.title && /EON/.test(seen.title), 'the real app did not identify itself');
  let res = null;
  try { res = await shoot(p, shot, { ...APP, selector: '#app' }); } catch (e) { threw = e; }
  ok(!threw && res && res.colours >= 8, 'the real app capture was refused: ' + (threw && threw.message));
  ok(fs.existsSync(shot), 'the real app capture was not written');
  await p.close();
}

clean();
await b.close(); server.close();
if (fails.length) { fails.forEach(f => console.error('FAIL ' + f)); process.exit(1); }
console.log('subject guard: a decoy page is refused by name, a flat capture is refused and deleted, and the real app passes');
