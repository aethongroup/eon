/* The language chip at phone width. It shipped as a 32 px box holding "EN": the label wrapped to two lines
   and the second line hung below the box's own bottom border, at the top right of the phone next to the theme
   toggle. The fix is a box that grows with its label and a label that is one short token - and the label has
   to be checked for every language, because "FIL" and "ZH" are not "EN".
   Measured in the real header at three phone widths, not reasoned about from the CSS. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pub = path.join(root, 'public');
const js = fs.readFileSync(path.join(pub, 'eon.js'), 'utf8');
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); };

/* 1. the label derivation, for every language the app ships */
const body = js.slice(js.indexOf('function langChip()'), js.indexOf('\n}', js.indexOf('function langChip()')) + 2);
const codes = fs.readdirSync(path.join(pub, 'i18n')).filter(f => f.endsWith('.js') && f !== 'index.js').map(f => f.slice(0, -3)).concat(['en']);
const langChip = new Function('lang', body.replace('function langChip()', 'return (function()') + ')()');
for (const c of codes) {
  const label = langChip(c);
  if (!label || label.length > 3) fails.push(`${c}: chip label "${label}" is longer than three characters`);
  if (/-$/.test(label)) fails.push(`${c}: chip label "${label}" ends in a hyphen (a truncated tag)`);
}
ok(langChip('ar') === '\u0639', 'Arabic lost its own letter in the chip');
ok(langChip('zh-CN') === 'ZH', 'a regional tag is not reduced to its primary subtag');

/* 2. the real header, at the widths a phone actually uses */
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.webp': 'image/webp' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const p = path.join(pub, u === '/' ? 'index.html' : u);
  if (!p.startsWith(pub) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end('nope'); }
  res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const chrome = process.env.CHROME || '/opt/google/chrome/chrome';
if (!fs.existsSync(chrome)) { server.close(); console.error('FAIL no chrome at ' + chrome); process.exit(1); }
const b = await puppeteer.launch({ executablePath: chrome, args: ['--no-sandbox'] });
const p = await b.newPage();
for (const lang of ['en', 'ar', 'fil', 'zh-CN', 'de']) {
  for (const w of [320, 360, 390]) {
    await p.setViewport({ width: w, height: 780 });
    await p.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await p.evaluate((l) => localStorage.setItem('eon_lang', l), lang);
    await p.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await new Promise(r => setTimeout(r, 1200));
    const m = await p.evaluate(() => {
      const btn = document.getElementById('bL');
      const top = document.querySelector('header.top');
      if (!btn || !top) return { missing: true };
      const rect = btn.getBoundingClientRect();
      const range = document.createRange(); range.selectNodeContents(btn);
      const tr = range.getBoundingClientRect();
      return { label: btn.textContent, rect: { w: rect.width, h: rect.height, bottom: rect.bottom, right: rect.right },
        text: { w: tr.width, h: tr.height, bottom: tr.bottom, right: tr.right },
        scrollW: btn.scrollWidth, clientW: btn.clientWidth,
        headerScroll: top.scrollWidth, headerClient: top.clientWidth };
    });
    if (m.missing) { fails.push(`${lang} @${w}px: no language chip in the header`); continue; }
    if (m.text.bottom > m.rect.bottom + 0.5 || m.text.right > m.rect.right + 0.5)
      fails.push(`${lang} @${w}px: the label "${m.label}" escapes its box (text ${JSON.stringify(m.text)} vs box ${JSON.stringify(m.rect)})`);
    if (m.scrollW > m.clientW + 1) fails.push(`${lang} @${w}px: the chip's content overflows (${m.scrollW} > ${m.clientW})`);
    if (m.headerScroll > m.headerClient + 1) fails.push(`${lang} @${w}px: the header overflows (${m.headerScroll} > ${m.headerClient})`);
  }
}
await b.close(); server.close();
if (fails.length) { fails.slice(0, 12).forEach(f => console.error('FAIL ' + f)); process.exit(1); }
console.log(`language chip: ${codes.length} labels are one short token, and the chip fits its box at 320/360/390 px in en, ar, fil, zh-CN and de`);
