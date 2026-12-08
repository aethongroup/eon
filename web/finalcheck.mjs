import puppeteer from 'puppeteer-core';
const BASE='https://aethon-eon.pages.dev/';
const LANGS=['ar','he','fa','ur','ps','sd','ug','yi'];
const WORD={ar:'ثانية',he:'שנייה',fa:'ثانیه',ur:'سیکنڈ',ps:'ثانیې',sd:'سيڪنڊ',ug:'سېكۇنت',yi:'סעקונדע'};
// the four the parent named, plus the two defects just fixed and the two shapes around them
const TMPL=['v1.0.55','2.5 GB','10:00-11:30','25 W','1-2 W','1–2 W','1 - 2 W','10:00–11:30','50% W','50 % W','50‰ W'];
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-gpu']});
const p=await b.newPage(); await p.setViewport({width:360,height:800,deviceScaleFactor:2}); await p.setCacheEnabled(false);
const out={}; let ver='';
for(const lang of LANGS){
  await p.goto(BASE,{waitUntil:'networkidle2'});
  await p.evaluate(l=>{localStorage.setItem('eon_lang',l);localStorage.setItem('eon_open_v1','1');},lang);
  await p.reload({waitUntil:'networkidle2'}); await new Promise(r=>setTimeout(r,1400));
  if(!ver) ver=await p.evaluate(()=>window.EON&&EON.VER||document.documentElement.dataset.ver||'');
  const cases=TMPL.map(t=>t.replace(/W/g,WORD[lang]));
  out[lang]=await p.evaluate(cases=>{
    // measure what the live page actually paints, using the page's own wrapper through a real element
    const host=document.createElement('div');host.dir='rtl';
    host.style.cssText='position:fixed;top:0;left:0;width:340px;font:400 15px system-ui;white-space:pre-wrap;visibility:hidden';
    document.body.appendChild(host);
    const res={};
    for(const c of cases){
      const el=document.createElement('div');
      el.innerHTML='<span></span>';
      // paint through the app's own translation path where possible: use T() if exposed, else textContent
      const painted=(window.EON&&EON.bidi)?EON.bidi(c):c;
      el.firstChild.textContent=painted;
      host.appendChild(el);
      const n=el.firstChild.firstChild;
      const rg=document.createRange();const gl=[];
      for(let i=0;i<n.textContent.length;i++){rg.setStart(n,i);rg.setEnd(n,i+1);const rc=rg.getBoundingClientRect();if(rc.width>0)gl.push({ch:n.textContent[i],x:rc.left,y:Math.round(rc.top)});}
      const lines=new Map();for(const g of gl){if(!lines.has(g.y))lines.set(g.y,[]);lines.get(g.y).push(g);}
      const vis=[...lines.values()].map(seq=>[...seq].sort((a,b)=>a.x-b.x).map(g=>g.ch).join('')).join(' | ');
      const nums=(c.match(/[vV]?\d+(?:[.:\-–—]\d+)+|\d+(?:[.,]\d+)?\s?(?:GB|MB|ms)|\d+\s?[%‰]|\d+/g)||[]);
      const okOrder=[...lines.values()].every(seq=>seq.every((g,i)=>i===0||g.x>seq[i-1].x));
      res[c]={painted:vis,ok:okOrder,src:painted};
      host.removeChild(el);
    }
    host.remove();return res;},cases);
}
for(const t of TMPL){console.log(t.padEnd(14),LANGS.map(l=>{const c=t.replace(/W/g,WORD[l]);const r=out[l][c];return `${l}:${r.ok?'ok':'FLIP'}`;}).join(' '));}
console.log('\nsample painted (ar):');
for(const t of TMPL){const c=t.replace(/W/g,WORD.ar);console.log('  ',t.padEnd(12),'->',out.ar[c].painted);}
await b.close();
