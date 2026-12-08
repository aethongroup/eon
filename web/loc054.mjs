import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const p = await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.setViewport({width:360,height:760,deviceScaleFactor:2});
await p.goto('https://aethon-eon.pages.dev/', {waitUntil:'networkidle2'});
for (const lang of ['nl','fr','ja','hu','hi']) {
  await p.evaluate(l=>{localStorage.setItem('eon_lang',l);localStorage.setItem('eon_open_v1','1')},lang);
  await p.reload({waitUntil:'networkidle2'}); await new Promise(r=>setTimeout(r,1600));
  await p.evaluate(()=>{location.hash='#/entities'}); await new Promise(r=>setTimeout(r,700));
  const o = await p.evaluate(()=>{
    const c=[...document.querySelectorAll('.card')].find(x=>x.querySelector('[data-st]'));
    return {purpose:(c.querySelector('.mu.sm')||{}).textContent, chips:[...c.querySelectorAll('.chip')].map(x=>x.textContent).slice(0,4),
      over:document.documentElement.scrollWidth-document.documentElement.clientWidth};
  });
  console.log(lang, JSON.stringify(o));
  if (lang==='nl') await p.screenshot({path:'/downloads/v054-nl360-entities.png'});
  if (lang==='ja') await p.screenshot({path:'/downloads/v054-ja360-entities.png'});
}
console.log('errs', JSON.stringify(errs.slice(0,4)));
await b.close();
