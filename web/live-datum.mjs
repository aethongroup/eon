import puppeteer from 'puppeteer-core';
const BASE='https://aethon-eon.pages.dev';
const out={};
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
async function fresh(lang){
  const p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.setViewport({width:576,height:900,deviceScaleFactor:1});
  await p.setCacheEnabled(false);
  await p.goto(BASE+'/',{waitUntil:'networkidle2'});
  await p.evaluate(l=>{localStorage.clear(); if(l)localStorage.setItem('eon_lang',l)},lang);
  await p.reload({waitUntil:'networkidle2'});
  await p.waitForSelector('#fo',{timeout:8000});
  await new Promise(r=>setTimeout(r,700));
  const r=await p.evaluate(()=>({fow:document.querySelector('.fow')?.innerText.replace(/\n/g,' | '), foText:document.querySelector('#fo')?.innerText.replace(/\n/g,' | ').slice(0,200), lang:document.documentElement.lang, dir:document.documentElement.dir}));
  return {p,errs,r};
}
// EN first-open
let {p,errs,r}=await fresh(null);
out.en_firstopen=r; await p.screenshot({path:'/downloads/eon-v048-datum-firstopen-en.png'});
// dismiss, read home brand
await p.click('.fobt'); await new Promise(r=>setTimeout(r,900));
out.en_brand=await p.evaluate(()=>document.querySelector('.brand')?.innerText.replace(/\n/g,' | '));
out.en_title=await p.evaluate(()=>document.title);
await p.screenshot({path:'/downloads/eon-v048-datum-home-en.png'});
// sign-in popup copy
try{
  await p.evaluate(()=>{document.querySelector('#sgn')?.click()});
  await new Promise(r=>setTimeout(r,1200));
  out.signin=await p.evaluate(()=>document.body.innerText.match(/One account[^\n]*|DATUM account[^\n]*/g)?.slice(0,3)||null);
  await p.keyboard.press('Escape'); await new Promise(r=>setTimeout(r,400));
}catch(e){out.signin='err '+e.message}
out.en_errs=errs; await p.close();
// AR first-open
({p,errs,r}=await fresh('ar'));
out.ar_firstopen=r; await p.screenshot({path:'/downloads/eon-v048-datum-firstopen-ar.png'});
await p.click('.fobt'); await new Promise(r=>setTimeout(r,900));
out.ar_brand=await p.evaluate(()=>document.querySelector('.brand')?.innerText.replace(/\n/g,' | '));
out.ar_errs=errs; await p.close();
// live assets
const v=await (await fetch(BASE+'/api/version')).json(); out.version=v;
const h=await (await fetch(BASE+'/api/health')).json(); out.health={ok:h.ok,version:h.version};
const js=await (await fetch(BASE+'/eon.js')).text();
out.eonjs_has048=js.includes("var VER='0.48'");
out.eonjs_aethon=[...new Set(js.match(/.{0,14}AETHON.{0,16}/g)||[])];
out.eonjs_datum=(js.match(/DATUM/g)||[]).length;
const idx=await (await fetch(BASE+'/')).text();
out.index_meta=(idx.match(/<meta name="description"[^>]*>/)||[''])[0];
const man=await (await fetch(BASE+'/manifest.webmanifest')).text(); out.manifest_desc=JSON.parse(man).description;
const auth=await (await fetch(BASE+'/aethon-auth.js')).text();
out.auth_aethon=(auth.match(/AETHON/g)||[]).length;
console.log(JSON.stringify(out,null,1));
await b.close();
