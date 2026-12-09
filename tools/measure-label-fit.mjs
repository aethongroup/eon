/* The length budget in audit-machine-locales.mjs is a proxy: it compares a value to its key, and a key is not a
 * control. This measures the controls instead. For every cell the audit flags, it opens the app in that language
 * at the narrowest width the app supports (320px), finds the element that actually renders the value, and asks the
 * layout whether it fits: does the box clip it, or has it wrapped onto a second line inside a control that cannot
 * take one. A cell that renders whole is not a defect and leaves the review list. A cell that clips or wraps is a
 * defect and names the control it is in.
 *
 * A cell whose value is not on a screen this run reached is reported as unmeasured and stays on the list. That is
 * the honest outcome: no verdict is a verdict, not a pass.
 *
 *   node tools/measure-label-fit.mjs [--width 320] [--json]
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import puppeteer from '/tmp/e43/web/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pub = path.join(root, 'web', 'public');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const WIDTH = Number(arg('--width', 320));
const asJson = process.argv.includes('--json');

const cells = JSON.parse(execFileSync('node', [path.join(root, 'tools', 'audit-machine-locales.mjs'), '--cells'], { encoding: 'utf8' }));
const byLocale = {};
for (const [code, klen, vlen, key, value, fam] of cells) (byLocale[code] = byLocale[code] || []).push({ klen, vlen, key, value, fam });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  const p = path.join(pub, u === '/' ? 'index.html' : u);
  if (!p.startsWith(pub) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end('no'); }
  r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(r);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const launch = () => puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
let b = await launch();
let page = await b.newPage();
await page.setViewport({ width: WIDTH, height: 800 });
await page.setRequestInterception(true);
page.on('request', r => { const u = r.url(); if (!/^http:\/\/127\.0\.0\.1/.test(u) && !/^data:/.test(u)) return r.abort(); r.continue(); });
const recycle = async () => {
  try { await b.close(); } catch {}
  b = await launch();
  page = await b.newPage();
  await page.setViewport({ width: WIDTH, height: 800 });
  await page.setRequestInterception(true);
  page.on('request', r => { const u = r.url(); if (!/^http:\/\/127\.0\.0\.1/.test(u) && !/^data:/.test(u)) return r.abort(); r.continue(); });
};

const scan = () => {
  const lineH = el => { const cs = getComputedStyle(el); const lh = parseFloat(cs.lineHeight); return lh || (parseFloat(cs.fontSize) * 1.2); };
  const out = [];
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue;
    const own = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
    if (!own) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const control = /^(BUTTON|A|LABEL|SUMMARY)$/.test(el.tagName) || /(^|[\s_-])(pill|chip|btn|button|tab|badge|tag|action|row)([\s_-]|$)/i.test(el.className || '');
    const clipped = el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'visible';
    const wrapped = el.clientHeight > lineH(el) * 1.55;
    out.push({ text: own, tag: el.tagName.toLowerCase(), cls: String(el.className || '').slice(0, 60), control, clipped, wrapped, sw: el.scrollWidth, cw: el.clientWidth, h: Math.round(r.height) });
  }
  return out;
};

const verdict = { fits: [], clipped: [], wrapped: [], unmeasured: [] };
for (const [code, list] of Object.entries(byLocale)) {
  let els = [];
  for (let attempt = 0; attempt < 2 && !els.length; attempt++) {
    try {
      await page.goto(`${base}/?lang=${code}`, { waitUntil: 'domcontentloaded', timeout: 25000 });
      await new Promise(r => setTimeout(r, 1500));
      /* every tab in the app's own nav, by position: the labels are translated, the order is not */
      const tabs = await page.evaluate(() => document.querySelectorAll('nav a, nav button').length);
      els = await page.evaluate(scan);
      for (let i = 0; i < Math.min(tabs, 6); i++) {
        try {
          await page.evaluate(n => { const a = document.querySelectorAll('nav a, nav button')[n]; if (a) a.click(); }, i);
          await new Promise(r => setTimeout(r, 900));
          els = els.concat(await page.evaluate(scan));
        } catch { await recycle(); await page.goto(`${base}/?lang=${code}`, { waitUntil: 'domcontentloaded', timeout: 25000 }); await new Promise(r => setTimeout(r, 1200)); }
      }
    } catch (e) { await recycle(); }   /* a locale that will not open is unmeasured, not clean */
  }
  process.stderr.write(`  ${code} ${els.length} elements\n`);
  const norm = s => String(s).replace(/\s+/g, ' ').trim();
  for (const c of list) {
    const want = norm(c.value);
    const hit = els.find(e => norm(e.text) === want) || els.find(e => norm(e.text).includes(want));
    if (!hit) { verdict.unmeasured.push({ code, ...c }); continue; }
    if (hit.clipped) verdict.clipped.push({ code, control: `${hit.tag}.${hit.cls}`, sw: hit.sw, cw: hit.cw, ...c });
    else if (hit.wrapped && hit.control) verdict.wrapped.push({ code, control: `${hit.tag}.${hit.cls}`, h: hit.h, ...c });
    else verdict.fits.push({ code, ...c });
  }
}
await b.close();
srv.close();

const summary = { width: WIDTH, cells: cells.length, fits: verdict.fits.length, clipped: verdict.clipped.length, wrapped: verdict.wrapped.length, unmeasured: verdict.unmeasured.length };
if (asJson) { console.log(JSON.stringify({ summary, ...verdict }, null, 1)); process.exit(0); }
console.log(`label fit at ${WIDTH}px over ${cells.length} flagged cells: ${verdict.fits.length} fit, ${verdict.clipped.length} clipped, ${verdict.wrapped.length} wrapped in a control, ${verdict.unmeasured.length} not on a screen this run reached`);
for (const d of [...verdict.clipped, ...verdict.wrapped]) console.log(`  ${d.code}  "${d.key}" -> ${d.control}  ${d.clipped ? `clipped ${d.sw}>${d.cw}` : `wrapped to ${d.h}px`}  ${JSON.stringify(d.value).slice(0, 70)}`);
