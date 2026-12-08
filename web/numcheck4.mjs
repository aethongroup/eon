import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const BASE='https://aethon-eon.pages.dev/';
const LANGS=['ar','he','fa','ur','ps','sd','ug','yi'];
const WORD={ar:'ثانية',he:'שנייה',fa:'ثانیه',ur:'سیکنڈ',ps:'ثانیې',sd:'سيڪنڊ',ug:'سېكۇنت',yi:'סעקונדע'};
const TMPL=['1 - 2 W','1 – 2 W','1-2 W','1–2 W','10:00 - 11:30','10:00 – 11:30','10:00-11:30','10:00–11:30'];
const eon=fs.readFileSync(new URL('./public/eon.js',import.meta.url),'utf8');
const bidiSrc=(eon.match(/var RTLX=[^\n]*\n[\s\S]*?function bidi\(s\)\{[^\n]*\}/)||[])[0];
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-gpu']});
const p=await b.newPage(); await p.setViewport({width:360,height:800,deviceScaleFactor:2}); await p.setCacheEnabled(false);
const out={};
for(const lang of LANGS){
  await p.goto(BASE,{waitUntil:'networkidle2'});
  await p.evaluate(l=>{localStorage.setItem('eon_lang',l);localStorage.setItem('eon_open_v1','1');},lang);
  await p.reload({waitUntil:'networkidle2'}); await new Promise(r=>setTimeout(r,1200));
  const cases=TMPL.map(t=>t.replace(/W/g,WORD[lang]));
  out[lang]=await p.evaluate((cases,src)=>{
    const f=new Function('lang',src+'; return bidi;')(document.documentElement.lang||'ar');
    const host=document.createElement('div');host.dir='rtl';
    host.style.cssText='position:fixed;top:0;left:0;width:340px;font:400 15px system-ui;white-space:pre-wrap';
    document.body.appendChild(host);
    const order=text=>{host.textContent=text;const n=host.firstChild;const r=document.createRange();const gl=[];
      for(let i=0;i<text.length;i++){if(!/\d/.test(text[i]))continue;r.setStart(n,i);r.setEnd(n,i+1);const rc=r.getBoundingClientRect();gl.push({ch:text[i],x:rc.left,y:Math.round(rc.top)});}
      const lines=new Map();for(const g of gl){const k=g.y;if(!lines.has(k))lines.set(k,[]);lines.get(k).push(g);}
      return [...lines.values()].map(seq=>{const s=[...seq].sort((a,b)=>a.x-b.x).map(g=>g.ch).join('');const inOrder=[...seq].every((g,i)=>i===0||g.x>seq[i-1].x);return s+(inOrder?'':'!FLIP');}).join(' | ');};
    const o={};for(const c of cases)o[c.replace(/\s/g,'_')]={raw:order(c),wrapped:order(f(c)),isWrapped:f(c)!==c};
    host.remove();return o;},cases,bidiSrc);
}
for(const t of TMPL){console.log(t.padEnd(18),LANGS.map(l=>{const c=t.replace(/W/g,WORD[l]).replace(/\s/g,'_');const r=out[l][c];return `${l}:${r.raw}/${r.wrapped}${r.isWrapped?'*':''}`;}).join('  '));}
console.log('\n(* = bidi() wrapped the run)');
await b.close();
