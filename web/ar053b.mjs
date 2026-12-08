import puppeteer from 'puppeteer-core';
const B = 'https://aethon-eon.pages.dev/';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.setViewport({ width: 360, height: 760, deviceScaleFactor: 2 }); await p.setCacheEnabled(false);
// English
await p.goto(B, { waitUntil: 'networkidle2' });
await p.evaluate(() => { localStorage.clear(); localStorage.setItem('eon_lang', 'en'); localStorage.setItem('eon_open_v1', '1'); });
await p.reload({ waitUntil: 'networkidle2' }); await new Promise(r => setTimeout(r, 2500));
await p.evaluate(() => { location.hash = '#/entities' }); await new Promise(r => setTimeout(r, 900));
const en = await p.evaluate(() => { const c = [...document.querySelectorAll('.card')].find(x => x.querySelector('[data-st]')); return { purpose: (c.querySelector('.mu.sm') || {}).textContent, chips: [...c.querySelectorAll('.chip')].map(x => x.textContent) } });
console.log('EN card:', JSON.stringify(en));
await p.screenshot({ path: '/downloads/v053live-en360-entities.png' });
// German still translated on About
await p.evaluate(() => { localStorage.setItem('eon_lang', 'de') }); await p.reload({ waitUntil: 'networkidle2' }); await new Promise(r => setTimeout(r, 2500));
await p.evaluate(() => { location.hash = '#/about' }); await new Promise(r => setTimeout(r, 900));
const de = await p.evaluate(() => { const t = [...document.querySelectorAll('.tg')][0]; return { name: (t.querySelector('b') || {}).textContent, desc: (t.querySelector('.mu') || {}).textContent } });
console.log('DE layer 1:', JSON.stringify(de));
// Arabic customize fill
await p.evaluate(() => { localStorage.clear(); localStorage.setItem('eon_lang', 'ar'); localStorage.setItem('eon_open_v1', '1'); });
await p.reload({ waitUntil: 'networkidle2' }); await new Promise(r => setTimeout(r, 2500));
await p.evaluate(() => { location.hash = '#/entities' }); await new Promise(r => setTimeout(r, 900));
await p.evaluate(() => { const btn = document.querySelector('[data-stc]'); if (btn) btn.click(); });
await new Promise(r => setTimeout(r, 1400));
const form = await p.evaluate(() => ({ name: (document.querySelector('#fn') || {}).value, purpose: (document.querySelector('#fp') || {}).value, skills: (document.querySelector('#fs') || {}).value }));
console.log('AR customize form:', JSON.stringify(form));
await p.screenshot({ path: '/downloads/v053live-ar360-new-prefilled.png' });
console.log('errs', errs);
await b.close();
