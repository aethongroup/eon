import puppeteer from 'puppeteer-core';
const B = 'https://aethon-eon.pages.dev/';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1.5 }); await p.setCacheEnabled(false);

// Arabic desktop
await p.goto(B, { waitUntil: 'networkidle2' });
await p.evaluate(() => { localStorage.clear(); localStorage.setItem('eon_lang', 'ar'); localStorage.setItem('eon_open_v1', '1'); });
await p.reload({ waitUntil: 'networkidle2' }); await new Promise(r => setTimeout(r, 2200));
await p.evaluate(() => { location.hash = '#/about' }); await new Promise(r => setTimeout(r, 900));
const info = await p.evaluate(() => {
  const nav = document.querySelector('.nav');
  const on = document.querySelector('.nav a.on');
  const cs = on ? getComputedStyle(on) : null;
  const navR = nav ? nav.getBoundingClientRect() : null;
  const onR = on ? on.getBoundingClientRect() : null;
  const hs = document.querySelector('h1, h2, .h1, .h2');
  const pills = [...document.querySelectorAll('.pill')].map(x => x.textContent.trim());
  return {
    dir: document.documentElement.dir,
    shadow: cs && cs.boxShadow,
    navRight: navR && Math.round(navR.right), onLeft: onR && Math.round(onR.left),
    heading: hs && hs.textContent.trim(),
    tg: document.querySelectorAll('.tg').length,
    pills: [...new Set(pills)].slice(0, 8),
    over: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});
console.log('AR1280', JSON.stringify(info));
await p.screenshot({ path: '/downloads/v054-ar1280-about.png' });
if (info.navRight && info.onLeft) {
  await p.screenshot({ path: '/downloads/v054-ar1280-navstrip.png', clip: { x: Math.max(0, 1280 - info.navRight - 20), y: 60, width: 240, height: 300 } });
}

// Arabic entity page: status badges
await p.evaluate(() => { location.hash = '#/entities' }); await new Promise(r => setTimeout(r, 700));
await p.evaluate(() => { const btn = document.querySelector('[data-st]'); if (btn) btn.click(); });
await new Promise(r => setTimeout(r, 1600));
const ent = await p.evaluate(() => {
  const pills = [...document.querySelectorAll('.pill, .badge, [class*=pill]')].map(x => x.textContent.trim()).filter(Boolean);
  const sel = document.querySelector('select');
  const opts = sel ? [...sel.options].map(o => o.textContent.trim()) : [];
  const lbl = [...document.querySelectorAll('label, .mu, .sm')].map(x => x.textContent.trim()).filter(t => t.length < 40).slice(0, 20);
  return { pills: [...new Set(pills)].slice(0, 10), opts, lbl };
});
console.log('AR entity', JSON.stringify(ent).slice(0, 900));
await p.screenshot({ path: '/downloads/v054-ar1280-entity.png' });

// English About heading + layer count
await p.evaluate(() => { localStorage.setItem('eon_lang', 'en') });
await p.reload({ waitUntil: 'networkidle2' }); await new Promise(r => setTimeout(r, 2200));
await p.evaluate(() => { location.hash = '#/about' }); await new Promise(r => setTimeout(r, 900));
const en = await p.evaluate(() => {
  const h = [...document.querySelectorAll('h1,h2,.h1,.h2,.ttl')].map(x => x.textContent.trim()).filter(Boolean).slice(0, 6);
  const tg = document.querySelectorAll('.tg').length;
  const pills = [...new Set([...document.querySelectorAll('.pill')].map(x => x.textContent.trim()))];
  return { headings: h, tg, pills };
});
console.log('EN1280', JSON.stringify(en));
await p.screenshot({ path: '/downloads/v054-en1280-about.png' });
console.log('pageerrors', JSON.stringify(errs.slice(0, 5)));
await b.close();
