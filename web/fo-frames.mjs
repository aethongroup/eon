import puppeteer from 'puppeteer-core';
const BASE='https://aethon-eon.pages.dev';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
const p=await b.newPage();
await p.setViewport({width:576,height:900,deviceScaleFactor:2}); await p.setCacheEnabled(false);
await p.goto(BASE+'/',{waitUntil:'networkidle2'});
await p.evaluate(()=>localStorage.clear());
await p.reload({waitUntil:'networkidle2'});
await p.waitForSelector('#fo',{timeout:8000});
const t0=Date.now();
for (const ms of [300,1000,2000,4000]) {
  const wait=ms-(Date.now()-t0); if(wait>0) await new Promise(r=>setTimeout(r,wait));
  const m=await p.evaluate(()=>{
    const f=document.querySelector('#fo .fom'), w=document.querySelector('#fo .fow'), b=document.querySelector('#fo .fob');
    const R=e=>{const r=e.getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)}};
    const fr=f?R(f):null, wr=w?R(w):null;
    const overlap = fr&&wr ? Math.max(0, Math.min(fr.y+fr.h, wr.y+wr.h) - Math.max(fr.y, wr.y)) : 0;
    return {film:fr, sig:wr, overlapPx:overlap, anims:document.getAnimations?document.getAnimations().map(a=>a.animationName||a.id||'?').slice(0,6):[],
      card:b?R(b):null, sigText:w?w.innerText.replace(/\n/g,' | '):null};
  });
  console.log(ms+'ms', JSON.stringify(m));
  await p.screenshot({path:`/downloads/frame-fo-${ms}.png`});
}
await b.close();
