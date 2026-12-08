import puppeteer from 'puppeteer-core';
const BASE=process.env.BASE||'http://127.0.0.1:8899';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required']});
const ctx=await b.createBrowserContext(); const p=await ctx.newPage();
const errs=[]; p.on('pageerror',e=>errs.push('pageerror: '+e.message)); p.on('console',m=>{if(m.type()==='error')errs.push('console: '+m.text())});
await p.setViewport({width:576,height:900,deviceScaleFactor:2});
// first-open is dismissed once so later launches are plain launches
await p.goto(BASE+'/',{waitUntil:'networkidle2'});
await p.evaluate(()=>{localStorage.setItem('eon_open_v1','1');localStorage.removeItem('eon_open_film')});
const seq=[];
for(let i=1;i<=4;i++){
  await p.reload({waitUntil:'networkidle2'});
  await new Promise(r=>setTimeout(r,600));
  const st=await p.evaluate(()=>{
    const v=document.querySelector('video');
    const root=v?v.closest('div[aria-hidden="true"]'):null;
    return {film:v?v.currentSrc.split('/').pop():null, playing:v?(!v.paused&&v.currentTime>0):null,
      pe:root?getComputedStyle(root).pointerEvents:null, stored:localStorage.getItem('eon_open_film'),
      splashUp:!!root};
  });
  // a tap during the splash must reach the app
  const tapWorks=await p.evaluate(()=>{const a=document.querySelector('a[href="#/entities"]');if(!a)return false;a.click();return true});
  await new Promise(r=>setTimeout(r,300));
  const route=await p.evaluate(()=>location.hash);
  seq.push({launch:i,...st,tapWorks,route});
  await p.evaluate(()=>{location.hash='#/'});
  await new Promise(r=>setTimeout(r,400));
}
// screenshot the second-launch splash on a fresh context pair
const ctx2=await b.createBrowserContext(); const p2=await ctx2.newPage();
await p2.setViewport({width:576,height:900,deviceScaleFactor:2});
await p2.goto(BASE+'/',{waitUntil:'networkidle2'});
await p2.evaluate(()=>{localStorage.setItem('eon_open_v1','1');localStorage.setItem('eon_open_film','a')});
await p2.reload({waitUntil:'networkidle2'});
await new Promise(r=>setTimeout(r,650));
await p2.screenshot({path:'/downloads/eon-v047-splash-second-launch.png'});
const second=await p2.evaluate(()=>{const v=document.querySelector('video');return {film:v?v.currentSrc.split('/').pop():null,playing:v?(!v.paused&&v.currentTime>0):null,stored:localStorage.getItem('eon_open_film')}});
console.log(JSON.stringify({seq,second,errs},null,1));
await b.close();
