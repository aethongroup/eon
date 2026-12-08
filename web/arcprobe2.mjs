import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage();
await p.setViewport({ width: 1280, height: 900 });
await p.goto('https://aethon-eon.pages.dev/', { waitUntil: 'networkidle2' });
await p.evaluate(() => { localStorage.clear(); localStorage.setItem('eon_lang', 'en'); localStorage.setItem('eon_open_v1', '1'); });
await p.reload({ waitUntil: 'networkidle2' }); await new Promise(r => setTimeout(r, 2500));
await p.evaluate(() => { location.hash = '#/about' }); await new Promise(r => setTimeout(r, 800));
await p.screenshot({ path: '/downloads/v053live-en1280-about.png' });
const info = await p.evaluate(() => {
  const out = [];
  for (const e of document.querySelectorAll('svg, div, span')) {
    const r = e.getBoundingClientRect();
    if (r.left > 1020 && r.left < 1130 && r.top > 280 && r.top < 420 && r.width > 8 && r.height > 8) out.push({ tag: e.tagName, cls: (e.className || '').toString().slice(0, 50), w: Math.round(r.width), h: Math.round(r.height), html: e.outerHTML.slice(0, 120) });
  }
  return out.slice(0, 8);
});
console.log(JSON.stringify(info, null, 1));
await b.close();
