import puppeteer from 'puppeteer-core';
const B = 'https://aethon-eon.pages.dev/';
const LANGS = ['ar', 'he', 'fa', 'ur', 'ps', 'sd', 'ug', 'yi'];
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
await p.setCacheEnabled(false);
const rows = [];
for (const lang of LANGS) {
  await p.goto(B, { waitUntil: 'networkidle2' });
  await p.evaluate(l => { localStorage.clear(); localStorage.setItem('eon_lang', l); localStorage.setItem('eon_open_v1', '1'); }, lang);
  await p.reload({ waitUntil: 'networkidle2' }); await new Promise(r => setTimeout(r, 1700));
  await p.evaluate(() => { location.hash = '#/about' }); await new Promise(r => setTimeout(r, 900));
  const m = await p.evaluate(() => {
    const txt = document.body.innerText;
    const LRI = (txt.match(/\u2066/g) || []).length, PDI = (txt.match(/\u2069/g) || []).length;
    const el = [...document.querySelectorAll('body *')].find(e => e.children.length === 0 && /EONP/.test(e.textContent || ''));
    let order = null, flipped = null;
    if (el) {
      const t = el.textContent, i = t.indexOf('EONP'), j = t.indexOf('1.0', i);
      const r1 = document.createRange(); r1.setStart(el.firstChild, i); r1.setEnd(el.firstChild, i + 4);
      const a = r1.getBoundingClientRect();
      if (j >= 0) {
        const r2 = document.createRange(); r2.setStart(el.firstChild, j); r2.setEnd(el.firstChild, j + 3);
        const c = r2.getBoundingClientRect();
        order = [Math.round(a.left), Math.round(c.left)];
        flipped = c.left < a.left;
      }
    }
    return { dir: document.documentElement.dir, LRI, PDI, order, flipped };
  });
  rows.push({ lang, ...m });
  await p.screenshot({ path: `/downloads/v054-bidi-${lang}.png`, clip: { x: 0, y: 420, width: 390, height: 210 } });
}
console.log(JSON.stringify(rows));
console.log('errs', JSON.stringify(errs.slice(0, 3)));
await b.close();
