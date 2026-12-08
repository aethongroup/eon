import puppeteer from 'puppeteer-core';
const BASE='https://aethon-eon.pages.dev';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
const p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.setViewport({width:576,height:900}); await p.setCacheEnabled(false);
await p.evaluateOnNewDocument(()=>{
  window.__rec={splashRoot:0,video:0,fo:0,films:[]};
  new MutationObserver(ms=>{
    for(const m of ms) for(const n of m.addedNodes){
      if(n.nodeType!==1) continue;
      const z=(n.style&&n.style.zIndex)||'';
      if(z==='2147483000'){window.__rec.splashRoot++; window.__rec.video+=n.querySelectorAll('video').length;
        const v=n.querySelector('video'); if(v) window.__rec.films.push((v.querySelector('source')||{}).src||'');}
      if(n.id==='fo'){window.__rec.fo++; window.__rec.foSig=(n.querySelector('.fow')||{}).innerText||'';}
    }
  }).observe(document.documentElement,{childList:true,subtree:true});
});
await p.goto(BASE+'/',{waitUntil:'load'});
await p.evaluate(()=>localStorage.clear());
await p.reload({waitUntil:'load'});
await p.waitForSelector('#fo',{timeout:8000});
await new Promise(r=>setTimeout(r,1500));
const rec=await p.evaluate(()=>window.__rec);
const foText=await p.evaluate(()=>document.querySelector('#fo').innerText.replace(/\n/g,' | ').slice(0,90));
await p.click('.fobt'); await new Promise(r=>setTimeout(r,800));
const brand=await p.evaluate(()=>document.querySelector('.brand').innerText.replace(/\n/g,' | '));
const auth=await p.evaluate(async()=>{document.getElementById('sgn').click();await new Promise(r=>setTimeout(r,1200));
  const panel=[...document.querySelectorAll('div')].find(d=>/Welcome back/.test(d.innerText||'')&&d.offsetParent!==null);
  const t=panel?panel.innerText.replace(/\n/g,' | ').slice(0,80):null; document.querySelector('[aria-label="Close"],[class*=close]')?.click();
  await new Promise(r=>setTimeout(r,600)); return {t, closed:![...document.querySelectorAll('div')].some(d=>/Welcome back/.test(d.innerText||'')&&d.offsetParent!==null)};});
console.log(JSON.stringify({splash:{roots:rec.splashRoot,videos:rec.video,films:rec.films},firstOpen:{count:rec.fo,sig:rec.foSig,text:foText},brand,auth,errs},null,1));
await b.close();
