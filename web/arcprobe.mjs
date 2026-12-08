import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage();
await p.setViewport({ width: 1280, height: 900 });
await p.goto('https://aethon-eon.pages.dev/', { waitUntil: 'networkidle2' });
await p.evaluate(() => { localStorage.clear(); localStorage.setItem('eon_lang', 'ar'); localStorage.setItem('eon_open_v1', '1'); });
await p.reload({ waitUntil: 'networkidle2' }); await new Promise(r => setTimeout(r, 2500));
await p.evaluate(() => { location.hash = '#/about' }); await new Promise(r => setTimeout(r, 800));
const info = await p.evaluate(() => {
  const els = [...document.querySelectorAll('body *')].filter(e => { const r = e.getBoundingClientRect(); return r.left > 1000 && r.left < 1130 && r.top > 280 && r.top < 420 && r.width > 0; });
  return els.slice(0, 6).map(e => ({ tag: e.tagName, cls: e.className && e.className.toString().slice(0, 60), txt: (e.textContent || '').trim().slice(0, 40), html: e.outerHTML.slice(0, 160) }));
});
console.log(JSON.stringify(info, null, 1));
await b.close();
