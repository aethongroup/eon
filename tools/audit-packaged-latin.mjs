#!/usr/bin/env node
/* Every visible string in the installed app has to come from the app's own bundle.
   A translation that lives in a host-injected script does not exist in a packaged app: the site looks right
   in a browser tab, and the desktop app or APK - which serve the same files themselves - ship the English.
   This opens the bundle the way a packaged app does (the host script blocked, as it would be offline) and
   reads the visible text on each route, listing every Latin word that is not a brand, a number, a unit, an
   identifier or a language name.
       node tools/audit-packaged-latin.mjs [lang] [--allow-host-script]
*/
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from '/tmp/e43/web/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/* the subject is the packaged bundle, not the site: point this at desktop/renderer to audit exactly what the
   installed app serves itself */
const pub = process.argv.includes('--packaged') ? path.join(root, 'desktop', 'renderer') : path.join(root, 'web', 'public');
const lang = process.argv[2] || 'ar';
const allowHost = process.argv.includes('--allow-host-script');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.webp': 'image/webp', '.mp4': 'video/mp4' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const p = path.join(pub, u === '/' ? 'index.html' : u);
  if (!p.startsWith(pub) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end('nope'); }
  res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const chrome = process.env.CHROME || '/opt/google/chrome/chrome';
const b = await puppeteer.launch({ executablePath: chrome, args: ['--no-sandbox'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844 });
await p.setRequestInterception(true);
p.on('request', (r) => {
  const u = r.url();
  if (!allowHost && /datumhq\.pages\.dev/.test(u)) return r.abort();
  if (!/^http:\/\/127\.0\.0\.1/.test(u) && !allowHost && !/^data:/.test(u)) return r.abort();
  r.continue();
});
await p.goto(base + '/', { waitUntil: 'domcontentloaded' });
await p.evaluate((l) => { localStorage.setItem('eon_lang', l); localStorage.setItem('eon.theme', 'dark'); }, lang);
/* the language is read once at boot and every route below is a hash change, which does not reload the document:
   without this reload the page stays in whatever language it started in, and an "ar" audit measures English */
if (!process.argv.includes('--no-reload')) await p.reload({ waitUntil: 'domcontentloaded' });
/* --no-reload exists only as a planted control: it reproduces the defect this reload fixes, so the language
   guard below can be proved to fail on a page that is not in the language being audited */
const RTL = ['ar', 'he', 'fa', 'ur'];
/* assert the subject is in front before reading a single word of it: right origin, right document, and the app
   actually booted in the language being audited */
const guard = async (r) => p.evaluate((want, expectDir) => {
  const el = document.documentElement;
  const chip = (document.querySelector('header .ib') || {}).textContent || '';
  return { route: location.hash || '#/', origin: location.origin, title: document.title || '',
    lang: el.lang, dir: el.dir, want, chip: chip.trim(),
    ok: el.lang === want && el.dir === expectDir };
}, lang, RTL.indexOf(lang) >= 0 ? 'rtl' : 'ltr');
const routes = ['#/', '#/entities', '#/new', '#/net', '#/about'];
const ALLOW = new Set(('EON DATUM CORTEX PRISM SENTRIX LUCID ORION FORGE REDLINE EONP API JSON CSV HTTPS ID P-256 Ed25519 ' +
  'px ms dp KB MB GB TB s min h m d px/s ' + lang + ' en ar').split(/\s+/).filter(Boolean));
const LANGS = new Set(['English', 'العربية']);
const out = {};
for (const r of routes) {
  await p.goto(base + '/' + r, { waitUntil: 'domcontentloaded' });
  await new Promise(x => setTimeout(x, 1400));
  const g = await guard(r);
  if (!g.ok) {
    console.error(JSON.stringify({ error: 'subject guard failed: the page is not the language being audited', got: g }, null, 1));
    await b.close(); server.close(); process.exit(3);
  }
  const words = await p.evaluate((LANGS) => {
    /* the live document's own innerText: it respects rendering, so a hidden English copy elsewhere in the
       DOM is not counted as a visible string, and the language picker's own names are dropped */
    const t = document.body.innerText || '';
    /* Unicode-aware: a Latin-only pattern splits accented words into fragments ("ÉTAT" -> "TAT",
       "SYSTÈME" -> "SYST"+"ME"), which inflates every non-English count with pieces of words */
    const w = (t.match(/[\p{L}][\p{L}'\u2019-]{1,}/gu) || []).filter(x => /[A-Za-z]/.test(x));
    return w.filter(x => LANGS.indexOf(x) < 0);
  }, [...LANGS]);
  const bad = [...new Set(words)].filter(w => !ALLOW.has(w) && !/^[0-9a-f]{8,}$/i.test(w));
  out[r] = bad;
}
/* read the meta before the browser goes away, or it is always null and the report claims a measurement it never took */
const meta = await p.evaluate(() => ({ lang: document.documentElement.lang, dir: document.documentElement.dir,
  ar: (document.body.innerText.match(/[\u0600-\u06FF]/g) || []).length, latin: (document.body.innerText.match(/[A-Za-z]/g) || []).length })).catch(() => null);
await b.close(); server.close();
const total = Object.values(out).reduce((a, v) => a + v.length, 0);
console.log(JSON.stringify({ subject: pub.includes('desktop') ? 'packaged desktop bundle' : 'web bundle', lang, hostScript: allowHost ? 'allowed' : 'blocked', lastRoute: meta, total, byRoute: out }, null, 1));
process.exit(0);
