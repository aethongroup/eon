import puppeteer from 'puppeteer-core';
const BASE = process.env.BASE || 'http://127.0.0.1:8899';
const out = []; const log=(a)=>{console.log(a[0]+':',a[1]);};
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--font-render-hinting=none'] });

async function freshPage(w,h,lang){
  const ctx = await b.createBrowserContext();
  const p = await ctx.newPage();
  await p.setViewport({width:w,height:h,deviceScaleFactor:2});
  const errs=[]; p.on('pageerror',e=>errs.push('pageerror: '+e.message));
  p.on('console',m=>{ if(m.type()==='error') errs.push('console: '+m.text()); });
  await p.goto(BASE+'/', {waitUntil:'networkidle2'});
  if(lang){ await p.evaluate(l=>{localStorage.setItem('eon_lang',l);localStorage.removeItem('eon_open_v1')}, lang); await p.reload({waitUntil:'networkidle2'}); }
  return {p,errs};
}

let {p,errs} = await freshPage(576,900);
await p.waitForSelector('#fo', {timeout:5000});
const info = await p.evaluate(()=>{
  const fo=document.getElementById('fo');
  const r=fo.getBoundingClientRect();
  const btn=fo.querySelector('.fobt');
  return {covers: r.width>=window.innerWidth-1 && r.height>=window.innerHeight-1,
    text: fo.innerText.replace(/\n+/g,' | '),
    btn: btn?btn.innerText:null,
    arcs: !!fo.querySelector('.fom .a1') && !!fo.querySelector('.fom .a2'),
    focus: document.activeElement && document.activeElement.className,
    flag: localStorage.getItem('eon_open_v1')};
});
log(['mobile overlay', JSON.stringify(info)]);
await p.screenshot({path:'/downloads/eon-v044-firstopen-576.png'});
await new Promise(r=>setTimeout(r,2600));
await p.click('#fo .fobt');
await new Promise(r=>setTimeout(r,700));
log(['dismiss removes overlay', await p.evaluate(()=>!document.getElementById('fo'))]);
await p.screenshot({path:'/downloads/eon-v044-after-dismiss-576.png'});
await p.reload({waitUntil:'networkidle2'});
await new Promise(r=>setTimeout(r,2500));
log(['does NOT return after reload', !(await p.evaluate(()=>!!document.getElementById('fo')))]);
const scroll = await p.evaluate(async()=>{ window.scrollTo(0,document.body.scrollHeight); await new Promise(r=>setTimeout(r,300));
  return {y: window.scrollY, max: document.documentElement.scrollHeight - window.innerHeight}; });
log(['scrolls to end', JSON.stringify(scroll)]);
log(['mobile errors', JSON.stringify(errs)]);
await p.close();

({p,errs} = await freshPage(1440,900));
await p.waitForSelector('#fo', {timeout:5000});
await p.screenshot({path:'/downloads/eon-v044-firstopen-desktop.png'});
log(['desktop overlay', await p.evaluate(()=>!!document.getElementById('fo'))]);
log(['desktop errors', JSON.stringify(errs)]);
await p.close();

({p,errs} = await freshPage(576,900,'ar'));
await p.waitForSelector('#fo', {timeout:5000});
const ar = await p.evaluate(()=>{const fo=document.getElementById('fo');return {dir:document.documentElement.dir, text:fo.innerText.replace(/\n+/g,' | ')}});
log(['arabic', JSON.stringify(ar)]);
await p.screenshot({path:'/downloads/eon-v044-firstopen-ar.png'});
log(['arabic errors', JSON.stringify(errs)]);
await p.close();

await b.close();

