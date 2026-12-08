import puppeteer from 'puppeteer-core';
const B = 'https://aethon-eon.pages.dev/';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
await p.setCacheEnabled(false);
await p.goto(B, { waitUntil: 'networkidle2' });
await p.evaluate(() => { localStorage.clear(); localStorage.setItem('eon_lang', 'en'); localStorage.setItem('eon_open_v1', '1'); });
await p.reload({ waitUntil: 'networkidle2' }); await new Promise(r => setTimeout(r, 1600));

const card = () => p.evaluate(() => { const c = document.getElementById('otac'); return c ? c.innerText.replace(/\s+/g, ' ').trim() : '(no card)'; });
await p.evaluate(() => window.__aethonOtaState.show('9.9.9', ''));
await new Promise(r => setTimeout(r, 500));
console.log('EN card:', JSON.stringify(await card()));

// switch to Pashto with the card on screen
await p.evaluate(() => { const b2 = [...document.querySelectorAll('button')].find(x => /^(EN|ع|DE|PS|🌐)$/.test(x.textContent.trim())); if (b2) b2.click(); });
await new Promise(r => setTimeout(r, 400));
await p.evaluate(() => { const el = document.querySelector('[data-l="ps"]'); if (el) el.click(); });
await new Promise(r => setTimeout(r, 1500));
console.log('PS card after switch:', JSON.stringify(await card()));

// and after a reload in ps with the card forced again
await p.reload({ waitUntil: 'networkidle2' }); await new Promise(r => setTimeout(r, 1700));
await p.evaluate(() => window.__aethonOtaState.show('9.9.9', ''));
await new Promise(r => setTimeout(r, 500));
console.log('PS card after reload:', JSON.stringify(await card()));
await p.screenshot({ path: '/downloads/v054-ps390-otacard.png' });
console.log('errs', JSON.stringify(errs.slice(0, 3)));
await b.close();
