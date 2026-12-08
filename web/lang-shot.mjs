import puppeteer from 'puppeteer-core';
const BASE='http://127.0.0.1:8899';
const langs=(process.env.LANGS||'de,ja,ko,he,hi,th,ru,zh,fa,ur,vi,sw,fr,tr').split(',');
let bad=0;
for(const l of langs){
  const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
  const p=await b.newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.setViewport({width:576,height:900});
  await p.goto(BASE+'/',{waitUntil:'networkidle2'});
  await p.evaluate(x=>{localStorage.setItem('eon_lang',x);localStorage.removeItem('eon_open_v1')},l);
  await p.reload({waitUntil:'networkidle2'});
  await p.waitForSelector('#fo',{timeout:6000});
  const r=await p.evaluate(()=>({btn:document.querySelector('.fobt').innerText.trim(),dir:document.documentElement.dir,line:document.querySelector('.fol').innerText.trim().slice(0,30),h:Math.round(document.querySelector('.fob').getBoundingClientRect().height)}));
  const clipped = r.h>880 || errs.length>0;
  if(clipped) bad++;
  console.log(l.padEnd(3),'btn='+JSON.stringify(r.btn),'dir='+r.dir,'h='+r.h,'err='+errs.length, clipped?' <-- CHECK':'');
  await b.close();
}
console.log('languages checked',langs.length,'flags',bad);
