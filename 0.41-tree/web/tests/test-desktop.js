// Desktop check (Electron under Xvfb): custom title bar, window controls, scrolling at small sizes, offline entity create, permissions card.
const p=require('puppeteer-core'),{spawn}=require('child_process');const w=ms=>new Promise(r=>setTimeout(r,ms));let bad=0;const T=(c,m)=>{console.log(c?'ok  ':'FAIL',m);if(!c)bad++};
const run=()=>spawn('xvfb-run',['-a','-s','-screen 0 1600x1000x24','node_modules/electron/dist/electron','--no-sandbox','--remote-debugging-port=9333','--user-data-dir=/tmp/eonud2','.'],{cwd:__dirname,stdio:'ignore',detached:true});
(async()=>{const pr=run();let b,pg;for(let i=0;i<30&&!pg;i++){try{b=await p.connect({browserURL:'http://127.0.0.1:9333',defaultViewport:null});pg=(await b.pages())[0]}catch(e){await w(1000)}}
const errs=[];pg.on('pageerror',e=>errs.push(String(e)));await w(5000);
T(pg.url().startsWith('file://'),'loads bundled files, not a website');
T(await pg.evaluate(()=>!!document.getElementById('eonTb')),'custom title bar present');
T(await pg.evaluate(()=>getComputedStyle(document.getElementById('eonTb')).webkitAppRegion==='drag'),'title bar is a drag region');
const size=async(W,H)=>{await pg.evaluate((W,H)=>window.resizeTo(W,H),W,H);await w(800)};
await size(1280,820);const w0=await pg.evaluate(()=>innerWidth);await pg.evaluate(()=>document.getElementById('tbx').click());await w(900);const w1=await pg.evaluate(()=>innerWidth);console.log('note maximize needs a window manager; Xvfb has none ('+w0+' -> '+w1+'): click path ran without error');await pg.evaluate(()=>document.getElementById('tbx').click());await w(900);
T(await pg.evaluate(()=>{const n=document.querySelector('.nav');return innerWidth<1000||n.getBoundingClientRect().top>=33}),'side nav sits below the title bar');
for(const [W,H] of [[1280,820],[700,420],[460,640]]){await size(W,H);
 for(const h of ['#/','#/about','#/entities','#/new','#/market','#/dev']){await pg.evaluate(x=>location.hash=x,h);await w(700);
  const r=await pg.evaluate(()=>{window.scrollTo(0,1e6);const de=document.documentElement;const nav=document.querySelector('.nav');const fb=nav&&getComputedStyle(nav).position==='fixed'&&nav.getBoundingClientRect().top>innerHeight/2;const last=[...document.querySelectorAll('.wrap > *')].filter(e=>e.offsetParent).pop();return {ok:Math.round(scrollY)>=de.scrollHeight-innerHeight-2,hid:last&&last.getBoundingClientRect().bottom>(fb?nav.getBoundingClientRect().top:innerHeight)+1,hx:de.scrollWidth>innerWidth+1}});
  T(r.ok&&!r.hid&&!r.hx,`${W}x${H} ${h} scrolls to end, nothing hidden`)}}
await size(1280,820);
await pg.evaluate(()=>location.hash='#/new');await w(900);for(const [i,v] of [['fn','Desk Audit'],['fp','Desktop audit entity for checks.'],['ft','calm'],['fs','research'],['fg','Stay useful']])await pg.type('#'+i,v);
await pg.evaluate(()=>document.getElementById('gGo').click());await w(2500);T(/\/e\//.test(pg.url()),'create entity offline-capable (local)');
await pg.evaluate(()=>[...document.querySelectorAll('.tab')].find(e=>/Governance/.test(e.textContent)).click());await w(400);
const s0=await pg.evaluate(()=>document.querySelector('.sw[data-perm=modify_data]').className);await pg.evaluate(()=>document.querySelector('.sw[data-perm=modify_data]').click());await w(500);T(s0!==await pg.evaluate(()=>document.querySelector('.sw[data-perm=modify_data]').className),'permission switch toggles');
await pg.evaluate(()=>location.hash='#/about');await w(1200);T(await pg.evaluate(()=>/device access/i.test(document.body.innerText)&&/Network/.test(document.body.innerText)),'device access card shown');
await size(1280,820);
const dlg=()=>pg.evaluate(()=>!!document.getElementById('xdlg')&&!document.getElementById('xdlg').classList.contains('xc'));
await pg.evaluate(()=>document.getElementById('tbc').click());await w(900);
T(await dlg(),'close button opens the exit dialog instead of quitting');
T(await pg.evaluate(()=>[...document.querySelectorAll('#xdlg [data-x]')].map(b=>b.textContent).join('/')==='Exit/Minimize/Cancel'),'dialog has Exit / Minimize / Cancel');
await pg.screenshot({path:'/downloads/eon-exit-desktop-en.png'});
await pg.evaluate(()=>document.querySelector('#xdlg [data-x=cancel]').click());await w(600);T(!(await pg.evaluate(()=>!!document.getElementById('xdlg'))),'Cancel dismisses and the app stays open');
await pg.evaluate(()=>document.getElementById('tbc').click());await w(500);await pg.keyboard.press('Escape');await w(600);T(!(await pg.evaluate(()=>!!document.getElementById('xdlg'))),'Escape dismisses');
await pg.evaluate(()=>{localStorage.setItem('eon_lang','ar');location.reload()});await w(4500);
await pg.evaluate(()=>document.getElementById('tbc').click());await w(900);
T(await pg.evaluate(()=>[...document.querySelectorAll('#xdlg [data-x]')].map(b=>b.textContent).join('/')==='خروج/تصغير/إلغاء'),'Arabic labels');
await pg.screenshot({path:'/downloads/eon-exit-desktop-ar.png'});
await pg.evaluate(()=>document.querySelector('#xdlg [data-x=cancel]').click());await w(500);
await pg.evaluate(()=>{localStorage.setItem('eon_lang','en');location.reload()});await w(4500);
await pg.evaluate(()=>{location.hash='#/'});await w(700);await pg.evaluate(()=>{window.eonBack()});await w(500);T(await dlg(),'eonBack at root opens dialog (Android back path)');await pg.evaluate(()=>window.eonBack());await w(300);
await pg.evaluate(()=>location.hash='#/about');await w(800);await pg.evaluate(()=>window.eonBack());await w(500);T(await pg.evaluate(()=>location.hash==='#/'),'back from a sub-screen goes Home first');
await pg.screenshot({path:'/downloads/eon-desktop-titlebar.png'});T(errs.length===0,'no page errors '+errs.join());
await b.disconnect();try{process.kill(-pr.pid)}catch(e){}console.log(bad?'DESKTOP FAILED':'DESKTOP PASSED');process.exit(bad?1:0)})();
