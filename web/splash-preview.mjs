import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
for (const [tag,ms] of [['0200',200],['1500',1500]]) {
  const p=await b.newPage();
  await p.setViewport({width:576,height:900,deviceScaleFactor:2});
  await p.goto('http://127.0.0.1:8899/',{waitUntil:'domcontentloaded'});
  await new Promise(r=>setTimeout(r,ms));
  await p.screenshot({path:`/downloads/splash-still-${tag}.png`});
  await p.close();
}
await b.close();
