import puppeteer from 'puppeteer-core';
const B = 'https://aethon-eon.pages.dev/';
const LANGS = ['ar', 'he', 'fa', 'ur', 'ps', 'sd', 'ug', 'yi'];
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
await p.setCacheEnabled(false);
const out = [];
for (const lang of LANGS) {
  await p.goto(B, { waitUntil: 'networkidle2' });
  await p.evaluate(l => { localStorage.clear(); localStorage.setItem('eon_lang', l); localStorage.setItem('eon_open_v1', '1'); }, lang);
  await p.reload({ waitUntil: 'networkidle2' }); await new Promise(r => setTimeout(r, 1700));
  await p.evaluate(() => { location.hash = '#/about' }); await new Promise(r => setTimeout(r, 900));
  const m = await p.evaluate(() => {
    // find the painted element whose text carries the protocol token
    const els = [...document.querySelectorAll('body *')].filter(e => e.children.length === 0 && /EONP/.test(e.textContent || ''));
    const res = [];
    for (const el of els.slice(0, 3)) {
      const t = el.textContent;
      const i = t.indexOf('EONP');
      if (i < 0) continue;
      const r1 = document.createRange(); r1.setStart(el.firstChild, i); r1.setEnd(el.firstChild, i + 4); // "EONP"
      const j = t.indexOf('1.0', i);
      let r2 = null;
      if (j >= 0) { r2 = document.createRange(); r2.setStart(el.firstChild, j); r2.setEnd(el.firstChild, j + 3); }
      const a = r1.getBoundingClientRect(), c = r2 && r2.getBoundingClientRect();
      res.push({
        text: t.slice(0, 60),
        eonpX: Math.round(a.left), numX: c ? Math.round(c.left) : null,
        flipped: !!(c && c.left < a.left),
      });
    }
    return { dir: document.documentElement.dir, res };
  });
  out.push({ lang, ...m });
  await p.screenshot({ path: `/downloads/v054-rtl-${lang}-about.png`, clip: { x: 0, y: 380, width: 390, height: 260 } });
}
console.log(JSON.stringify(out, null, 1));
console.log('errs', JSON.stringify(errs.slice(0, 3)));
await b.close();
