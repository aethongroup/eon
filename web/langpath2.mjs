import puppeteer from 'puppeteer-core';
const B = 'https://aethon-eon.pages.dev/';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
await p.setCacheEnabled(false);

const routes = ['#/', '#/entities', '#/new', '#/about'];
async function snap() {
  const o = {};
  for (const r of routes) {
    await p.evaluate(h => { location.hash = h }, r);
    await new Promise(x => setTimeout(x, 700));
    o[r] = await p.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim());
  }
  o.ota = await p.evaluate(() => ({ state: !!(window.__aethonOtaState), text: (document.querySelector('[id*=ota],.ota') || {}).innerText || '' }));
  return o;
}

// 1. English, create an entity from a starter, then switch to Pashto in-app
await p.goto(B, { waitUntil: 'networkidle2' });
await p.evaluate(() => { localStorage.clear(); localStorage.setItem('eon_lang', 'en'); localStorage.setItem('eon_open_v1', '1'); });
await p.reload({ waitUntil: 'networkidle2' }); await new Promise(r => setTimeout(r, 1500));
await p.evaluate(() => { location.hash = '#/entities' }); await new Promise(r => setTimeout(r, 700));
await p.evaluate(() => { const btn = document.querySelector('[data-st]'); if (btn) btn.click(); });
await new Promise(r => setTimeout(r, 1500));
const eid = await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('eon_v1') || '{}'); const l = Object.values(d.entities || {}); return l.length ? l[l.length - 1].id : ''; });
if (eid) routes.push('#/e/' + eid);
// open the language list through the header button, then click Pashto
await p.evaluate(() => { const b2 = [...document.querySelectorAll('button')].find(x => /^(EN|ع|DE|PS|🌐)$/.test(x.textContent.trim())); if (b2) b2.click(); });
await new Promise(r => setTimeout(r, 500));
const ok = await p.evaluate(() => { const el = document.querySelector('[data-l="ps"]'); if (!el) return false; el.click(); return true; });
await new Promise(r => setTimeout(r, 1800));
const A = await snap();

// 2. reload, language persisted
await p.reload({ waitUntil: 'networkidle2' }); await new Promise(r => setTimeout(r, 1900));
const Bs = await snap();

// 3. back to English through the UI, then navigate again
await p.evaluate(() => { const b2 = [...document.querySelectorAll('button')].find(x => /^(PS|EN|ع|DE|🌐)$/.test(x.textContent.trim())); if (b2) b2.click(); });
await new Promise(r => setTimeout(r, 500));
await p.evaluate(() => { const el = document.querySelector('[data-l="en"]'); if (el) el.click(); });
await new Promise(r => setTimeout(r, 1500));
const C = await snap();

console.log('switched to ps:', ok, 'entity:', eid ? 'yes' : 'no');
for (const r of routes) {
  console.log(r, 'A==B', A[r] === Bs[r], '| en-back==original-en-ish:', C[r] === A[r]);
  if (A[r] !== Bs[r]) {
    const a = A[r].split(' '), c = Bs[r].split(' ');
    const i = a.findIndex((w, ix) => w !== c[ix]);
    console.log('   first diff at word', i, JSON.stringify(a.slice(Math.max(0, i - 4), i + 6)), 'vs', JSON.stringify(c.slice(Math.max(0, i - 4), i + 6)));
  }
}
console.log('ota A', JSON.stringify(A.ota).slice(0, 200));
console.log('ota B', JSON.stringify(Bs.ota).slice(0, 200));
console.log('EN back sample:', JSON.stringify(C['#/about'].slice(0, 120)));
console.log('errs', JSON.stringify(errs.slice(0, 3)));
await p.screenshot({ path: '/downloads/v054-ps390-final.png' });
await b.close();
