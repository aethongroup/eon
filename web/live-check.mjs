import puppeteer from 'puppeteer-core';
const BASE='https://aethon-eon.pages.dev';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
async function run(w,h,label,lang){
  const ctx=await b.createBrowserContext(); const p=await ctx.newPage();
  const errs=[]; p.on('pageerror',e=>errs.push('pageerror: '+e.message));
  p.on('console',m=>{if(m.type()==='error')errs.push('console: '+m.text())});
  await p.setViewport({width:w,height:h,deviceScaleFactor:2});
  await p.goto(BASE+'/',{waitUntil:'networkidle2'});
  if(lang){ await p.evaluate(l=>{localStorage.setItem('eon_lang',l);localStorage.removeItem('eon_open_v1')},lang); await p.reload({waitUntil:'networkidle2'}); }
  await p.waitForSelector('#fo',{timeout:8000});
  await new Promise(r=>setTimeout(r,3000));
  const info=await p.evaluate(()=>{
    const fo=document.getElementById('fo'), r=fo.getBoundingClientRect(), btn=fo.querySelector('.fobt');
    return {covers:r.width>=window.innerWidth-1&&r.height>=window.innerHeight-1, btn:btn.innerText.trim(), flag:localStorage.getItem('eon_open_v1'), ver:(document.body.innerText.match(/v0\.\d+/)||[])[0]};
  });
  await p.screenshot({path:'/downloads/eon-live-044-'+label+'.png'});
  await p.click('#fo .fobt');
  await new Promise(r=>setTimeout(r,800));
  const dismissed=await p.evaluate(()=>!document.getElementById('fo'));
  await p.reload({waitUntil:'networkidle2'});
  await new Promise(r=>setTimeout(r,2800));
  const back=await p.evaluate(()=>!!document.getElementById('fo'));
  const sc=await p.evaluate(()=>{window.scrollTo(0,document.body.scrollHeight);return {y:window.scrollY,max:document.documentElement.scrollHeight-window.innerHeight}});
  console.log(label,JSON.stringify({info,dismissed,returnsOnReload:back,scroll:sc,errs}));
  await ctx.close();
}
await run(576,900,'576');
await run(1440,900,'desktop');
await run(576,900,'ar','ar');
await b.close();
