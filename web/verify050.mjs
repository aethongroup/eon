import puppeteer from 'puppeteer-core';
const BASE='https://aethon-eon.pages.dev';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
const out={};
const v=await (await fetch(BASE+'/api/version')).json(); out.version=v.version; out.notes=v.notes;
for (const theme of ['dark','light']) {
  const p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  const assets=[]; p.on('response',r=>{if(/datum-mark/.test(r.url())) assets.push([r.url().split('/').pop(), r.status()])});
  await p.setViewport({width:576,height:900,deviceScaleFactor:2}); await p.setCacheEnabled(false);
  await p.goto(BASE+'/',{waitUntil:'networkidle2'});
  await p.evaluate(t=>{localStorage.clear(); localStorage.setItem('eon_theme',t)},theme);
  await p.reload({waitUntil:'networkidle2'});
  await p.waitForSelector('#fo',{timeout:9000});
  await new Promise(r=>setTimeout(r,2000));
  const fo=await p.evaluate(()=>{const i=document.querySelector('#fo .fow .dmk'); const r=i?i.getBoundingClientRect():null;
    return {sig:document.querySelector('#fo .fow').innerText.replace(/\n/g,' | '), markBox:r?[Math.round(r.width),Math.round(r.height)]:null,
      markBg:i?getComputedStyle(i).backgroundImage:null, theme:document.documentElement.getAttribute('data-theme')};});
  await p.screenshot({path:`/downloads/v050-fo-576-${theme}.png`});
  await p.click('.fobt'); await new Promise(r=>setTimeout(r,800));
  const bar=await p.evaluate(()=>{const i=document.querySelector('.brand .dmk'); const r=i?i.getBoundingClientRect():null;
    return {brand:document.querySelector('.brand').innerText.replace(/\n/g,' | '), markBox:r?[Math.round(r.width),Math.round(r.height)]:null,
      markBg:i?getComputedStyle(i).backgroundImage:null};});
  await p.screenshot({path:`/downloads/v050-topbar-576-${theme}.png`});
  out[theme]={fo,bar,assets,errs};
  await p.close();
}
console.log(JSON.stringify(out,null,1)); await b.close();
