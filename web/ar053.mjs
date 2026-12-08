import puppeteer from 'puppeteer-core';
const B = process.env.BASE || 'http://127.0.0.1:8099/';
const OUT = process.env.OUT || '/downloads';
const TAG = process.env.TAG || 'v053';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.setViewport({ width: 360, height: 760, deviceScaleFactor: 2 }); await p.setCacheEnabled(false);
await p.goto(B, { waitUntil: 'networkidle2' });
await p.evaluate(() => { localStorage.clear(); localStorage.setItem('eon_lang', 'ar'); localStorage.setItem('eon_open_v1', '1'); });
await p.reload({ waitUntil: 'networkidle2' }); await new Promise(r => setTimeout(r, 2500));

const ALLOW = /^(EON|DATUM|Ed25519|EONP|API|JSON|HTTPS|P-256|v0|Scout|Tutor|Planner|Writer|Coach|Analyst)$/;
const latinWords = s => (String(s).match(/[A-Za-z][A-Za-z0-9.\-/]*/g) || []).filter(w => !ALLOW.test(w));

// 1. starter cards on #/entities
await p.evaluate(() => { location.hash = '#/entities' }); await new Promise(r => setTimeout(r, 900));
const cards = await p.evaluate(() => [...document.querySelectorAll('.card')].filter(c=>c.querySelector('[data-st]')).map(c => ({
  name: (c.querySelector('b') || {}).textContent || '',
  purpose: (c.querySelector('.mu.sm') || {}).textContent || '',
  chips: [...c.querySelectorAll('.chip')].map(x => x.textContent)
})));
console.log('cards', cards.length);
let bad = 0;
cards.forEach(c => { const l = [...latinWords(c.purpose), ...c.chips.flatMap(latinWords)]; if (l.length) { bad++; console.log('  LATIN in card', c.name, l.join(',')); } });
console.log('card purpose sample:', cards[0] && cards[0].purpose);
console.log('card chips sample:', cards[0] && cards[0].chips.join(' / '));
await p.screenshot({ path: `${OUT}/${TAG}-ar360-entities.png` });

// 2. create from the first starter, check the stored genome
await p.evaluate(() => { const btn = document.querySelector('[data-st]'); if (btn) btn.click(); });
await new Promise(r => setTimeout(r, 1800));
const ent = await p.evaluate(() => {
  const raw = localStorage.getItem('eon_v1') || '{}';
  let d = {}; try { d = JSON.parse(raw) } catch (e) { }
  const list = Object.values(d.entities || {});
  const e = list[list.length - 1];
  return e ? { name: e.name, purpose: e.purpose, traits: e.traits, skills: e.skills, goals: e.goals, lifecycle: e.lifecycle } : null;
});
console.log('created entity:', JSON.stringify(ent).slice(0, 400));
if (ent) console.log('genome latin:', [...latinWords(ent.purpose), ...(ent.traits || []).flatMap(latinWords), ...(ent.skills || []).flatMap(latinWords), ...(ent.goals || []).flatMap(latinWords)].join(',') || 'none');
await p.screenshot({ path: `${OUT}/${TAG}-ar360-entity.png` });

// 3. About layers
await p.evaluate(() => { location.hash = '#/about' }); await new Promise(r => setTimeout(r, 900));
const layers = await p.evaluate(() => [...document.querySelectorAll('.tg')].map(t => ({
  name: (t.querySelector('b') || {}).textContent || '',
  desc: (t.querySelector('.mu') || {}).textContent || '',
  status: (t.querySelector('.pill') || {}).textContent || ''
})));
console.log('layers', layers.length);
layers.forEach(l => { const x = [...latinWords(l.name), ...latinWords(l.desc), ...latinWords(l.status)]; if (x.length) { bad++; console.log('  LATIN in layer', l.name, x.join(',')); } });
console.log('layer sample:', JSON.stringify(layers[0]), JSON.stringify(layers[10]));
await p.screenshot({ path: `${OUT}/${TAG}-ar360-about.png` });

// 4. overflow check across routes
const routes = ['', '#/entities', '#/new', '#/about'];
for (const r of routes) {
  await p.evaluate(h => { location.hash = h || '#/' }, r); await new Promise(r => setTimeout(r, 700));
  const m = await p.evaluate(() => { const de = document.documentElement; return { dir: de.dir, over: de.scrollWidth - de.clientWidth, h: document.body.scrollHeight }; });
  console.log('route', r || 'home', JSON.stringify(m));
}
// 5. desktop width sanity for the two touched screens
await p.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });
await p.evaluate(() => { location.hash = '#/about' }); await new Promise(r => setTimeout(r, 800));
await p.screenshot({ path: `${OUT}/${TAG}-ar1280-about.png` });
await p.evaluate(() => { location.hash = '#/entities' }); await new Promise(r => setTimeout(r, 800));
await p.screenshot({ path: `${OUT}/${TAG}-ar1280-entities.png` });
console.log('latin cells:', bad);
console.log('errs', errs);
await b.close();
