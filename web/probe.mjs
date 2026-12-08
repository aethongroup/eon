import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const eon = fs.readFileSync('/tmp/e43/web/public/eon.js', 'utf8');
const src = (eon.match(/var RTLX=[^\n]*\n[\s\S]*?function bidi\(s\)\{[^\n]*\}/) || [])[0];
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
const p = await b.newPage(); await p.setViewport({ width: 360, height: 800, deviceScaleFactor: 2 });
await p.setContent('<!doctype html><meta charset=utf-8><div id=h dir=rtl style="width:360px;font:400 15px system-ui"></div>');
const r = await p.evaluate((src) => {
  const f = new Function('lang', src + '; return bidi;')('ar');
  const h = document.getElementById('h');
  const probe = t => {
    h.textContent = t; const n = h.firstChild; const xs = []; const rr = document.createRange();
    for (let i = 0; i < t.length; i++) { rr.setStart(n, i); rr.setEnd(n, i + 1); xs.push(Math.round(rr.getBoundingClientRect().left)); }
    return xs;
  };
  const out = {};
  for (const t of ['1-2 ثانية', '1–2 ثانية', '10:00-11:30', '10:00–11:30']) out[t] = { raw: probe(t), wrapped: probe(f(t)), isWrapped: f(t) !== t };
  return out;
}, src);
console.log(JSON.stringify(r, null, 1));
await b.close();
