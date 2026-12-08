import puppeteer from 'puppeteer-core';
const BASE='https://aethon-eon.pages.dev';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
const p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.setViewport({width:576,height:900}); await p.setCacheEnabled(false);
// watch the splash lifecycle from the very first paint
await p.evaluateOnNewDocument(()=>{window.__seen={splashAdded:false,video:0,filmKey:null}});
await p.goto(BASE+'/',{waitUntil:'domcontentloaded'});
await p.evaluate(()=>{localStorage.clear()});
await p.reload({waitUntil:'domcontentloaded'});
const splashSeen = await p.evaluate(()=>new Promise(res=>{
  const t0=Date.now(); let added=false, vid=0;
  const iv=setInterval(()=>{
    const el=document.querySelector('[id^="eon-splash"]');
    if(el){added=true; vid=Math.max(vid, el.querySelectorAll('video').length);}
    if(Date.now()-t0>6000){clearInterval(iv);res({added,vid,gone:!document.querySelector('[id^="eon-splash"]'),film:localStorage.getItem('eon_open_film')});}
  },100);
}));
const fo = await p.evaluate(()=>({sig:document.querySelector('.fow')?.innerText.replace(/\n/g,' | '), has:!!document.getElementById('fo')}));
// sign-in panel: click and prove the panel element appears, then closes
const authOpen = await p.evaluate(async()=>{
  const btn=document.getElementById('sgn'); if(!btn) return {err:'no sign-in button'};
  const before=document.querySelectorAll('[class*=ath],[id*=ath],[class*=auth],[id*=auth]').length;
  btn.click();
  await new Promise(r=>setTimeout(r,1500));
  const panel=[...document.querySelectorAll('div')].find(d=>/One account for every DATUM app|DATUM account/i.test(d.innerText||'') && d.offsetParent!==null);
  return {before, panelFound:!!panel, text:(panel?.innerText||'').split('\n').slice(0,3).join(' | '), hasGlobal:!!window.AethonAuth};
});
await p.keyboard.press('Escape'); await new Promise(r=>setTimeout(r,600));
const authClosed = await p.evaluate(()=>[...document.querySelectorAll('div')].filter(d=>/One account for every DATUM app/i.test(d.innerText||'')&&d.offsetParent!==null).length);
await p.screenshot({path:'/downloads/eon-v048-datum-signin.png'});
console.log(JSON.stringify({splashSeen,fo,authOpen,authClosedVisiblePanels:authClosed,errs},null,1));
await b.close();
