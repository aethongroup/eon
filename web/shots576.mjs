import puppeteer from 'puppeteer-core';
const BASE='https://aethon-eon.pages.dev';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
const out={};
for (const lang of ['en','ar']) {
  const p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  const fonts=[];
  p.on('request',r=>{const u=r.url(); if(/\.(woff2?|ttf|otf)(\?|$)/i.test(u)) fonts.push(u)});
  await p.setViewport({width:576,height:900,deviceScaleFactor:1});
  await p.setCacheEnabled(false);
  await p.goto(BASE+'/',{waitUntil:'networkidle2'});
  await p.evaluate(()=>localStorage.clear());
  await p.reload({waitUntil:'networkidle2'});
  const film=await p.evaluate(()=>localStorage.getItem('eon_open_film'));
  // splash frame, full page
  await p.screenshot({path:`/downloads/v048-splash-576-${lang}.png`,fullPage:true});
  await p.waitForSelector('#fo',{timeout:8000});
  await new Promise(r=>setTimeout(r,600));
  const fo=await p.evaluate(()=>{
    const w=document.querySelector('#fo .fow'); const r=w.getBoundingClientRect();
    const mark=document.querySelector('#fo .fom'); const mr=mark?mark.getBoundingClientRect():null;
    return {sig:document.querySelector('#fo .fow').innerText.replace(/\n/g,' | '),
      sigVisible: r.width>0&&r.height>0, sigBox:[Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)],
      markTag: mark?mark.className:null, markBox: mr?[Math.round(mr.width),Math.round(mr.height)]:null,
      markBg: mark?getComputedStyle(mark).backgroundImage:null,
      markVideo: mark?!!mark.querySelector('video'):false,
      videoSrc: mark&&mark.querySelector('video')?(mark.querySelector('video').currentSrc||'').split('/').pop():null,
      cssW: document.documentElement.clientWidth, dpr: window.devicePixelRatio};
  });
  await p.screenshot({path:`/downloads/v048-firstopen-576-${lang}.png`,fullPage:true});
  await p.click('.fobt'); await new Promise(r=>setTimeout(r,900));
  const bar=await p.evaluate(()=>{const s=document.querySelector('.brand small');const r=s.getBoundingClientRect();
    return {text:s.innerText, visible:r.width>0&&r.height>0, box:[Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)],
      font:getComputedStyle(s).fontFamily, brandFull:document.querySelector('.brand').innerText.replace(/\n/g,' | ')}});
  await p.screenshot({path:`/downloads/v048-topbar-576-${lang}.png`,fullPage:true});
  out[lang]={film,fo,bar,fontRequests:fonts,errs};
  await p.close();
}
console.log(JSON.stringify(out,null,1));
await b.close();
