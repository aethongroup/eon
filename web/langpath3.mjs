import puppeteer from 'puppeteer-core';
const B = 'https://aethon-eon.pages.dev/';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });
await p.setCacheEnabled(false);
const ALLOW = /^(EON|DATUM|Ed25519|EONP|API|JSON|HTTPS|P-256|PS|EN|AM|PM|Scout|Tutor|Planner|Writer|Coach|Analyst|ON|OFF|CSV|ID|v0|v1|eon|AI)$/;
const lat = s => (String(s).match(/[A-Za-z][A-Za-z0-9.\-/]*/g) || []).filter(w => !ALLOW.test(w));

const routes = ['#/', '#/entities', '#/new', '#/about'];
const out = {};
for (const r of routes) {
  await p.goto(B, { waitUntil: 'networkidle2' });
  await p.evaluate(() => { localStorage.setItem('eon_lang', 'ps'); localStorage.setItem('eon_open_v1', '1'); });
  await p.reload({ waitUntil: 'networkidle2' }); await new Promise(x => setTimeout(x, 1700));
  await p.evaluate(h => { location.hash = h }, r); await new Promise(x => setTimeout(x, 800));
  out[r] = await p.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim());
}

// first open screen in ps: never opened before
await p.goto(B, { waitUntil: 'networkidle2' });
await p.evaluate(() => { localStorage.clear(); localStorage.setItem('eon_lang', 'ps'); });
await p.reload({ waitUntil: 'networkidle2' }); await new Promise(x => setTimeout(x, 2200));
const first = await p.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim().slice(0, 700));
const foShot = '/downloads/v054-ps390-firstopen.png';
await p.screenshot({ path: foShot });

// switch language while a screen is already drawn, then look for leftover English
await p.evaluate(() => { localStorage.setItem('eon_open_v1', '1'); localStorage.setItem('eon_lang', 'en'); });
await p.reload({ waitUntil: 'networkidle2' }); await new Promise(x => setTimeout(x, 1500));
await p.evaluate(() => { location.hash = '#/about' }); await new Promise(x => setTimeout(x, 700));
await p.evaluate(() => { const b2 = [...document.querySelectorAll('button')].find(x => /^(EN|ع|DE|PS|🌐)$/.test(x.textContent.trim())); if (b2) b2.click(); });
await new Promise(x => setTimeout(x, 400));
await p.evaluate(() => { const el = document.querySelector('[data-l="ps"]'); if (el) el.click(); });
await new Promise(x => setTimeout(x, 1500));
const afterSwitch = await p.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim());

for (const r of routes) console.log(r, 'latin words:', JSON.stringify(lat(out[r]).slice(0, 12)));
console.log('first-open latin:', JSON.stringify(lat(first).slice(0, 12)));
console.log('after-switch latin:', JSON.stringify(lat(afterSwitch).slice(0, 12)));
console.log('first-open text:', JSON.stringify(first.slice(0, 260)));
console.log('errs', JSON.stringify(errs.slice(0, 3)));
await b.close();
