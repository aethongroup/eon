import puppeteer from 'puppeteer-core';
const BASE='https://aethon-eon.pages.dev';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
const p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error')errs.push('console:'+m.text().slice(0,80))});
await p.setViewport({width:576,height:900}); await p.setCacheEnabled(false);
await p.goto(BASE+'/',{waitUntil:'networkidle2'});
console.log('after first load keys', await p.evaluate(()=>Object.keys(localStorage)));
await p.evaluate(()=>localStorage.clear());
await p.reload({waitUntil:'networkidle2'});
for (const t of [300,800,1500,3000]) {
  await new Promise(r=>setTimeout(r,t===300?300:t-  (t===800?300:t===1500?800:1500)));
  console.log(t+'ms', JSON.stringify(await p.evaluate(()=>({fo:!!document.getElementById('fo'), keys:Object.keys(localStorage), sig:document.querySelector('.fow')?.innerText||null}))));
}
console.log('errs', errs.slice(0,4));
await b.close();
