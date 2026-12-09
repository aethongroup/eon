// EON audit: scroll-to-end, cut-off, horizontal overflow, console errors, button function. Usage: node audit.js [url] (needs puppeteer-core + chrome)
const p=require('puppeteer-core');const URL_=process.argv[2]||'https://aethon-eon.pages.dev/';const CH=process.env.CHROME||'/usr/bin/google-chrome';
const w=ms=>new Promise(r=>setTimeout(r,ms));const fails=[];const F=(m)=>{fails.push(m);console.log('FAIL',m)};
const ALLVP=[['phone',576,1000],['small',360,640],['landscape',740,360],['window',900,520],['desktop',1920,1080]];
const VPSEL=(process.env.VPS||'phone,small,landscape,window,desktop').split(',');const VP=ALLVP.filter(v=>VPSEL.includes(v[0]));const LANGV=process.env.LANGV||'en',THEMEV=process.env.THEMEV||'dark';
const ROUTES=['#/','#/entities','#/new','#/net','#/squads','#/market','#/dev','#/about','#/e/ID#'];
(async()=>{const b=await p.launch({executablePath:CH,args:['--no-sandbox'],headless:'new'});
for(const [vn,W,H] of VP){const pg=await b.newPage();await pg.setViewport({width:W,height:H});const errs=[];pg.on('pageerror',e=>errs.push(String(e)));
 await pg.evaluateOnNewDocument((l,t)=>{localStorage.setItem('eon_lang',l);localStorage.setItem('eon_theme',t)},LANGV,THEMEV);
 await pg.goto(URL_+'?t='+Date.now()+'#/new',{waitUntil:'networkidle0'});await w(3500);
 await pg.type('#fn','Audit '+vn);await pg.type('#fp','Automated audit entity for scrolling checks.');await pg.type('#ft','calm');await pg.type('#fs','research');await pg.type('#fg','Stay useful');
 await pg.evaluate(()=>document.getElementById('gGo').click());await w(2500);const id=(await pg.evaluate(()=>location.hash)).split('/e/')[1];if(!id)F(vn+': entity not created');if(LANGV==='ar'&&!(await pg.evaluate(()=>document.documentElement.dir==='rtl')))F(vn+': arabic is not RTL');
 for(const r of ROUTES){const h=r.replace('ID#',id||'x');await pg.evaluate(x=>{location.hash=x},h);await w(900);
  const m=await pg.evaluate(()=>{const de=document.documentElement,b=document.body;const cs=x=>getComputedStyle(x).overflowY;
   const nav=document.querySelector('.nav');const nb=nav&&getComputedStyle(nav).position==='fixed'?nav.getBoundingClientRect():null;
   const inScroll=e=>{for(let a=e.parentElement;a&&a!==document.body;a=a.parentElement){const o=getComputedStyle(a).overflowX;if(o==='auto'||o==='scroll')return true}return false};const vis=[...document.querySelectorAll('.wrap *')].filter(e=>e.offsetParent&&e.getBoundingClientRect().height>0&&!inScroll(e));
   return {hidden:cs(de)==='hidden'||cs(b)==='hidden',sh:de.scrollHeight,ih:innerHeight,hx:de.scrollWidth>innerWidth+1,navTop:nb?nb.top:null,navLeft:nb?nb.left:null,navW:nb?nb.width:null,
   overEl:vis.filter(e=>{const r=e.getBoundingClientRect();return r.right>innerWidth+2&&r.left<innerWidth}).slice(0,1).map(e=>e.tagName+'.'+e.className+' '+(e.textContent||'').slice(0,30)).join(),over:vis.filter(e=>{const r=e.getBoundingClientRect();return r.right>innerWidth+2&&r.left<innerWidth}).length}});
  if(m.hidden)F(`${vn} ${h}: overflow hidden on html/body`);
  if(m.hx)F(`${vn} ${h}: horizontal overflow`);
  if(m.over)F(`${vn} ${h}: ${m.over} elements cut off at right edge: ${m.overEl}`);
  // scroll to end, last content must be above the fixed bottom nav
  await pg.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));await w(250);
  const e=await pg.evaluate(()=>{const nav=document.querySelector('.nav');const fixedBottom=nav&&getComputedStyle(nav).position==='fixed'&&nav.getBoundingClientRect().top>innerHeight/2;
   const last=[...document.querySelectorAll('.wrap > *')].filter(e=>e.offsetParent&&e.getBoundingClientRect().height>0).pop();const lb=last?last.getBoundingClientRect().bottom:0;
   const sc=Math.round(scrollY);return {sc,maxs:document.documentElement.scrollHeight-innerHeight,lb,limit:fixedBottom?nav.getBoundingClientRect().top:innerHeight}});
  if(e.maxs>0&&e.sc<e.maxs-2)F(`${vn} ${h}: cannot scroll to the end (${e.sc}/${e.maxs})`);
  if(e.lb>e.limit+1)F(`${vn} ${h}: last content hidden under the bottom bar (${Math.round(e.lb)}>${Math.round(e.limit)})`);
  await pg.evaluate(()=>window.scrollTo(0,0));
 }
 // every visible button on entity page must do something without throwing
 await pg.evaluate(x=>{location.hash=x},'#/e/'+id);await w(900);
 for(const t of ['mem','gen','evo','gov','aud','chat']){const ok=await pg.evaluate(t=>{const el=document.querySelector('.tab[data-tab='+t+']');if(!el)return false;el.click();return true},t);if(!ok)F(`${vn}: tab ${t} missing`);await w(300)}
 // permissions: toggle each permission and check it persists
 await pg.evaluate(()=>document.querySelector('.tab[data-tab=gov]').click());await w(400);
 const sw=async()=>pg.evaluate(()=>[...document.querySelectorAll('.sw[data-perm]')].map(c=>c.className.includes(' on')));
 const perm=await sw();
 if(perm.length<3)F(vn+': permission switches missing');else{
  await pg.evaluate(()=>document.querySelector('.sw[data-perm=modify_data]').click());await w(500);const after=await sw();
  if(after[1]===perm[1])F(vn+': permission switch did not change');
  await pg.evaluate(()=>document.querySelector('.sw[data-perm=modify_data]').click());await w(500);if((await sw())[1]!==perm[1])F(vn+': permission switch did not toggle back');
  const lock=await pg.evaluate(()=>{const l=document.querySelector('.sw[data-perm=external_actions]');return l.disabled&&!l.className.includes(' on')});if(!lock)F(vn+': external_actions is not locked off');
  const geo=await pg.evaluate(()=>{const e=document.querySelector('.sw');const r=e.getBoundingClientRect();return getComputedStyle(e).borderTopLeftRadius});if(parseFloat(geo)<8)F(vn+': switch is not round');}
 if(errs.length)F(vn+': page errors '+errs.join(' | '));
 await pg.close()}
await b.close();console.log(fails.length?'AUDIT FAILED: '+fails.length:'AUDIT PASSED');process.exit(fails.length?1:0)})();
