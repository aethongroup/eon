import puppeteer from 'puppeteer-core';
const BASE='https://aethon-eon.pages.dev';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
for(const lang of ['en','ar']){
  const p=await b.newPage();
  await p.setViewport({width:576,height:900,deviceScaleFactor:2});
  await p.setCacheEnabled(false);
  await p.goto(BASE+'/',{waitUntil:'networkidle2'});
  await p.evaluate(l=>{localStorage.clear(); if(l!=='en')localStorage.setItem('eon_lang',l)},lang);
  await p.reload({waitUntil:'networkidle2'});
  await p.waitForSelector('#fo',{timeout:8000});
  await new Promise(r=>setTimeout(r,3800));
  const info=await p.evaluate(()=>({splash:!!document.querySelector('[id^="eon-splash"]'), sig:document.querySelector('.fow')?.innerText.replace(/\n/g,' | '), text:document.querySelector('#fo')?.innerText.replace(/\n/g,' | ').slice(0,120)}));
  console.log(lang, JSON.stringify(info));
  await p.screenshot({path:`/downloads/eon-v048-datum-fo-${lang}.png`});
  await p.click('.fobt'); await new Promise(r=>setTimeout(r,1200));
  await p.screenshot({path:`/downloads/eon-v048-datum-home-${lang}.png`});
  await p.close();
}
await b.close();
