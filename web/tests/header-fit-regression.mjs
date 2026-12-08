/* The header row must fit the phone at every width, and the language control must never wrap or clip.
 *
 * The defect it guards: at 360 dp the language chip read "EN" on two lines, cut at the right edge, because the
 * controls beside it were allowed to take the room it needed. Android also applies a system font scale, which
 * can inflate the same controls, so the cases below run with a raised text size as well as a flat one.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from '/tmp/e43/web/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const pub = path.join(root, 'web', 'public');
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
const fails = [];
let controlCaught = 0;
const b = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });

const look = p => p.evaluate(() => {
  const bl = document.getElementById('bL');
  const cs = bl ? getComputedStyle(bl) : null;
  const x = bl.getBoundingClientRect();
  return {
    text: bl.textContent, lines: bl.getClientRects().length,
    box: { left: x.left, right: x.right, width: x.width }, scrollW: bl.scrollWidth, clientW: bl.clientWidth,
    whiteSpace: cs.whiteSpace, vw: innerWidth, docW: document.documentElement.scrollWidth,
    headerRight: document.querySelector('.top').getBoundingClientRect().right,
    /* Every control in the row, so the test can catch one lying across another - a header that fits the
       screen while two buttons overlap is still broken. */
    row: [...document.querySelectorAll('.top .logo,.top .brand,.top .dacc,header .ib')].map(e => { const r = e.getBoundingClientRect(); return { tag: e.id || e.className, l: r.left, r: r.right }; }).filter(x => x.r - x.l > 0),
    brandLines: [...document.querySelectorAll('.brand b,.brand small')].map(e => e.getClientRects().length),
    acct: (() => {
      const btn = document.querySelector('.dacc .datum-account-btn');
      if (!btn) return null;
      const cs = getComputedStyle(btn), x = btn.getBoundingClientRect();
      return { compact: btn.classList.contains('compact'), width: x.width, height: x.height,
        icon: /^url\(/.test(cs.backgroundImage), lbl: getComputedStyle(btn.querySelector('.lbl')).display,
        aria: btn.getAttribute('aria-label') || '', title: btn.title || '' };
    })(),
  };
});

/* The signed-in label is the widest thing that ever sits beside the language chip, so the cases carry it: the
   gate that caught this defect was signed in. */
for (const [w, scale, lang, signedIn, expectCompact] of [[360, 1, 'en', false, null], [320, 1, 'en', false, null], [360, 1, 'en', true, false], [320, 1, 'en', true, false], [360, 1.6, 'en', true, true], [320, 1.6, 'en', true, true], [360, 1.6, 'ar', true, true], [320, 1.6, 'ar', true, true]]) {
  const p = await b.newPage();
  await p.setViewport({ width: w, height: 720 });
  await p.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await p.evaluate(l => { localStorage.clear(); localStorage.setItem('eon_lang', l); }, lang);
  await p.reload({ waitUntil: 'networkidle2' });
  if (scale > 1) await p.addStyleTag({ content: `header .ib,.dacc .datum-account-btn,.brand b,.brand small{font-size:${scale}em}` });
  if (signedIn) await p.evaluate(() => {
    const host = document.querySelector('[data-datum-account]');
    if (host) host.innerHTML = '<button class="datum-account-btn on" aria-label="DATUM account" title="abdelrhman.kotb@example.com"><span class="dot"></span><span class="lbl">Sign in</span></button>';
  });
  // The fit re-measures when the row changes size, so wait for it to settle instead of guessing a delay.
  if (expectCompact !== null) {
    for (let i = 0; i < 30; i++) {
      const now = await p.evaluate(() => { const el = document.querySelector('.dacc .datum-account-btn'); return el ? el.classList.contains('compact') : null; });
      if (now === expectCompact) break;
      await new Promise(r => setTimeout(r, 100));
    }
  } else {
    await new Promise(r => setTimeout(r, 400));
  }
  const m = await look(p);
  const tag = `${lang} ${w}px x${scale}${signedIn ? ' signed-in' : ''}`;
  if (m.lines !== 1) fails.push(`${tag}: the language control renders on ${m.lines} lines`);
  if (m.scrollW > m.clientW + 1) fails.push(`${tag}: the language label is clipped (${m.scrollW}px of text in a ${m.clientW}px box)`);
  if (m.box.right > m.vw + 0.5) fails.push(`${tag}: the language control runs off the screen (${m.box.right.toFixed(1)} > ${m.vw})`);
  if (m.headerRight > m.vw + 0.5) fails.push(`${tag}: the header row is wider than the screen (${m.headerRight.toFixed(1)} > ${m.vw})`);
  if (m.docW > m.vw + 0.5) fails.push(`${tag}: the page scrolls sideways (${m.docW} > ${m.vw})`);
  const sorted = m.row.slice().sort((a, b) => a.l - b.l);
  for (let i = 1; i < sorted.length; i++) if (sorted[i].l < sorted[i - 1].r - 0.5) fails.push(`${tag}: ${sorted[i].tag} overlaps ${sorted[i - 1].tag} (${sorted[i].l.toFixed(1)} < ${sorted[i - 1].r.toFixed(1)})`);
  if (m.brandLines.some(n => n !== 1)) fails.push(`${tag}: the wordmark wraps to ${m.brandLines.join('/')} lines`);
  /* The account control has two forms and may never be a sliver: with room it shows its label, without room it
     becomes a drawn icon of the same height, and the label survives in aria-label and title either way. */
  if (!m.acct) fails.push(`${tag}: the account control is missing`);
  else {
    if (m.acct.height < 30) fails.push(`${tag}: the account control is ${m.acct.height.toFixed(1)}px tall`);
    if (m.acct.compact) {
      if (m.acct.width < 28 || m.acct.width > 40) fails.push(`${tag}: the icon-only account control is ${m.acct.width.toFixed(1)}px wide, not a square`);
      if (!m.acct.icon) fails.push(`${tag}: the icon-only account control draws no icon`);
      if (m.acct.lbl !== 'none') fails.push(`${tag}: the icon-only account control still draws its label`);
      if (!m.acct.aria || !m.acct.title) fails.push(`${tag}: the icon-only account control lost its label from aria-label/title`);
    } else {
      if (m.acct.width < 44) fails.push(`${tag}: the account control shows its label in ${m.acct.width.toFixed(1)}px, which is a sliver`);
      if (m.acct.lbl === 'none') fails.push(`${tag}: the account control hides its label while not compact`);
    }
    if (expectCompact !== null && m.acct.compact !== expectCompact) fails.push(`${tag}: the account control is ${m.acct.compact ? 'icon-only' : 'labelled'} when the room says otherwise`);
  }
  /* Control: the fit is self-correcting (it re-measures when the row changes size), so reverting the old CSS
     cannot break the header any more - the code repairs it. What has to be proven instead is that the checks
     themselves fire, so this forces the exact defect they exist for: a control squeezed to a sliver. */
  await p.addStyleTag({ content: '.dacc .datum-account-btn{width:12px!important;min-width:12px!important;max-width:12px!important;overflow:hidden!important}' });
  await new Promise(r => setTimeout(r, 250));
  const c = await look(p);
  const sortedC = c.row.slice().sort((a, b) => a.l - b.l);
  const caught = c.lines !== 1 || c.scrollW > c.clientW + 1 || c.box.right > c.vw + 0.5 || c.headerRight > c.vw + 0.5 || c.docW > c.vw + 0.5
    || sortedC.some((x, i) => i > 0 && x.l < sortedC[i - 1].r - 0.5) || c.brandLines.some(n => n !== 1)
    || (c.acct && (!c.acct.compact ? c.acct.width < 44 : (c.acct.width < 28 || !c.acct.icon)));
  if (caught) controlCaught++;
  await p.close();
}
await b.close();
srv.close();
/* One control case has to break: at the widest case with normal text the old rules still fitted, which is
   exactly why the defect only showed on the emulator's narrower screen and raised text size. */
if (!controlCaught) fails.push('the planted control never broke the header, so these checks are not measuring it');
if (fails.length) { console.log('FAIL'); for (const f of fails) console.log('  - ' + f); process.exit(1); }
console.log(`header: the language control stays on one line, unclipped and inside the screen at 320 and 360, with a raised text size, in both languages (control caught in ${controlCaught} case(s))`);
