import puppeteer from 'puppeteer-core';
const BASE='http://127.0.0.1:8899';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
const ctx=await b.createBrowserContext();
const p=await ctx.newPage();
await p.setViewport({width:576,height:900,deviceScaleFactor:2});
await p.goto(BASE+'/',{waitUntil:'networkidle2'});
await p.waitForSelector('#fo');
await new Promise(r=>setTimeout(r,3000));
const d=await p.evaluate(()=>{
  const q=s=>{const e=document.querySelector(s);if(!e)return null;const c=getComputedStyle(e);const r=e.getBoundingClientRect();
    return {s,op:c.opacity,disp:c.display,vis:c.visibility,color:c.color,fs:c.fontSize,w:Math.round(r.width),h:Math.round(r.height),top:Math.round(r.top),left:Math.round(r.left),txt:e.innerText.slice(0,40)}};
  return [q('.fob'),q('.fom'),q('.fow'),q('.fow b'),q('.fow span'),q('.fol'),q('.foc'),q('.fobt'),q('.fop')];
});
console.log(JSON.stringify(d,null,1));
await p.screenshot({path:'/downloads/eon-v044-firstopen-576-late.png'});
await b.close();
