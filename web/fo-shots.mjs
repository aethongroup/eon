import puppeteer from 'puppeteer-core';
const BASE='http://127.0.0.1:8899';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
async function shot(w,h,lang,theme,file,ms=3200){
  const ctx=await b.createBrowserContext();
  const p=await ctx.newPage();
  await p.setViewport({width:w,height:h,deviceScaleFactor:2});
  await p.goto(BASE+'/',{waitUntil:'networkidle2'});
  if(lang||theme){
    await p.evaluate((l,t)=>{ if(l)localStorage.setItem('eon_lang',l); if(t)localStorage.setItem('eon_theme',t); localStorage.removeItem('eon_open_v1'); }, lang, theme);
    await p.reload({waitUntil:'networkidle2'});
  }
  await p.waitForSelector('#fo');
  await new Promise(r=>setTimeout(r,ms));
  await p.screenshot({path:file});
  const geo=await p.evaluate(()=>{const f=document.querySelector('.fob').getBoundingClientRect();return {top:Math.round(f.top),bottom:Math.round(f.bottom),vh:window.innerHeight}});
  console.log(file, JSON.stringify(geo));
  await p.close();
}
await shot(576,900,null,null,'/downloads/eon-v044-fo-576.png');
await shot(1440,900,null,null,'/downloads/eon-v044-fo-desktop.png');
await shot(576,900,'ar',null,'/downloads/eon-v044-fo-ar.png');
await shot(576,900,null,'light','/downloads/eon-v044-fo-light.png');
await b.close();
