import puppeteer from 'puppeteer-core';
const B = 'https://aethon-eon.pages.dev/';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
await p.setCacheEnabled(false);
await p.goto(B, { waitUntil: 'networkidle2' });
await p.evaluate(() => { localStorage.clear(); localStorage.setItem('eon_lang', 'en'); localStorage.setItem('eon_open_v1', '1'); });
await p.reload({ waitUntil: 'networkidle2' }); await new Promise(r => setTimeout(r, 1600));

// why the real card will not show here, and a synthesized card to test the relabel path
const diag = await p.evaluate(() => {
  const out = { newer: typeof window.__aethonOtaState };
  const d = document.createElement('div'); d.id = 'otac'; d.className = 'ota';
  d.innerHTML = '<button class="otab" type="button" id="otago">Refresh</button><button class="otax" type="button" id="otax" aria-label="Close">&times;</button>';
  document.body.appendChild(d);
  return out;
});
console.log('synthesized card, EN label:', await p.evaluate(() => document.getElementById('otago').textContent));

await p.evaluate(() => { const b2 = [...document.querySelectorAll('button')].find(x => /^(EN|ع|DE|PS|🌐)$/.test(x.textContent.trim())); if (b2) b2.click(); });
await new Promise(r => setTimeout(r, 400));
await p.evaluate(() => { const el = document.querySelector('[data-l="ps"]'); if (el) el.click(); });
await new Promise(r => setTimeout(r, 1500));
console.log('after switch to ps:', await p.evaluate(() => ({ label: document.getElementById('otago').textContent, aria: document.getElementById('otax').getAttribute('aria-label') })));
console.log('errs', JSON.stringify(errs.slice(0, 3)));
await b.close();
