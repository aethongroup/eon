import puppeteer from 'puppeteer-core';
const B='https://aethon-eon.pages.dev/';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
const p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.setViewport({width:360,height:760,deviceScaleFactor:2}); await p.setCacheEnabled(false);
await p.goto(B,{waitUntil:'networkidle2'});
await p.evaluate(()=>{localStorage.clear();localStorage.setItem('eon_lang','ar');localStorage.setItem('eon_open_v1','1')});
await p.reload({waitUntil:'networkidle2'}); await new Promise(r=>setTimeout(r,2800));
const routes=['','#/entities','#/new','#/squads','#/net','#/market','#/dev','#/about'];
const out=[];
for(const r of routes){
  await p.evaluate(h=>{location.hash=h||'#/'},r); await new Promise(r=>setTimeout(r,900));
  const m=await p.evaluate(()=>{
    const de=document.documentElement; const over=de.scrollWidth-de.clientWidth;
    // elements spilling past either edge
    const spill=[...document.querySelectorAll('body *')].filter(e=>{const c=e.getBoundingClientRect();return c.width>0&&(c.right>de.clientWidth+1||c.left<-1)&&getComputedStyle(e).position!=='fixed'&&!e.closest('[style*="overflow"]')}).slice(0,3).map(e=>e.tagName+'.'+e.className+' '+Math.round(e.getBoundingClientRect().left)+'..'+Math.round(e.getBoundingClientRect().right));
    const latin=[...document.querySelectorAll('main *, #app *')].filter(e=>e.children.length===0&&/^[\x20-\x7e]{12,}$/.test((e.textContent||'').trim())&&!/EON|DATUM|API|Ed25519|JSON/.test(e.textContent)).slice(0,4).map(e=>e.textContent.trim().slice(0,40));
    return {dir:de.dir,over,spill,englishLeft:latin,h1:(document.querySelector('h1,h2')||{}).textContent};});
  const name=(r||'home').replace(/[#\/]/g,'');
  await p.screenshot({path:`/downloads/v052-ar360-${name||'home'}.png`});
  out.push([r||'home',JSON.stringify(m)]);
}
out.forEach(x=>console.log(x.join('  ')));console.log('errs',errs);await b.close();
