import puppeteer from 'puppeteer-core';
const BASE='https://aethon-eon.pages.dev/';
const LANGS=['ar','he','fa','ur','ps','sd','ug','yi'];
const WORD={ar:'ثانية',he:'שנייה',fa:'ثانیه',ur:'سیکنڈ',ps:'ثانیې',sd:'سيڪنڊ',ug:'سېكۇنت',yi:'סעקונדע'};
const TMPL=['v1.0.55','2.5 GB','10:00-11:30','25 W','1-2 W','1–2 W','1 - 2 W','10:00–11:30','50% W','50 % W','50‰ W','1–1500 W'];
const deployed=await (await fetch(BASE+'eon.js?v=34')).text();
const src=(deployed.match(/var RTLX=[^\n]*\n[\s\S]*?function bidi\(s\)\{[^\n]*\n[^\n]*\}/)||[])[0];
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-gpu']});
const p=await b.newPage(); await p.setViewport({width:390,height:844,deviceScaleFactor:2}); await p.setCacheEnabled(false);
const RUN=/\d+\s?[%‰]|[vV]?\d+(?:[.,: \t\-–—×\/]*\d+)*(?:\s(?:GB|MB|ms))?/g;
const out={};
for(const lang of LANGS){
  await p.goto(BASE,{waitUntil:'networkidle2'});
  await p.evaluate(l=>{localStorage.setItem('eon_lang',l);localStorage.setItem('eon_open_v1','1');},lang);
  await p.reload({waitUntil:'networkidle2'}); await new Promise(r=>setTimeout(r,1400));
  const cases=TMPL.map(t=>t.replace(/W/g,WORD[lang]));
  out[lang]=await p.evaluate((cases,src,runSrc)=>{
    const f=new Function('lang',src+'; return bidi;')(document.documentElement.lang||'ar');
    const host=document.createElement('div');host.dir='rtl';
    host.style.cssText='position:fixed;top:0;left:0;width:360px;font:400 15px system-ui;white-space:pre-wrap';
    document.body.appendChild(host);
    const RE=new RegExp(runSrc,'g');
    const judge=text=>{host.textContent=text;const n=host.firstChild;const res=[];
      for(const m of (text.matchAll(RE)||[])){const rg=document.createRange();const gl=[];
        for(let i=0;i<m[0].length;i++){rg.setStart(n,m.index+i);rg.setEnd(n,m.index+i+1);const rc=rg.getBoundingClientRect();if(rc.width>0)gl.push({ch:text[m.index+i],x:rc.left,y:Math.round(rc.top)});}
        const lines=new Map();for(const g of gl){if(!lines.has(g.y))lines.set(g.y,[]);lines.get(g.y).push(g);}
        let ok=true,vis='';
        for(const seq of lines.values()){vis+=[...seq].sort((a,b)=>a.x-b.x).map(g=>g.ch).join('');for(let i=1;i<seq.length;i++)if(seq[i].x<seq[i-1].x-0.5)ok=false;}
        res.push({run:m[0].replace(/\s/g,'_'),ok,vis});}
      return res;};
    const o={};for(const c of cases)o[c]=judge(f(c));
    host.remove();return o;},cases,src,RUN.source);
}
console.log('case'.padEnd(13),LANGS.map(l=>l.padEnd(6)).join(''));
TMPL.forEach((t)=>{
  const row=LANGS.map(l=>{const c=t.replace(/W/g,WORD[l]);const r=out[l][c];return ((r||[]).filter(x=>!x.ok).length?'FLIP':'ok').padEnd(6);}).join('');
  console.log(t.padEnd(13),row);
});
console.log('\nruns judged (ar):');
for(const t of TMPL){const c=t.replace(/W/g,WORD.ar);console.log('  ',t.padEnd(12),out.ar[c].map(x=>x.vis+(x.ok?'':'!FLIP')).join(' '));}
await b.close();
