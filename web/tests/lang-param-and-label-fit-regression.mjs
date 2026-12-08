/* Two rules that a shared link and a long label both depend on.
 *
 * 1. ?lang=<code> opens the page in that language, even over a stored choice, and the language chip writes the
 *    choice back into the address bar, so a link can carry it. Without this a verifier cannot see a translated
 *    page at all: the switch is a chip and the URL was ignored.
 * 2. A label box keeps its words whole: German compounds and Welsh words run two to three times the English
 *    key, so the box gets room for two lines, the bar grows with the label, and a control beside a description
 *    keeps its own width instead of collapsing into a tall column of one word per line.
 *
 * Both halves plant the defect back and require the check to fail, or the pass means nothing.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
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
const open = async (w, h, url) => {
  const p = await b.newPage();
  await p.setViewport({ width: w, height: h });
  await p.setRequestInterception(true);
  p.on('request', r => { const u = r.url(); if (!/^http:\/\/127\.0\.0\.1/.test(u) && !/^data:/.test(u) && !/datumhq\.pages\.dev/.test(u)) return r.abort(); r.continue(); });
  await p.goto(url, { waitUntil: 'domcontentloaded' });
  return p;
};

/* 1. the link carries the language, over a stored choice */
{
  const p = await open(390, 844, base + '/');
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('eon_lang', 'ar'); });
  await p.goto(base + '/?lang=de', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1400));
  const s = await p.evaluate(() => ({ lang: document.documentElement.lang, dir: document.documentElement.dir, search: location.search, text: document.querySelector('main').innerText }));
  if (s.lang !== 'de') fails.push(`?lang=de over a stored ar came up as "${s.lang}", so the URL does not carry the language`);
  if (s.dir !== 'ltr') fails.push(`?lang=de left the page in direction ${s.dir}`);
  if (s.search !== '?lang=de') fails.push(`?lang=de was dropped from the address bar (${s.search || 'no query'})`);
  if (!/ENTITÄTSKERN|Was ist|Entität/i.test(s.text)) fails.push('?lang=de rendered no German: the page did not load the German pack');
  /* Chinese: the base tag cannot say which script, so the aliases have to. zh-Hant is Traditional and must land
     on zh-TW, not on the Simplified pack that a plain base-tag fallback would hand it. */
  for (const [q, want] of [['zh-CN', 'zh'], ['zh-Hans', 'zh'], ['zh-Hant', 'zh-TW'], ['zh-HK', 'zh-TW']]) {
    await p.goto(base + '/?lang=' + q, { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 1200));
    const z = await p.evaluate(() => ({ lang: document.documentElement.lang, text: document.querySelector('main').innerText }));
    if (z.lang !== want) fails.push(`?lang=${q} came up as "${z.lang}", not "${want}", so the script is decided by the base tag`);
    if (!/[\u4e00-\u9fff]/.test(z.text)) fails.push(`?lang=${q} rendered no Chinese`);
  }
  /* tl is the canonical code for the language EON ships as fil, so a link written either way has to land on the
     fil pack. The pack is Latin script, so the proof is that the page is no longer the English one. */
  await p.goto(base + '/?lang=en', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1200));
  const enText = await p.evaluate(() => document.querySelector('main').innerText);
  for (const [q, want] of [['tl', 'fil'], ['fil', 'fil']]) {
    await p.goto(base + '/?lang=' + q, { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 1200));
    const z = await p.evaluate(() => ({ lang: document.documentElement.lang, text: document.querySelector('main').innerText }));
    if (z.lang !== want) fails.push(`?lang=${q} came up as "${z.lang}", not "${want}", so the alias did not reach the pack`);
    if (z.text === enText) fails.push(`?lang=${q} came up in English: the alias did not reach the fil pack`);
  }
  /* a code we do not ship must not become the page language */
  await p.goto(base + '/?lang=zz', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1200));
  const z = await p.evaluate(() => document.documentElement.lang);
  if (z === 'zz') fails.push('?lang=zz was accepted as a page language');
  /* 2. the chip writes the choice back into the URL */
  await p.goto(base + '/?lang=de', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1200));
  await p.click('#bL');
  await new Promise(r => setTimeout(r, 400));
  await p.evaluate(() => { const t = document.querySelector('[data-l="cy"]'); if (t) t.click(); });
  await new Promise(r => setTimeout(r, 1500));
  const c = await p.evaluate(() => ({ lang: document.documentElement.lang, search: location.search, text: document.querySelector('main').innerText }));
  if (c.lang !== 'cy') fails.push(`picking Welsh left the page in "${c.lang}"`);
  if (c.search !== '?lang=cy') fails.push(`picking Welsh left the address bar at "${c.search}", so the link would not carry the language`);
  if (!/STATWS Y SYSTEM|Endidau|Beth yw/i.test(c.text)) fails.push('picking Welsh rendered no Welsh');
  await p.close();
}

/* 3. label boxes keep their words whole and the bar follows the label */
for (const [w, h] of [[320, 720], [390, 844], [1280, 800]]) {
  for (const lang of ['de', 'cy']) {
    const p = await open(w, h, base + '/?lang=' + lang);
    await new Promise(r => setTimeout(r, 1400));
    const nav = await p.evaluate(() => {
      const bar = document.querySelector('nav.nav');
      const items = [...bar.querySelectorAll('a')];
      const cs = getComputedStyle(items[0]);
      const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2;
      return {
        barH: Math.round(bar.getBoundingClientRect().height),
        items: items.map(a => {
          /* The label's own line count, from a range over its text node: the anchor's height also carries the
             icon and its padding, so dividing that by the line height counts the icon as lines. */
          const tn = [...a.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
          let lines = 1, textW = 0;
          if (tn) {
            const rng = document.createRange(); rng.selectNodeContents(tn);
            const tr = rng.getBoundingClientRect();
            lines = Math.max(1, Math.round(tr.height / lh)); textW = tr.width;
          }
          /* Centred text overflows both edges, and scrollWidth only counts the right one, so the label's own
             rect is what says whether the words fit the box. */
          return { t: a.textContent.trim(), over: textW > a.clientWidth + 1, textW: Math.round(textW), boxW: a.clientWidth, lines };
        }),
        docW: document.documentElement.scrollWidth, vw: innerWidth,
      };
    });
    for (const it of nav.items) {
      if (it.over) fails.push(`${lang} ${w}px: the tab label "${it.t}" does not fit its box, so the word breaks or spills`);
      if (it.lines > 2) fails.push(`${lang} ${w}px: the tab label "${it.t}" takes ${it.lines} lines, and a label box gets room for two`);
    }
    if (nav.docW > nav.vw + 1) fails.push(`${lang} ${w}px: the page scrolls sideways (${nav.docW} > ${nav.vw})`);
    /* Planted control: a label longer than its box has to be caught by the same two checks. A flex item's
       min-width is its content, so forbidding the wrap would widen the item and overflow the bar instead of the
       label; a long compound word is what the box has to hold, so that is what the control plants. */
    await p.evaluate(() => {
      const a = document.querySelector('nav.nav a');
      const tn = [...a.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
      if (tn) tn.textContent = 'Donaudampfschifffahrtsgesellschaftskapitaenswitwe';
    });
    await new Promise(r => setTimeout(r, 250));
    const ctl = await p.evaluate(() => [...document.querySelectorAll('nav.nav a')].some(a => {
      const tn = [...a.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
      if (!tn) return false;
      const cs = getComputedStyle(a), lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2;
      const rng = document.createRange(); rng.selectNodeContents(tn);
      const tr = rng.getBoundingClientRect();
      return tr.width > a.clientWidth + 1 || Math.round(tr.height / lh) > 2;
    }));
    if (!ctl) fails.push(`${lang} ${w}px: control did not break a label with nowrap, so the label check is not measuring`);
    await p.close();
  }
}

/* 4. a control beside a description keeps its own width, in the longest label we ship */
for (const lang of ['de', 'cy']) {
  const p = await open(390, 844, base + '/?lang=' + lang);
  await new Promise(r => setTimeout(r, 1300));
  await p.evaluate(() => { location.hash = '#/about'; });
  await new Promise(r => setTimeout(r, 1200));
  const btn = await p.evaluate(() => {
    const e = document.getElementById('pN');
    if (!e) return null;
    const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
    const sp = document.createElement('span'); sp.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;font:' + cs.font;
    sp.textContent = e.textContent.trim().split(/\s+/).reduce((a, x) => x.length > a.length ? x : a, '');
    document.body.appendChild(sp); const wordW = sp.getBoundingClientRect().width; sp.remove();
    return { text: e.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height), wordW: Math.round(wordW) };
  });
  if (!btn) fails.push(`${lang}: the notification button is missing from the About screen`);
  else {
    if (btn.w < btn.wordW) fails.push(`${lang}: the notification button is ${btn.w}px wide for a ${btn.wordW}px word, so the label is squeezed`);
    if (btn.h > 60) fails.push(`${lang}: the notification button is ${btn.h}px tall for the label "${btn.text}", so it collapsed into a column`);
  }
  /* Planted control: the old row, which shared the line and squeezed the button. */
  await p.addStyleTag({ content: '.tg{flex-wrap:nowrap}.tg>.row{flex:1 1 0;min-width:0;flex-wrap:nowrap}.tg>.row .btn{flex:1 1 0;min-width:0}' });
  await new Promise(r => setTimeout(r, 300));
  const ctlH = await p.evaluate(() => { const e = document.getElementById('pN'); return e ? Math.round(e.getBoundingClientRect().height) : 0; });
  if (!(ctlH > 60)) fails.push(`${lang}: control did not squeeze the button back into a column (height ${ctlH}px), so the fit check is not measuring`);
  await p.close();
}
await b.close();
srv.close();
if (fails.length) { console.log('FAIL'); for (const f of fails) console.log('  - ' + f); process.exit(1); }
console.log('lang param: ?lang opens the page in that language and the chip writes it back; labels keep their words whole at 320, 390 and 1280 in German and Welsh, and both planted controls fail the same checks');
