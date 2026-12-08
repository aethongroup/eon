import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const p = await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.setViewport({width:390,height:844,deviceScaleFactor:2});
await p.goto('https://aethon-eon.pages.dev/', {waitUntil:'networkidle2'});
await p.evaluate(()=>{localStorage.clear();localStorage.setItem('eon_lang','de');localStorage.setItem('eon_open_v1','1')});
await p.reload({waitUntil:'networkidle2'}); await new Promise(r=>setTimeout(r,1800));
await p.evaluate(()=>{location.hash='#/entities'}); await new Promise(r=>setTimeout(r,800));
const o = await p.evaluate(()=>{
  const cards=[...document.querySelectorAll('.card')].filter(c=>c.querySelector('[data-st]'));
  return cards.slice(0,3).map(c=>({n:(c.querySelector('b')||{}).textContent,p:(c.querySelector('.mu.sm')||{}).textContent}));
});
console.log(JSON.stringify(o));
const st = await p.evaluate(()=>({lang:localStorage.getItem('eon_lang'),hasDe:!!(window.EONTR&&window.EONTR.de),keys:window.EONTR&&window.EONTR.de?Object.keys(window.EONTR.de).length:0, t:(document.querySelector('.card .mu.sm')||{}).textContent}));
console.log('state',JSON.stringify(st));
await p.screenshot({path:'/downloads/v054b-de390-entities.png'});
console.log('errs',JSON.stringify(errs));
await b.close();
