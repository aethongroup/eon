import puppeteer from 'puppeteer-core';
const BASES = { before: 'https://14a149e6.aethon-eon.pages.dev/', after: 'https://93b97c98.aethon-eon.pages.dev/' };
const LANGS = ['ar', 'he', 'fa', 'ur', 'ps', 'sd', 'ug', 'yi'];
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
await p.setCacheEnabled(false);
const rows = [];
for (const lang of LANGS) {
  const row = { lang };
  for (const [tag, base] of Object.entries(BASES)) {
    await p.goto(base, { waitUntil: 'networkidle2' });
    await p.evaluate(l => { localStorage.clear(); localStorage.setItem('eon_lang', l); localStorage.setItem('eon_open_v1', '1'); }, lang);
    await p.reload({ waitUntil: 'networkidle2' }); await new Promise(r => setTimeout(r, 1600));
    const counts = {};
    for (const r of ['#/about', '#/entities']) {
      await p.evaluate(h => { location.hash = h }, r); await new Promise(x => setTimeout(x, 800));
      counts[r] = await p.evaluate(() => {
        const t = document.body.innerText;
        return { LRI: (t.match(/\u2066/g) || []).length, PDI: (t.match(/\u2069/g) || []).length };
      });
    }
    row[tag] = counts;
  }
  rows.push(row);
}
console.log(JSON.stringify(rows));
console.log('errs', JSON.stringify(errs.slice(0, 3)));
await b.close();
