import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const p = await b.newPage(); await p.setViewport({width:1280,height:900});
await p.goto('https://aethon-eon.pages.dev/', {waitUntil:'networkidle2'});
for (const lang of ['ar','en','de']) {
  await p.evaluate(l => { localStorage.setItem('eon_lang', l); localStorage.setItem('eon_open_v1','1'); }, lang);
  await p.reload({waitUntil:'networkidle2'}); await new Promise(r=>setTimeout(r,1800));
  await p.evaluate(()=>{location.hash='#/about'}); await new Promise(r=>setTimeout(r,800));
  const o = await p.evaluate(()=>{
    const hs=[...document.querySelectorAll('h1,h2,h3,h4,.h,.ttl,b,strong')].map(x=>x.textContent.trim()).filter(t=>t&&t.length<60);
    const hd = hs.filter(t=>/\d|layer|طبقة|Schicht|Nine|Eleven|إحدى|elf/i.test(t));
    const tg=[...document.querySelectorAll('.tg')];
    const rows = tg.slice(0,12).map(t=>(t.querySelector('b')||{}).textContent);
    return {hd: [...new Set(hd)].slice(0,6), tg: tg.length, rows};
  });
  console.log(lang, JSON.stringify(o));
}
await b.close();
