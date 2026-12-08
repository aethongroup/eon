import puppeteer from 'puppeteer-core';
const BASE='https://aethon-eon.pages.dev';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
for (const lang of ['en','ar']) {
  const p=await b.newPage();
  await p.setViewport({width:576,height:900,deviceScaleFactor:2});
  await p.setCacheEnabled(false);
  await p.goto(BASE+'/',{waitUntil:'networkidle2'});
  await p.evaluate(l=>{localStorage.clear(); if(l!=='en')localStorage.setItem('eon_lang',l)},lang);
  await p.reload({waitUntil:'networkidle2'});
  await p.screenshot({path:`/downloads/v048-splash-view-576-${lang}.png`});
  await p.waitForSelector('#fo',{timeout:8000});
  await new Promise(r=>setTimeout(r,700));
  await p.screenshot({path:`/downloads/v048-firstopen-view-576-${lang}.png`});
  await p.click('.fobt'); await new Promise(r=>setTimeout(r,900));
  await p.screenshot({path:`/downloads/v048-topbar-view-576-${lang}.png`});
  const t=await p.evaluate(()=>({sig:document.querySelector('.fow')?.innerText.replace(/\n/g,' | '),brand:document.querySelector('.brand').innerText.replace(/\n/g,' | '),lang:document.documentElement.lang}));
  console.log(lang, JSON.stringify(t));
  await p.close();
}
await b.close();
