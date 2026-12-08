import puppeteer from 'puppeteer-core';
const BASE=process.env.BASE||'http://127.0.0.1:8899';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required']});
async function run({w,h,pre='',reduced=false,label}){
  const ctx=await b.createBrowserContext(); const p=await ctx.newPage();
  const errs=[]; p.on('pageerror',e=>errs.push('pageerror: '+e.message)); p.on('console',m=>{if(m.type()==='error')errs.push('console: '+m.text())});
  await p.setViewport({width:w,height:h,deviceScaleFactor:2});
  if(reduced) await p.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  await p.goto(BASE+'/',{waitUntil:'networkidle2'});
  if(pre){ await p.evaluate(v=>{localStorage.setItem('eon_open_film',v);localStorage.removeItem('eon_open_v1')},pre); await p.reload({waitUntil:'networkidle2'}); }
  const t0=Date.now();
  await p.waitForSelector('#fo',{timeout:6000});
  const openMs=Date.now()-t0;
  await new Promise(r=>setTimeout(r,1600));
  const st=await p.evaluate(()=>{
    const v=document.querySelector('#fo .fov');
    return {hasVideo:!!v, src:v?v.currentSrc.split('/').pop():null, paused:v?v.paused:null, t:v?+v.currentTime.toFixed(2):null,
      ready:v?v.readyState:null, muted:v?v.muted:null, loop:v?v.loop:null, poster:v?v.getAttribute('poster'):null,
      w:v?v.videoWidth:null, still:!!document.querySelector('#fo .fom.still')};
  });
  await p.screenshot({path:'/downloads/eon-v046-film-'+label+'.png'});
  const dismissed=await p.evaluate(()=>{document.querySelector('#fo').click();return true});
  await new Promise(r=>setTimeout(r,700));
  const gone=await p.evaluate(()=>!document.getElementById('fo'));
  console.log(label, JSON.stringify({openMs,st,gone,errs}));
  await ctx.close();
}
await run({w:576,h:900,label:'576-a'});
await run({w:576,h:900,pre:'a',label:'576-b'});
await run({w:360,h:760,label:'360'});
await run({w:576,h:900,reduced:true,label:'reduced'});
await b.close();
