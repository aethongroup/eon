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
await pg.evaluate(()=>{localStorage.setItem('eon_lang','fa');location.reload()});await w(4500);
T(await pg.evaluate(()=>document.documentElement.dir==='rtl'&&document.documentElement.lang==='fa'),'desktop loads translations (fa, RTL) from bundled files');
await pg.evaluate(()=>{localStorage.setItem('eon_lang','en');location.reload()});await w(4500);
const subj=await pg.evaluate(()=>({origin:location.origin,title:document.title,tb:!!document.getElementById('eonTb'),w:(document.getElementById('eonTb')||{getBoundingClientRect:()=>({width:0})}).getBoundingClientRect().width}));
T(subj.origin==='file://'||subj.origin.startsWith('file://'),'screenshot subject: the window is a local app window ('+subj.origin+')');
T(/EON/i.test(subj.title||''),'screenshot subject: the window title is EON ("'+subj.title+'")');
T(subj.tb&&subj.w>0,'screenshot subject: the app title bar is on screen');
if(subj.tb&&subj.w>0&&/EON/i.test(subj.title||'')){
  await pg.screenshot({path:'/downloads/eon-desktop-titlebar.png'});
  const colours=Number(require('child_process').execFileSync('python3',['-c','from PIL import Image\nimport sys\nim=Image.open(sys.argv[1]).convert("RGB").resize((80,80))\nprint(len(set(im.getdata())))','/downloads/eon-desktop-titlebar.png'],{encoding:'utf8'}).trim());
  if(colours<8){try{require('fs').unlinkSync('/downloads/eon-desktop-titlebar.png')}catch(e){}T(false,'the titlebar capture was a flat image ('+colours+' colours), so it was deleted instead of quoted')}
  else console.log('note titlebar capture: '+colours+' colours');
}else{T(false,'no capture written: the subject could not be proven')}
T(errs.length===0,'no page errors '+errs.join());
await b.disconnect();try{process.kill(-pr.pid)}catch(e){}console.log(bad?'DESKTOP FAILED':'DESKTOP PASSED');process.exit(bad?1:0)})();
