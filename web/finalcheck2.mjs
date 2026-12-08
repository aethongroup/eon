import puppeteer from 'puppeteer-core';
const BASE='https://aethon-eon.pages.dev/';
const LANGS=['ar','he','fa','ur','ps','sd','ug','yi'];
const WORD={ar:'ثانية',he:'שנייה',fa:'ثانیه',ur:'سیکنڈ',ps:'ثانیې',sd:'سيڪنڊ',ug:'سېكۇنت',yi:'סעקונדע'};
const TMPL=['v1.0.55','2.5 GB','10:00-11:30','25 W','1-2 W','1–2 W','1 - 2 W','10:00–11:30','50% W','50 % W','50‰ W','1–1500 W'];
const deployed=await (await fetch(BASE+'eon.js?v=34')).text();
const src=(deployed.match(/var RTLX=[^\n]*\n[\s\S]*?function bidi\(s\)\{[^\n]*\n[^\n]*\}/)||[])[0];
if(!src) throw new Error('deployed wrapper not found');
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-gpu']});
const p=await b.newPage(); await p.setViewport({width:360,height:800,deviceScaleFactor:2});
await p.goto('data:text/html,<body dir=rtl></body>');
const out=await p.evaluate((TMPL,WORD,src)=>{
  const f=new Function('lang',src+'; return bidi;')('ar');
  const host=document.createElement('div');host.dir='rtl';
  host.style.cssText='position:fixed;top:0;left:0;width:340px;font:400 15px system-ui;white-space:pre-wrap';
  document.body.appendChild(host);
  // the numeric run is what must read left to right; Arabic letters around it may not
  const RUN=/[vV]?\d+(?:[.,: \t\-–—×\/]*\d+)*|\d+\s?[%‰]/g;
  const judge=text=>{host.textContent=text;const n=host.firstChild;const res=[];
    for(const m of (text.matchAll(RUN)||[])){
      const rg=document.createRange();const gl=[];
      for(let i=0;i<m[0].length;i++){const ch=text[m.index+i];rg.setStart(n,m.index+i);rg.setEnd(n,m.index+i+1);const rc=rg.getBoundingClientRect();if(rc.width>0)gl.push({ch,x:rc.left,y:Math.round(rc.top)});}
      const lines=new Map();for(const g of gl){if(!lines.has(g.y))lines.set(g.y,[]);lines.get(g.y).push(g);}
      let ok=true,vis='';
      for(const seq of lines.values()){vis+=[...seq].sort((a,b)=>a.x-b.x).map(g=>g.ch).join('');for(let i=1;i<seq.length;i++)if(seq[i].x<seq[i-1].x-0.5)ok=false;}
      res.push({run:m[0].replace(/\s/g,'_'),ok,vis});
    }
    return res;};
  const o={};
  for(const t of TMPL){const s=t.replace(/W/g,WORD.ar);o[t]={painted:judge(f(s))};}
  host.remove();return o;},TMPL,WORD,src);
console.log('wrapper measured: deployed eon.js?v=34 (', src.length, 'chars )\n');
for(const t of TMPL){const r=out[t].painted;console.log(t.padEnd(13),r.map(x=>`${x.run}:${x.ok?'ok':'FLIP'}(${x.vis})`).join(' '));}
await b.close();
