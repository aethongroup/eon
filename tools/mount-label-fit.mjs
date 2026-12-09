/* measure-label-fit.mjs asks the real screens, which means a string only gets a verdict if navigation reaches
 * the state it lives in. Error and dialog strings never do: "Daily account limit reached" renders when the day's
 * limit is gone, and nobody sweeps that. This mounts them instead.
 *
 * One page load, the app's own stylesheets, and for each flagged string a clone of a real control taken from the
 * live page - button, chip, note, table cell, row - filled with the string and measured at 320px. Same question
 * as before: does the box clip it, or does the content spill past the height it was given. A control that grows
 * to two lines passes. Nothing is decided here that the layout did not show.
 *
 *   node tools/mount-label-fit.mjs [--width 320] [--json]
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
const b = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const page = await b.newPage();
await page.setViewport({ width: WIDTH, height: 800 });
await page.goto(`${base}/?lang=en`, { waitUntil: 'domcontentloaded' });
await new Promise(r => setTimeout(r, 1200));

const out = await page.evaluate((cells, WIDTH) => {
  /* the control templates: the real ones off the page, so the measurement uses the app's own classes */
  const pick = sel => { const e = document.querySelector(sel); return e ? e.cloneNode(false).outerHTML : null; };
  const tpl = {
    button: pick('button.btn') || '<button class="btn"></button>',
    chip: pick('.chip') || '<span class="chip"></span>',
    note: pick('.note') || '<div class="note"></div>',
    row: pick('.row') || '<div class="row"><div></div></div>',
    table: '<table><tbody><tr><td></td></tr></tbody></table>',
  };
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:0;top:0;width:${WIDTH}px;visibility:hidden;z-index:-1`;
  document.body.appendChild(host);
  const measure = (html, text) => {
    host.innerHTML = html;
    const el = host.firstElementChild;
    if (!el) return { clipped: false, spilled: false, w: 0, sw: 0, h: 0, sh: 0 };
    const target = el.tagName === 'TABLE' ? el.querySelector('td') : (el.tagName === 'DIV' && el.classList.contains('row') ? (el.firstElementChild || el) : el);
    target.textContent = text;
    const cs = getComputedStyle(target);
    const clipped = target.scrollWidth > target.clientWidth + 1 && cs.overflowX !== 'visible';
    const spilled = target.scrollHeight > target.clientHeight + 1;
    return { clipped, spilled, w: target.clientWidth, sw: target.scrollWidth, h: target.clientHeight, sh: target.scrollHeight };
  };
  const rows = [];
  for (const [code, klen, vlen, key, value, fam] of cells) {
    const per = {};
    for (const [name, html] of Object.entries(tpl)) per[name] = measure(html, value);
    const bad = Object.entries(per).filter(([, m]) => m.clipped || m.spilled).map(([n, m]) => `${n}:${m.clipped ? 'clip' : 'spill'}(${m.sw}>${m.w})`);
    rows.push({ code, key, value, fam, bad });
  }
  /* The harness has to be able to say no, or "141 fit" is a sentence with no meaning. Two planted controls: a box
     with a fixed height the text cannot fit, and a box that clips sideways. Both must come back as defects. */
  const planted = {
    spill: measure('<button class="btn" style="height:18px;overflow:hidden"></button>', 'Daily account limit reached. Try again after midnight.'),
    clip: measure('<button class="btn" style="white-space:nowrap;overflow:hidden;width:60px"></button>', 'Veröffentlichung aufheben'),
  };
  const selftest = (planted.spill.spilled || planted.spill.clipped) && (planted.clip.clipped || planted.clip.spilled);
  host.remove();
  return { rows, selftest, planted };
}, cells, WIDTH);
const rows = out.rows;
await b.close();
srv.close();

const fits = rows.filter(r => !r.bad.length);
const bad = rows.filter(r => r.bad.length);
if (!out.selftest) { console.error('FAIL the harness could not flag a planted clipping control: ' + JSON.stringify(out.planted)); process.exit(1); }
if (asJson) { console.log(JSON.stringify({ width: WIDTH, cells: rows.length, fits: fits.length, over: bad.length, selftest: out.selftest, bad }, null, 1)); process.exit(0); }
console.log(`mount fit at ${WIDTH}px over ${rows.length} flagged cells in real controls: ${fits.length} fit, ${bad.length} clip or spill`);
for (const r of bad) console.log(`  ${r.code}  "${r.key}" -> ${r.bad.join(' ')}  ${JSON.stringify(r.value).slice(0, 60)}`);
