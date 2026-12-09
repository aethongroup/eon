// Full permission list: web (camera/mic/location rows with allow/deny/retry) and Android bridge mock (all 11 extra rows, state flips, open-settings calls). Usage: node perms2.js [url]
const p=require('puppeteer-core');const U=process.argv[2]||'https://aethon-eon.pages.dev/';const CH=process.env.CHROME||'/usr/bin/google-chrome';const w=ms=>new Promise(r=>setTimeout(r,ms));let bad=0;const T=(c,m)=>{console.log(c?'ok  ':'FAIL',m);if(!c)bad++};
(async()=>{const b=await p.launch({executablePath:CH,args:['--no-sandbox'],headless:'new'});
// A: web
let pg=await b.newPage();await pg.setViewport({width:576,height:1000});let errs=[];pg.on('pageerror',e=>errs.push(String(e)));
await pg.evaluateOnNewDocument(()=>{window.__st={camera:'prompt',microphone:'prompt',geolocation:'prompt'};navigator.permissions.query=async o=>({state:window.__st[o.name]||'prompt'});navigator.mediaDevices.getUserMedia=async c=>{const k=c.video?'camera':'microphone';if(window.__next==='deny'){window.__st[k]='denied';throw new Error('denied')}window.__st[k]='granted';return {getTracks:()=>[{stop(){}}]}}});
await pg.goto(U+'?t='+Date.now()+'#/about',{waitUntil:'networkidle0'});await w(4200);
const txt=()=>pg.evaluate(()=>document.getElementById('dp').innerText);
let t=await txt();T(/Camera/.test(t)&&/Microphone/.test(t)&&/Location/.test(t),'web: camera, microphone, location rows shown');
T(!/Contacts|All files access|Display over other apps/.test(t),'web: Android-only rows hidden on web');
await pg.evaluate(()=>{window.__next='deny'});await pg.evaluate(()=>document.querySelector('[data-px="ask:camera"]').click());await w(900);t=await txt();T(/Camera[\s\S]{0,120}blocked/.test(t),'web: camera deny shows blocked');
T(await pg.evaluate(()=>!!document.querySelector('[data-px="open:camera"]')&&!!document.querySelector('[data-px="ask:camera"]')),'web: camera Open settings and Retry offered');
await pg.evaluate(()=>{window.__next='ok'});await pg.evaluate(()=>document.querySelector('[data-px="ask:camera"]').click());await w(900);t=await txt();T(/Camera[\s\S]{0,120}ON/.test(t)&&!/Camera[\s\S]{0,120}blocked/.test(t),'web: camera retry then grant shows ON');
T(errs.length===0,'web: no page errors '+errs.join());await pg.close();
// B: Android bridge mock
pg=await b.newPage();await pg.setViewport({width:576,height:1000});errs=[];pg.on('pageerror',e=>errs.push(String(e)));
await pg.evaluateOnNewDocument(()=>{const ids=['camera','mic','geo','contacts','media','allfiles','notifaccess','overlay','battery','usage','home'];window.__s={};ids.forEach(i=>window.__s[i]='default');window.__calls=[];window.eonAndroid={status:()=>JSON.stringify(window.__s),request:i=>{window.__calls.push('req:'+i);if(['camera','mic','geo','contacts','media'].includes(i))window.__s[i]=window.__deny?'denied':'granted'},open:i=>{window.__calls.push('open:'+i);if(window.__flip)window.__s[i]='granted'},openSettings:()=>window.__calls.push('open:notif')}});
await pg.goto(U+'?t='+Date.now()+'#/about',{waitUntil:'networkidle0'});await w(4200);t=await txt();
for(const n of ['Camera','Microphone','Location','Contacts','Photos, media and files','All files access','Notification access','Display over other apps','Battery optimization off','Usage access','Default home app'])T(t.includes(n),'android: row "'+n+'" shown');
await pg.evaluate(()=>{window.__deny=true});await pg.evaluate(()=>document.querySelector('[data-px="ask:contacts"]').click());await w(2200);t=await txt();T(/Contacts[\s\S]{0,120}blocked/.test(t),'android: runtime deny shows blocked');
await pg.evaluate(()=>{window.__deny=false});await pg.evaluate(()=>document.querySelector('[data-px="ask:contacts"]').click());await w(2200);t=await txt();T(/Contacts[\s\S]{0,120}ON/.test(t),'android: retry then grant shows ON');
await pg.evaluate(()=>{window.__flip=true});await pg.evaluate(()=>document.querySelector('[data-px="open:overlay"]').click());await w(500);
T((await pg.evaluate(()=>window.__calls)).includes('open:overlay'),'android: special permission opens its settings screen');
await pg.evaluate(()=>{document.dispatchEvent(new Event('visibilitychange'))});await w(1200);t=await txt();T(/Display over other apps[\s\S]{0,120}ON/.test(t),'android: returning from settings refreshes to ON');
T(errs.length===0,'android: no page errors '+errs.join());
await b.close();console.log(bad?'PERMS2 FAILED':'PERMS2 PASSED');process.exit(bad?1:0)})();
