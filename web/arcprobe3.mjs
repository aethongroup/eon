import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage();
await p.setViewport({ width: 1280, height: 900 });
for (const lang of ['en', 'ar']) {
  await p.goto('https://aethon-eon.pages.dev/', { waitUntil: 'networkidle2' });
  await p.evaluate(l => { localStorage.clear(); localStorage.setItem('eon_lang', l); localStorage.setItem('eon_open_v1', '1'); }, lang);
  await p.reload({ waitUntil: 'networkidle2' }); await new Promise(r => setTimeout(r, 2500));
  await p.evaluate(() => { location.hash = '#/about' }); await new Promise(r => setTimeout(r, 900));
  const found = await p.evaluate(() => {
    const hits = [];
    for (const x of [8, 12, 16, 20, 24, 28, 1060, 1064, 1068, 1072, 1076, 1080, 1084, 1088]) {
      for (const y of [320, 340, 360]) {
        for (const e of document.elementsFromPoint(x, y)) {
          const r = e.getBoundingClientRect();
          const cs = getComputedStyle(e);
          if (r.width < 400 && r.height < 400 && r.width > 0) hits.push({ x, y, tag: e.tagName, cls: (e.className || '').toString().slice(0, 40), w: Math.round(r.width), h: Math.round(r.height), l: Math.round(r.left), t: Math.round(r.top), shadow: cs.boxShadow.slice(0, 40), br: cs.borderRadius, bg: cs.backgroundImage.slice(0, 40) });
        }
      }
    }
    const seen = new Set(); const out = [];
    for (const h of hits) { const k = h.tag + h.cls + h.w + h.h + h.l + h.t; if (!seen.has(k)) { seen.add(k); out.push(h); } }
    return out.slice(0, 12);
  });
  console.log('== ' + lang, JSON.stringify(found, null, 0));
}
await b.close();
