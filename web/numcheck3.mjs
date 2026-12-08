import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const BASE='https://aethon-eon.pages.dev/';
const LANGS=['ar','he','fa','ur','ps','sd','ug','yi'];
const WORD={ar:'ثانية',he:'שנייה',fa:'ثانیه',ur:'سیکنڈ',ps:'ثانیې',sd:'سيڪنڊ',ug:'سېكۇنت',yi:'סעקונדע'};
const TMPL=['1-2 W','1–2 W','1 - 2 W','1 – 2 W','v1.0.55','2.5 W','10:00-11:30','10:00–11:30','10:00 - 11:30','25 W','W v1.0.55','10–1500 W','1-2 W 10–1500'];
const eon=fs.readFileSync(new URL('./public/eon.js',import.meta.url),'utf8');
const bidiSrc=(eon.match(/var RTLX=[^\n]*\n[\s\S]*?function bidi\(s\)\{[^\n]*\}/)||[])[0];
const NUM='\\d+(?:[.:\\-\\u2013\\u2014]\\s?\\d+)*';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-gpu']});
const p=await b.newPage();
await p.setViewport({width:360,height:800,deviceScaleFactor:2});
await p.setCacheEnabled(false);
const out={}; const live={};
for(const lang of LANGS){
  await p.goto(BASE,{waitUntil:'networkidle2'});
  await p.evaluate(l=>{localStorage.setItem('eon_lang',l);localStorage.setItem('eon_open_v1','1');},lang);
  await p.reload({waitUntil:'networkidle2'}); await new Promise(r=>setTimeout(r,1500));
  const cases=TMPL.map(t=>t.replace(/W/g,WORD[lang]));
  out[lang]=await p.evaluate((cases,src,numSrc)=>{
    const f=new Function('lang',src+'; return bidi;')(document.documentElement.lang||'ar');
    const host=document.createElement('div'); host.dir='rtl';
    host.style.cssText='position:fixed;top:0;left:0;width:360px;font:400 15px system-ui;white-space:pre-wrap';
    document.body.appendChild(host);
    const NUMRE=new RegExp(numSrc,'g');
    const measure=text=>{host.textContent=text;const node=host.firstChild;const res=[];
      for(const m of (text.matchAll(NUMRE)||[])){const r=document.createRange();const xs=[],ys=[];
        for(let i=0;i<m[0].length;i++){r.setStart(node,m.index+i);r.setEnd(node,m.index+i+1);const rc=r.getBoundingClientRect();if(rc.width>0){xs.push(rc.left);ys.push(rc.top);}}
        const lines=new Map();for(let i=0;i<xs.length;i++){const k=Math.round(ys[i]);if(!lines.has(k))lines.set(k,[]);lines.get(k).push(xs[i]);}
        let bad=false;for(const seq of lines.values())for(let i=1;i<seq.length;i++)if(seq[i]<=seq[i-1]-0.5)bad=true;
        res.push(m[0].replace(/\s/g,'_')+(bad?':FLIPPED':':ok'));}
      return res.join(' ');};
    const o={};for(const c of cases)o[c.replace(/\s/g,'_')]={raw:measure(c),wrapped:measure(f(c))};
    host.remove();return o;},cases,bidiSrc,NUM);
  // real rendered app text
  live[lang]=await p.evaluate((numSrc)=>{
    const NUMRE=new RegExp(numSrc,'g'); const res=[];
    const walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
    while(walk.nextNode()){const n=walk.currentNode;const t=n.textContent;
      if(!/\d\s*[-\u2013\u2014:]\s*\d/.test(t))continue;
      for(const m of (t.matchAll(NUMRE)||[])){const r=document.createRange();const xs=[],ys=[];
        for(let i=0;i<m[0].length;i++){r.setStart(n,m.index+i);r.setEnd(n,m.index+i+1);const rc=r.getBoundingClientRect();if(rc.width>0){xs.push(rc.left);ys.push(rc.top);}}
        const lines=new Map();for(let i=0;i<xs.length;i++){const k=Math.round(ys[i]);if(!lines.has(k))lines.set(k,[]);lines.get(k).push(xs[i]);}
        let bad=false;for(const seq of lines.values())for(let i=1;i<seq.length;i++)if(seq[i]<=seq[i-1]-0.5)bad=true;
        res.push(m[0]+(bad?':FLIPPED':':ok'));}}
    return res;},NUM);
}
for(const t of TMPL){
  const l=LANGS.map(x=>{const c=t.replace(/W/g,WORD[x]).replace(/\s/g,'_');const r=out[x][c];return `${x}:${r?r.raw+'/'+r.wrapped:'n/a'}`;}).join('  ');
  console.log(t.padEnd(20),l);
}
console.log('\nLIVE APP TEXT (digit+neutral+digit runs found in rendered DOM):');
for(const x of LANGS) console.log(x.padEnd(3), live[x].length?live[x].join(' '):'(none)');
await b.close();
