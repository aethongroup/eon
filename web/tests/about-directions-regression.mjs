/* The About page in both directions.
 *
 * 1.12.11 shipped with the eleven layer names and the live/partial status words in English in every language:
 * the lookup was exact after the pack keys were collapsed, and nothing rendered the page to look. The About
 * page is the one screen that states what EON is made of, in the reader's own script, so it is read here in
 * English (left to right) and in Arabic (right to left) and judged on what is on the screen, not in the source.
 *
 * For each direction: the document declares that language and direction, all eleven names are on the page in
 * that language's words, no English layer name is left behind in the Arabic page, the status words are that
 * language's words, and the page does not scroll sideways. A planted English layer name in the Arabic page must
 * be reported by the same comparison, or the comparison is decoration.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const src = fs.readFileSync(path.join(dir, 'eon.js'), 'utf8');
const row = src.match(/var layers=\[(\[.*?\])\];/);
if (!row) { console.error('FAIL vAbout no longer declares its layers'); process.exit(1); }
const layers = [...row[1].matchAll(/\['([A-Z]+)'/g)].map(m => m[1]);
if (layers.length !== 11) { console.error(`FAIL read ${layers.length} layer names, expected 11`); process.exit(1); }
const cap = k => k.charAt(0) + k.slice(1).toLowerCase();

/* The Arabic words, straight from the pack the page loads - the expectation is the pack's, not a copy typed
   into this test. */
const w = {}; w.window = w;
new Function('window', fs.readFileSync(path.join(dir, 'i18n', 'ar.js'), 'utf8'))(w);
const ar = w.EONTR && w.EONTR.ar;
if (!ar) { console.error('FAIL ar.js declares no pack'); process.exit(1); }
const arName = k => ar[k] || ar[cap(k)] || '';
const missingInPack = layers.filter(k => !arName(k) || arName(k) === k);
if (missingInPack.length) { console.error('FAIL the Arabic pack has no word for ' + missingInPack.join(', ')); process.exit(1); }

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.mp4': 'video/mp4' };
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  const p = path.join(dir, u === '/' ? 'index.html' : u);
  if (!p.startsWith(dir) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end('no'); }
  r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(r);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;

const b = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });
const fails = [];
let controlCaught = 0;
/* the comparison both the page and the planted control go through */
const englishLeft = text => layers.filter(k => new RegExp('\\b' + k + '\\b').test(text));
try {
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  /* The account control is a host script: blocked, so this measures the page EON ships, not the site it is
     hosted on, and the run needs no network. */
  await p.setRequestInterception(true);
  p.on('request', r => (r.url().startsWith(base) ? r.continue() : r.abort()));

  for (const [lang, dirWant] of [['en', 'ltr'], ['ar', 'rtl']]) {
    await p.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await p.evaluate(l => { localStorage.setItem('eon_lang', l); localStorage.setItem('eon.theme', 'dark'); }, lang);
    /* the language is read once at boot, and a hash change does not reload the document, so the page is
       reloaded in the language being read: without this the Arabic run measures an English page with an
       Arabic dir on <html>, which is exactly the shape that shipped in 1.12.11 */
    await p.goto(base + '/#/about', { waitUntil: 'domcontentloaded' });
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForSelector('.tg', { timeout: 15000 });
    const seen = await p.evaluate(() => {
      /* the About page has more than one card of rows; the layers card is the one that holds eleven */
      const card = [...document.querySelectorAll('.card')].find(c => c.querySelectorAll('.tg').length === 11);
      const rows = card ? [...card.querySelectorAll('.tg')] : [];
      return {
        lang: document.documentElement.lang, dir: document.documentElement.dir,
        names: rows.map(r => (r.querySelector('b') || {}).textContent || ''),
        pills: rows.map(r => ((r.querySelector('.pill') || {}).textContent || '').trim()),
        text: (document.querySelector('#app') || document.body).innerText,
        overflow: document.documentElement.scrollWidth - window.innerWidth
      };
    });
    if (seen.lang !== lang) fails.push(`${lang}: the document declares ${seen.lang}`);
    if (seen.dir !== dirWant) fails.push(`${lang}: the document direction is ${seen.dir}, expected ${dirWant}`);
    if (seen.names.length !== 11) fails.push(`${lang}: ${seen.names.length} layer rows rendered, expected 11`);
    const want = layers.map(k => (lang === 'ar' ? arName(k) : k));
    for (let i = 0; i < 11; i++) {
      const name = (seen.names[i] || '').replace(/^\d+\s*/, '').trim();
      if (!name) { fails.push(`${lang}: layer row ${i + 1} has no name`); continue; }
      if (!name.toUpperCase().includes(String(want[i]).toUpperCase())) fails.push(`${lang}: layer ${i + 1} reads "${name}", expected "${want[i]}"`);
    }
    /* the status words come from the state-key routing (stT), not from the English word */
    const english = seen.pills.filter(t => /^(LIVE|PARTIAL|PAUSED)$/.test(t));
    if (lang === 'ar' && english.length) fails.push(`ar: ${english.length} status pill(s) still read the English word`);
    if (seen.overflow > 1) fails.push(`${lang}: the page scrolls sideways by ${seen.overflow}px`);
    if (lang === 'ar') {
      const leftBehind = englishLeft(seen.text);
      if (leftBehind.length) fails.push('ar: English layer names still on the page: ' + leftBehind.join(', '));
      /* planted control: the same comparison, on a page with one English name written into it */
      const planted = await p.evaluate(() => {
        const t = document.createElement('div'); t.className = 'tg'; t.textContent = 'GENESIS';
        document.querySelector('#app').appendChild(t);
        return (document.querySelector('#app') || document.body).innerText;
      });
      if (englishLeft(planted).includes('GENESIS')) controlCaught++;
      else fails.push('the planted English layer name GENESIS was not caught');
    }
  }
} finally {
  await b.close(); srv.close();
}
if (fails.length) { fails.forEach(f => console.error('FAIL ' + f)); process.exit(1); }
console.log(`about both directions: 11 layer names and the status words read in English (ltr) and Arabic (rtl), no English name left in the Arabic page, no sideways scroll, and the planted GENESIS is caught`);
