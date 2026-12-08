import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const LANGS=['ar','he','fa','ur','ps','sd','ug','yi'];
const WORD={ar:'ثانية',he:'שנייה',fa:'ثانیه',ur:'سیکنڈ',ps:'ثانیې',sd:'سيڪنڊ',ug:'سېكۇنت',yi:'סעקונדע'};
const TMPL=['W 50‰','W 50٪','W 50 %','50 % W','٪50','W 50 ‰','W 1–2','W 1 - 2'];
const eon=fs.readFileSync(new URL('./public/eon.js',import.meta.url),'utf8');
const src=(eon.match(/var RTLX=[^\n]*\n[\s\S]*?function bidi\(s\)\{[^\n]*\n[^\n]*\}/)||[])[0];
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-gpu']});
const p=await b.newPage(); await p.setViewport({width:360,height:800,deviceScaleFactor:2});
await p.goto('data:text/html,<body dir=rtl></body>');
const out=await p.evaluate((TMPL,WORD,src)=>{
  const f=new Function('lang',src+'; return bidi;')('ar');
  const host=document.createElement('div');host.dir='rtl';
  host.style.cssText='position:fixed;top:0;left:0;width:340px;font:400 15px system-ui;white-space:pre-wrap';
  document.body.appendChild(host);
  // read order of the whole run's glyphs by x, treating the numeric+sign cluster as one unit
  const vis=text=>{host.textContent=text;const n=host.firstChild;const r=document.createRange();const gl=[];
    for(let i=0;i<text.length;i++){r.setStart(n,i);r.setEnd(n,i+1);const rc=r.getBoundingClientRect();if(rc.width>0)gl.push({ch:text[i],x:rc.left,y:Math.round(rc.top)});}
    const lines=new Map();for(const g of gl){if(!lines.has(g.y))lines.set(g.y,[]);lines.get(g.y).push(g);}
    return [...lines.values()].map(seq=>[...seq].sort((a,b)=>a.x-b.x).map(g=>g.ch).join('')).join(' | ');};
  const o={};
  for(const t of TMPL){const s=t.replace(/W/g,WORD.ar);o[t]={wrapped:f(s),raw:vis(s),painted:vis(f(s))};}
  host.remove();return o;},TMPL,WORD,src);
for(const t of TMPL){const r=out[t];console.log(JSON.stringify(t).padEnd(12),'raw:',r.raw.padEnd(14),'painted:',r.painted.padEnd(14),'| bidi:',JSON.stringify(r.wrapped));}
await b.close();
