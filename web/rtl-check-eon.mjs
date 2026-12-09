// EON adapter for the shared RTL bidi check.
// Measures per-character x order of protocol-shaped tokens as rendered in the live app,
// then proves the harness itself by planting a known-bad string, and proves EON's own
// render-time wrapper repairs it.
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
const TOK = /(?:[A-Za-z][A-Za-z0-9+.\-]*:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]*)|(?:EONP\/[0-9.]+)/g;

const eon = fs.readFileSync(new URL('./public/eon.js', import.meta.url), 'utf8');
const bidiSrc = (eon.match(/var RTLX=[^\n]*\n[\s\S]*?function bidi\(s\)\{[^\n]*\}/) || [])[0];
if (!bidiSrc) throw new Error('could not extract the bidi wrapper from eon.js');

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu', '--font-render-hinting=none'] });
const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.setViewport({ width: 360, height: 800, deviceScaleFactor: 2 });
await p.setCacheEnabled(false);

// measure: per token, per visual line, are the character x positions increasing?
const MEASURE = (TOKSRC, wrapSrc) => {
  const TOKRE = new RegExp(TOKSRC, 'g');
  const host = document.getElementById('host');
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  const out = [];
  const measure = (node, start, text) => {
    const r = document.createRange();
    const xs = [], ys = [];
    for (let i = 0; i < text.length; i++) {
      r.setStart(node, start + i); r.setEnd(node, start + i + 1);
      const rect = r.getBoundingClientRect();
      xs.push(rect.left); ys.push(rect.top);
    }
    // group by line: same rounded y
    const lines = new Map();
    for (let i = 0; i < xs.length; i++) {
      const k = Math.round(ys[i]);
      if (!lines.has(k)) lines.set(k, []);
      lines.get(k).push(xs[i]);
    }
    let bad = false;
    for (const seq of lines.values()) for (let i = 1; i < seq.length; i++) if (seq[i] <= seq[i - 1] - 0.5) bad = true;
    return bad;
  };
  let n;
  while ((n = walker.nextNode())) {
    const t = n.nodeValue || '';
    for (const m of t.matchAll(TOKRE)) out.push({ token: m[0], flipped: measure(n, m.index, m[0]) });
  }
  return out;
};

const rows = [];
for (const lang of LANGS) {
  await p.goto(BASE, { waitUntil: 'networkidle2' });
  await p.evaluate(l => { localStorage.clear(); localStorage.setItem('eon_lang', l); localStorage.setItem('eon_open_v1', '1'); }, lang);
  await p.reload({ waitUntil: 'networkidle2' }); await new Promise(r => setTimeout(r, 1600));
  const found = [];
  for (const route of ['#/about', '#/entities']) {
    await p.evaluate(h => { location.hash = h }, route); await new Promise(x => setTimeout(x, 800));
    const res = await p.evaluate((tok, fn) => {
      // measure in place, on the real page: wrap the app's own text nodes in a probe span
      const TOKRE = new RegExp(tok, 'g');
      const out = [];
      const els = [...document.querySelectorAll('body *')].filter(e => e.children.length === 0 && TOKRE.test(e.textContent || ''));
      for (const el of els) {
        const t = el.textContent || '';
        for (const m of t.matchAll(TOKRE)) {
          const node = el.firstChild; if (!node || node.nodeType !== 3) continue;
          const r = document.createRange(); const xs = [], ys = [];
          for (let i = 0; i < m[0].length; i++) { r.setStart(node, m.index + i); r.setEnd(node, m.index + i + 1); const rc = r.getBoundingClientRect(); xs.push(rc.left); ys.push(rc.top); }
          const lines = new Map();
          for (let i = 0; i < xs.length; i++) { const k = Math.round(ys[i]); if (!lines.has(k)) lines.set(k, []); lines.get(k).push(xs[i]); }
          let bad = false; for (const seq of lines.values()) for (let i = 1; i < seq.length; i++) if (seq[i] <= seq[i - 1] - 0.5) bad = true;
          out.push({ token: m[0], flipped: bad });
        }
      }
      return out;
    }, TOK.source);
    found.push(...res);
  }
  // planted case: a known-bad string, raw and then through EON's own wrapper
  const planted = await p.evaluate((tok, src, wrap) => {
    const RTLX = /^(ar|he|fa|ur|ps|sd|ug|yi|dv|ku|ckb)$/;
    const f = new Function('lang', src + '; return bidi;')('ar');
    const host = document.createElement('div');
    host.dir = 'rtl'; host.style.cssText = 'position:fixed;top:0;left:0;width:360px;font:400 13px system-ui;white-space:pre-wrap';
    document.body.appendChild(host);
    const TOKRE = new RegExp(tok, 'g');
    const probe = text => {
      host.textContent = text;
      const node = host.firstChild; const res = [];
      for (const m of (text.matchAll(TOKRE) || [])) {
        const r = document.createRange(); const xs = [], ys = [];
        for (let i = 0; i < m[0].length; i++) { r.setStart(node, m.index + i); r.setEnd(node, m.index + i + 1); const rc = r.getBoundingClientRect(); xs.push(rc.left); ys.push(rc.top); }
        const lines = new Map();
        for (let i = 0; i < xs.length; i++) { const k = Math.round(ys[i]); if (!lines.has(k)) lines.set(k, []); lines.get(k).push(xs[i]); }
        let bad = false; for (const seq of lines.values()) for (let i = 1; i < seq.length; i++) if (seq[i] <= seq[i - 1] - 0.5) bad = true;
        res.push({ token: m[0].replace(/\u2066|\u2069/g, ''), flipped: bad });
      }
      return res;
    };
    const raw = 'نص cortex:// عربي';
    const wrapped = 'نص ' + f('cortex://') + ' عربي';
    const out = { raw: probe(raw), wrapped: probe(wrapped) };
    host.remove();
    return out;
  }, TOK.source, bidiSrc);
  rows.push({ lang, tokens: found.length, flipped: found.filter(x => x.flipped).map(x => x.token), planted });
}

console.log(JSON.stringify(rows, null, 1));
console.log('errs', JSON.stringify(errs.slice(0, 3)));
await b.close();
