import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-gpu']});
const p=await b.newPage(); await p.setViewport({width:360,height:800,deviceScaleFactor:2});
await p.goto('data:text/html,<body dir=rtl></body>');
const cases=[['1 - 2 ثانية','\u20661 - 2\u2069 ثانية'],['1 – 2 ثانية','\u20661 – 2\u2069 ثانية'],['10:00 - 11:30','\u206610:00 - 11:30\u2069'],['10:00 – 11:30','\u206610:00 – 11:30\u2069'],['25 ثانية','25 ثانية'],['من 1 - 2 ثانية','من \u20661 - 2\u2069 ثانية'],['2024 - 2025','\u20662024 - 2025\u2069']];
const r=await p.evaluate(cases=>{
  const host=document.createElement('div');host.dir='rtl';host.style.cssText='position:fixed;top:0;left:0;width:340px;font:400 15px system-ui;white-space:pre-wrap';document.body.appendChild(host);
  const order=text=>{host.textContent=text;const n=host.firstChild;const rg=document.createRange();const gl=[];
    for(let i=0;i<text.length;i++){if(!/\d/.test(text[i]))continue;rg.setStart(n,i);rg.setEnd(n,i+1);const rc=rg.getBoundingClientRect();gl.push({ch:text[i],x:rc.left,y:Math.round(rc.top)});}
    const lines=new Map();for(const g of gl){if(!lines.has(g.y))lines.set(g.y,[]);lines.get(g.y).push(g);}
    return [...lines.values()].map(seq=>{const s=[...seq].sort((a,b)=>a.x-b.x).map(g=>g.ch).join('');const ok=[...seq].every((g,i)=>i===0||g.x>seq[i-1].x);return s+(ok?'':'!FLIP');}).join(' | ');};
  return cases.map(([raw,wrapped])=>({raw,wrapped:order(raw),fixed:order(wrapped)}));
},cases);
for(const x of r) console.log(JSON.stringify(x.raw).padEnd(34),'raw='+x.wrapped,' fixed='+x.fixed);
await b.close();
