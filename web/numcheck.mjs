// Measure numeric and version tokens inside right-to-left text: are the digits in
// reading order on screen? Reports raw, and through EON's current wrapper.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

// BASE is required. This harness measures a running app, and a default of the live site meant a run
// with BASE unset silently measured production - the one thing a measurement here must never do.
const BASE = process.env.BASE;
if (!BASE) {
  console.error('FAIL: BASE is not set - name the app this measures (http://127.0.0.1:8899/) and it will not guess one');
  process.exit(2);
}
const LANGS = ['ar', 'he', 'fa', 'ur', 'ps', 'sd', 'ug', 'yi'];
const CASES = ['1-2 ثانية', 'v1.0.55', '2.5 GB', '10:00-11:30', '25 ثانية', '1-2', 'الإصدار v1.0.55 متاح', 'الحجم 2.5 GB تقريباً'];
const eon = fs.readFileSync(new URL('./public/eon.js', import.meta.url), 'utf8');
const bidiSrc = (eon.match(/var RTLX=[^\n]*\n[\s\S]*?function bidi\(s\)\{[^\n]*\}/) || [])[0];

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
const p = await b.newPage();
await p.setViewport({ width: 360, height: 800, deviceScaleFactor: 2 });
await p.goto(BASE, { waitUntil: 'networkidle2' });
await p.evaluate(() => { localStorage.setItem('eon_lang', 'ar'); localStorage.setItem('eon_open_v1', '1'); });
await p.reload({ waitUntil: 'networkidle2' }); await new Promise(r => setTimeout(r, 1500));

const res = await p.evaluate((cases, src) => {
  const f = new Function('lang', src + '; return bidi;')('ar');
  const host = document.createElement('div');
  host.dir = 'rtl';
  host.style.cssText = 'position:fixed;top:0;left:0;width:360px;font:400 15px system-ui;white-space:pre-wrap';
  document.body.appendChild(host);
  const NUM = /\d+(?:[.:\-]\d+)*/g;
  const measure = text => {
    host.textContent = text;
    const node = host.firstChild; const out = [];
    for (const m of (text.matchAll(NUM) || [])) {
      const r = document.createRange(); const xs = [], ys = [];
      for (let i = 0; i < m[0].length; i++) { r.setStart(node, m.index + i); r.setEnd(node, m.index + i + 1); const rc = r.getBoundingClientRect(); xs.push(rc.left); ys.push(rc.top); }
      const lines = new Map();
      for (let i = 0; i < xs.length; i++) { const k = Math.round(ys[i]); if (!lines.has(k)) lines.set(k, []); lines.get(k).push(xs[i]); }
      let bad = false; for (const seq of lines.values()) for (let i = 1; i < seq.length; i++) if (seq[i] <= seq[i - 1] - 0.5) bad = true;
      out.push({ token: m[0], flipped: bad });
    }
    return out;
  };
  const o = {};
  for (const c of cases) o[c] = { raw: measure(c), wrapped: measure(f(c)) };
  host.remove();
  return o;
}, CASES, bidiSrc);

const rows = [];
for (const c of CASES) {
  const r = res[c];
  rows.push({ case: c, raw: r.raw.map(x => `${x.token}:${x.flipped ? 'FLIPPED' : 'ok'}`).join(' '), wrapped: r.wrapped.map(x => `${x.token}:${x.flipped ? 'FLIPPED' : 'ok'}`).join(' ') });
}
for (const r of rows) console.log(r.case.padEnd(28), '| raw', r.raw.padEnd(34), '| wrapped', r.wrapped);
await b.close();
