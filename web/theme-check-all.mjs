import puppeteer from 'puppeteer-core';
const BASE='https://aethon-eon.pages.dev';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
for (const saved of ['dark','light','system']) {
  const p=await b.newPage(); const errs=[]; p.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,70))});
  await p.setViewport({width:576,height:900,deviceScaleFactor:2}); await p.setCacheEnabled(false);
  await p.goto(BASE+'/',{waitUntil:'networkidle2'});
  await p.evaluate(s=>{localStorage.clear(); localStorage.setItem('eon_theme',s)},saved);
  await p.evaluateOnNewDocument(()=>{window.__f=[];const rec=()=>{const d=document.documentElement;window.__f.push([Math.round(performance.now()),d.getAttribute('data-theme'),getComputedStyle(d).backgroundColor]);if(window.__f.length<3)requestAnimationFrame(rec)};requestAnimationFrame(rec)});
  await p.reload({waitUntil:'load'});
  const first=await p.evaluate(()=>window.__f[0]);
  if(saved==='light'){ await p.screenshot({path:'/downloads/v051-firstframe-light.png'}); }
  await new Promise(r=>setTimeout(r,700));
  const settled=await p.evaluate(()=>[document.documentElement.getAttribute('data-theme'),getComputedStyle(document.documentElement).backgroundColor]);
  console.log(saved.padEnd(7),'first frame', JSON.stringify(first), '| settled', JSON.stringify(settled), '| errors', errs.length);
  await p.close();
}
const v=await (await fetch(BASE+'/api/version')).json(); console.log('version', v.version, '|', v.notes);
await b.close();
