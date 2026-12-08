import puppeteer from 'puppeteer-core';
const BASE='https://aethon-eon.pages.dev';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
const p=await b.newPage();
await p.setViewport({width:576,height:900,deviceScaleFactor:1}); await p.setCacheEnabled(false);
await p.goto(BASE+'/',{waitUntil:'networkidle2'});
await p.evaluate(()=>{localStorage.clear(); localStorage.setItem('eon_theme','light')});
await p.evaluateOnNewDocument(()=>{
  window.__frames=[];
  const rec=()=>{
    const de=document.documentElement, cs=getComputedStyle(de), bd=document.body?getComputedStyle(document.body):null;
    window.__frames.push({t:Math.round(performance.now()), theme:de.getAttribute('data-theme'), htmlBg:cs.backgroundColor, bodyBg:bd?bd.backgroundColor:null});
    if(window.__frames.length<6) requestAnimationFrame(rec);
  };
  requestAnimationFrame(rec);
});
await p.reload({waitUntil:'load'});
await new Promise(r=>setTimeout(r,1200));
console.log('first frames', JSON.stringify(await p.evaluate(()=>window.__frames),null,1));
await b.close();
