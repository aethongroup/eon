// Device access card: shows OFF by default, deny -> blocked, grant -> ON, test notification works, retry path. Usage: node perms.js [url]
const p=require('puppeteer-core');const U=process.argv[2]||'https://aethon-eon.pages.dev/';const CH=process.env.CHROME||'/usr/bin/google-chrome';const w=ms=>new Promise(r=>setTimeout(r,ms));let bad=0;const T=(c,m)=>{console.log(c?'ok  ':'FAIL',m);if(!c)bad++};
(async()=>{const b=await p.launch({executablePath:CH,args:['--no-sandbox'],headless:'new'});const ctx=b.defaultBrowserContext();const pg=await b.newPage();const errs=[];pg.on('pageerror',e=>errs.push(String(e)));
await pg.evaluateOnNewDocument(()=>{window.__n=[];const N=window.Notification;if(N){window.Notification=function(t,o){window.__n.push(t)};window.Notification.permission=window.__perm||'default';window.Notification.requestPermission=async()=>{window.Notification.permission=window.__next||'denied';return window.Notification.permission}}});
await pg.goto(U+'?t='+Date.now()+'#/about',{waitUntil:'networkidle0'});await w(4200);
const txt=()=>pg.evaluate(()=>document.getElementById('dp')?document.getElementById('dp').innerText:'');
let t=await txt();T(/Notifications[\s\S]*OFF/.test(t),'notifications show OFF before asking');T(/Network[\s\S]*ON/.test(t),'network ON');T(/no permission needed/.test(t),'files row present');
await pg.evaluate(()=>{window.__next='denied'});await pg.evaluate(()=>document.getElementById('pN').click());await w(900);t=await txt();T(/blocked/.test(t),'after deny: shown OFF (blocked)');T(await pg.evaluate(()=>!!document.getElementById('pS')&&!!document.getElementById('pN')),'after deny: Open settings and Retry offered');
await pg.evaluate(()=>{window.__next='granted'});await pg.evaluate(()=>document.getElementById('pN').click());await w(900);t=await txt();T(/Notifications[\s\S]*ON/.test(t)&&!/blocked/.test(t),'retry then grant: shown ON');
await pg.evaluate(()=>document.getElementById('pT').click());await w(700);T((await pg.evaluate(()=>window.__n.length))===1,'test notification fired');
T(errs.length===0,'no page errors '+errs.join());
await b.close();console.log(bad?'PERMS FAILED':'PERMS PASSED');process.exit(bad?1:0)})();
