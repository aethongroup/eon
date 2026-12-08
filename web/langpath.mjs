import puppeteer from 'puppeteer-core';
const B = 'https://aethon-eon.pages.dev/';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
await p.setCacheEnabled(false);

const READ = () => p.evaluate(() => {
  const grab = sel => [...document.querySelectorAll(sel)].map(x => x.textContent.trim()).filter(Boolean);
  return {
    h: grab('h1,h2,h3').slice(0, 8),
    labels: grab('label,.mu.sm,.note,.pill').slice(0, 10),
    btns: grab('button').slice(0, 10),
    lang: localStorage.getItem('eon_lang'),
    dict: !!(window.EONTR && window.EONTR[localStorage.getItem('eon_lang')]),
  };
});

// pick Pashto through the UI, the way a user would
async function switchTo(code) {
  await p.evaluate(() => { const btn = document.querySelector('[data-lang-open],#langBtn,.lbtn'); if (btn) btn.click(); });
  await p.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find(x => /^(ع|AR|DE|EN|🌐)$/.test(x.textContent.trim()) || x.id === 'lbtn');
    if (btn) btn.click();
  });
  await new Promise(r => setTimeout(r, 400));
  const clicked = await p.evaluate(c => {
    const el = document.querySelector(`[data-l="${c}"]`);
    if (!el) return false;
    el.click(); return true;
  }, code);
  await new Promise(r => setTimeout(r, 1600));
  return clicked;
}

const out = {};

// A: switch language in-app, then go to a screen drawn after the switch
await p.goto(B, { waitUntil: 'networkidle2' });
await p.evaluate(() => { localStorage.clear(); localStorage.setItem('eon_lang', 'en'); localStorage.setItem('eon_open_v1', '1'); });
await p.reload({ waitUntil: 'networkidle2' }); await new Promise(r => setTimeout(r, 1500));
await p.evaluate(() => { location.hash = '#/entities' }); await new Promise(r => setTimeout(r, 700));
const clicked = await switchTo('ps');
out.switched = clicked;
await p.evaluate(() => { location.hash = '#/about' }); await new Promise(r => setTimeout(r, 900));
out.afterSwitch = await READ();

// B: reload, same language persisted
await p.reload({ waitUntil: 'networkidle2' }); await new Promise(r => setTimeout(r, 1800));
await p.evaluate(() => { location.hash = '#/about' }); await new Promise(r => setTimeout(r, 800));
out.afterReload = await READ();

// C: language set before first paint
await p.evaluate(() => { localStorage.setItem('eon_lang', 'ps'); });
await p.goto(B, { waitUntil: 'networkidle2' }); await new Promise(r => setTimeout(r, 1800));
await p.evaluate(() => { location.hash = '#/about' }); await new Promise(r => setTimeout(r, 800));
out.beforePaint = await READ();

// D: a string that is rendered once at boot and may not be re-drawn: first-open + ota card presence
out.boot = await p.evaluate(() => ({ dict: !!window.EONTR.ps, hasCard: !!document.querySelector('#ota,[id*=ota]') }));

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
console.log('clicked lang button:', clicked);
console.log('dict loaded after switch:', out.afterSwitch.dict, 'after reload:', out.afterReload.dict, 'before paint:', out.beforePaint.dict);
console.log('A==B', same(out.afterSwitch, out.afterReload), 'B==C', same(out.afterReload, out.beforePaint));
console.log('A h:', JSON.stringify(out.afterSwitch.h));
console.log('A labels:', JSON.stringify(out.afterSwitch.labels));
console.log('A btns:', JSON.stringify(out.afterSwitch.btns));
console.log('B h:', JSON.stringify(out.afterReload.h));
console.log('C h:', JSON.stringify(out.beforePaint.h));
console.log('C labels:', JSON.stringify(out.beforePaint.labels));
console.log('errs', JSON.stringify(errs.slice(0, 3)));
await p.screenshot({ path: '/downloads/v054-ps390-about.png' });
await b.close();
