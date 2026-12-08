import puppeteer from 'puppeteer-core';
const BASE='https://aethon-eon.pages.dev';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
const p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.setViewport({width:576,height:900,deviceScaleFactor:2}); await p.setCacheEnabled(false);
const out={launches:[]};
for (const i of [1,2]) {
  await p.goto(BASE+'/',{waitUntil:'networkidle2'});
  await p.evaluate(()=>localStorage.removeItem('eon_open_v1'));
  await p.reload({waitUntil:'networkidle2'});
  const film=await p.evaluate(()=>localStorage.getItem('eon_open_film'));
  // the splash is up right now; capture it and confirm a video element with a film source exists
  const splash=await p.evaluate(()=>{const v=[...document.querySelectorAll('video')].find(x=>/film-[ab]-/.test((x.currentSrc||x.src||(x.querySelector('source')||{}).src||'')));
    return v?{src:(v.currentSrc||v.src||'').split('/').pop(),muted:v.muted,paused:v.paused,visible:!!v.offsetParent||!!v.getBoundingClientRect().width}:null;});
  if(i===2) await p.screenshot({path:'/downloads/eon-v048-datum-splash.png'});
  await p.waitForSelector('#fo',{timeout:8000});
  const fo=await p.evaluate(()=>({sig:document.querySelector('.fow').innerText.replace(/\n/g,' | '),lang:document.documentElement.lang}));
  await p.click('.fobt'); await new Promise(r=>setTimeout(r,700));
  const brand=await p.evaluate(()=>document.querySelector('.brand').innerText.replace(/\n/g,' | '));
  const auth=await p.evaluate(async()=>{document.getElementById('sgn').click(); await new Promise(r=>setTimeout(r,1200));
    const panel=[...document.querySelectorAll('div')].find(d=>/Welcome back/.test(d.innerText||'')&&d.offsetParent!==null);
    const text=panel?panel.innerText.replace(/\n/g,' | ').slice(0,70):null; return {panelOpen:!!panel,text};});
  await p.keyboard.press('Escape'); await new Promise(r=>setTimeout(r,600));
  const closed=await p.evaluate(()=>![...document.querySelectorAll('div')].some(d=>/Welcome back/.test(d.innerText||'')&&d.offsetParent!==null));
  out.launches.push({film,splash,fo,brand,auth:{...auth,closedOnEscape:closed}});
}
out.errs=errs; console.log(JSON.stringify(out,null,1)); await b.close();
