/* The legal row ("Privacy · Terms") must never lie across a control.
 *
 * At 390x844 it did: the row sat in the flow after main, the composer is fixed to the bottom edge, and the
 * two landed on the same band, so the row was drawn over the calls line and clipped by the input bar. The
 * fix is layout, not a nudge: the row is pinned into its own band above the composer, and both heights are
 * measured into --ch and --fh so the page reserves them.
 *
 * This test reads the real page at the phone viewport in both languages, then plants the old rule back and
 * requires the check to fail - a clearance test that passes while the row is crossed measures nothing.
 *
 * It also holds the bottom stack to one measured number (--stack): the composer sits on the tab bar's top
 * edge and the row flush on the composer at 320, 360 and 390, with a home-indicator inset, and after the row
 * grows a link with no resize to announce it. A 7px drift planted into the composer's offset has to be caught,
 * or the flushness check is measuring nothing.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from '/tmp/e43/web/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const pub = path.join(root, 'web', 'public');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.webp': 'image/webp' };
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
const b = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });

const measure = p => p.evaluate(() => {
  const r = e => { if (!e) return null; const x = e.getBoundingClientRect(); return { top: x.top, bottom: x.bottom, left: x.left, right: x.right, height: x.height }; };
  const cs = document.documentElement.style;
  const f = document.querySelector('.ft');
  return {
    composer: r(document.querySelector('.composer')), footer: r(f), nav: r(document.querySelector('nav.nav')),
    row: f ? f.innerText.replace(/\s+/g, ' ').trim() : '',
    ch: cs.getPropertyValue('--ch').trim(), fh: cs.getPropertyValue('--fh').trim(), nh: cs.getPropertyValue('--nh').trim(),
    stack: cs.getPropertyValue('--stack').trim(), kb: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--kb')) || 0,
    vw: innerWidth, vh: innerHeight, dir: document.documentElement.dir, lang: document.documentElement.lang,
  };
});

// The row must be a visible band of its own: inside the viewport, above the composer, below the tab bar's top.
function problems(m) {
  const out = [];
  if (!m.composer) return ['no composer on the chat screen'];
  if (!m.footer || !m.row) return ['the legal row is missing or empty'];
  if (!m.ch || !m.fh || !m.nh) out.push('the bottom stack heights were not measured into --ch/--fh/--nh');
  if (m.footer.bottom > m.composer.top + 1) out.push(`the legal row crosses the composer (row bottom ${m.footer.bottom.toFixed(1)} > composer top ${m.composer.top.toFixed(1)})`);
  if (m.footer.top < 0) out.push(`the legal row starts above the viewport (top ${m.footer.top.toFixed(1)})`);
  if (m.footer.left < -0.5 || m.footer.right > m.vw + 0.5) out.push('the legal row runs off the screen');
  if (m.composer.bottom > m.nav.top + 1) out.push('the composer sits under the tab bar');
  /* The one measured stack has to hold the three offsets together: the composer on the tab bar's top edge and
     the row flush on the composer. With the keyboard up the composer lifts by the inset, so flushness is a
     statement about the no-keyboard layout. */
  if (!m.stack) out.push('--stack was not published, so the offsets and the reservation are not reading one measured number');
  if (!m.kb && m.nav && Math.abs(m.composer.bottom - m.nav.top) > 2) out.push(`the composer is not on the tab bar's top edge (composer bottom ${m.composer.bottom.toFixed(1)}, tab bar top ${m.nav.top.toFixed(1)})`);
  if (!m.kb && m.footer && Math.abs(m.footer.bottom - m.composer.top) > 2) out.push(`the legal row is not flush on the composer (row bottom ${m.footer.bottom.toFixed(1)}, composer top ${m.composer.top.toFixed(1)})`);
  return out;
}

for (const [lang, h] of [['en', 844], ['ar', 844], ['en', 520], ['ar', 520], ['en', 480], ['ar', 480]]) {
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: h });
  await p.setRequestInterception(true);
  /* The legal row is filled by the shared account script, so that host has to load; everything else stays
     local so this test measures the working tree and not whatever is deployed. */
  p.on('request', r => { const u = r.url(); if (!/^http:\/\/127\.0\.0\.1/.test(u) && !/^data:/.test(u) && !/datumhq\.pages\.dev/.test(u)) return r.abort(); r.continue(); });
  await p.goto(base + '/', { waitUntil: 'domcontentloaded' });
  // One browser profile is shared by these pages, so a leftover entity from the pass before would hide the starters.
  await p.evaluate(l => { localStorage.clear(); localStorage.setItem('eon_lang', l); }, lang);
  await p.reload({ waitUntil: 'networkidle2' });            // a hash change never reloads: this is a real reload
  await new Promise(r => setTimeout(r, 900));
  const subject = await p.evaluate(() => [document.documentElement.lang, document.documentElement.dir]);
  if (subject[0] !== lang) fails.push(`${lang}: page came up as "${subject[0]}", so this measured the wrong language`);
  await p.goto(base + '/#/entities', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 900));
  await p.evaluate(() => { const el = document.querySelector('[data-st]'); if (el) el.click(); });
  await new Promise(r => setTimeout(r, 900));
  await new Promise(r => setTimeout(r, 1400));
  /* The defect only showed once the conversation had content: an empty chat is short enough for the row to
     land above the composer anyway. Sending a message grows the chat to the state the screenshot showed. */
  await p.evaluate(() => { const i = document.getElementById('cm'); if (i) { i.value = 'One short sentence, please.'; const s = document.getElementById('cs'); if (s) s.click(); } });
  await new Promise(r => setTimeout(r, 2200));
  const m = await measure(p);
  for (const x of problems(m)) fails.push(`${lang} ${h}px: ${x}`);
  /* Every phone width the app is held to, not just the comfortable one: the stack is measured from the real
     boxes, so a label that wraps at 320 has to move the one number with it. */
  if (h === 844) {
    for (const w of [320, 360]) {
      await p.setViewport({ width: w, height: h });
      await new Promise(r => setTimeout(r, 600));
      const mw = await measure(p);
      for (const x of problems(mw)) fails.push(`${lang} ${h}px at ${w}px wide: ${x}`);
    }
    await p.setViewport({ width: 390, height: h });
    await new Promise(r => setTimeout(r, 500));
    /* A device with a home indicator grows the tab bar by its inset. The stack is measured from the tab bar's
       real height, which already carries that padding, so the composer must stay on the tab bar's edge; a chain
       that adds the inset a second time floats it by exactly the inset. */
    /* The inset arrives with a resize (rotation, or the URL bar collapsing), so the test fires one the way the
       device would. */
    const sabTag = await p.addStyleTag({ content: ':root{--sab:34px}' });
    await p.evaluate(() => window.dispatchEvent(new Event('resize')));
    await new Promise(r => setTimeout(r, 600));
    const ms = await measure(p);
    for (const x of problems(ms)) fails.push(`${lang} ${h}px with a 34px safe-area inset: ${x}`);
    await sabTag.evaluate(n => n.remove());
    await p.evaluate(() => window.dispatchEvent(new Event('resize')));
    await new Promise(r => setTimeout(r, 500));
    /* The row gains a link and no resize fires: only a size observer on the boxes can move the one number with
       it. The row must stay flush on the composer and the composer on the tab bar. */
    const grew = await p.evaluate(() => {
      const f = document.querySelector('.ft');
      const before = f.offsetHeight;
      const stackBefore = document.documentElement.style.getPropertyValue('--stack');
      const a = document.createElement('a');
      a.href = '#/about'; a.textContent = 'Cookie preferences and storage choices';
      a.style.display = 'block'; a.style.width = '100%'; a.style.height = '16px'; a.style.lineHeight = '16px';
      a.setAttribute('data-planted', '1');
      f.appendChild(a);
      return { before, after: f.offsetHeight, stackBefore };
    });
    await new Promise(r => setTimeout(r, 700));
    const mg = await measure(p);
    for (const x of problems(mg)) fails.push(`${lang} ${h}px after the row gained a link: ${x}`);
    if (grew.after <= grew.before + 2) fails.push(`${lang} ${h}px: the planted link did not grow the row (${grew.before} -> ${grew.after}), so the size observer was never exercised`);
    if ((parseFloat(mg.stack) || 0) < (parseFloat(grew.stackBefore) || 0) + (grew.after - grew.before) - 2) fails.push(`${lang} ${h}px: the row grew by ${(grew.after - grew.before).toFixed(1)}px but --stack stayed at ${mg.stack}, so the one number did not follow the row`);
    await p.evaluate(() => { const a = document.querySelector('.ft [data-planted]'); if (a) a.remove(); });
    await new Promise(r => setTimeout(r, 400));
    /* Drift control: push the composer 7px off the one number and require the flushness check to catch it, or
       the check above is measuring nothing. */
    const driftTag = await p.addStyleTag({ content: '.composer{bottom:calc(var(--stack) - var(--fh) - var(--ch) - 7px)}' });
    await new Promise(r => setTimeout(r, 350));
    const md = await measure(p);
    if (!problems(md).some(x => /not on the tab bar/.test(x))) fails.push(`${lang} ${h}px: control did not drift the composer off the measured stack, so the flushness check is not measuring the offsets`);
    await driftTag.evaluate(n => n.remove());
    await new Promise(r => setTimeout(r, 350));
  }
  /* iOS shrinks only the visual viewport, so the keyboard arrives as --kb rather than a shorter layout
     viewport. The whole bottom stack has to lift with it, or the composer sits under the keyboard. */
  await p.evaluate(() => document.documentElement.style.setProperty('--kb', '280px'));
  await new Promise(r => setTimeout(r, 200));
  const m3 = await measure(p);
  if (m3.composer && m3.composer.bottom > m3.vh - 280 + 1) fails.push(`${lang} ${h}px: with the keyboard up (--kb 280px) the composer ends at ${m3.composer.bottom.toFixed(1)}, under the keyboard edge`);
  for (const x of problems(m3)) fails.push(`${lang} ${h}px keyboard up: ${x}`);
  /* The conversation box: at least one third of the visible height, and inside the space above the bottom
     stack whenever that space can hold the floor. Where it cannot, the floor wins and the page scrolls, so
     the fit assertion only applies when it is geometrically possible. */
  const chat = await p.evaluate(() => {
    const c = document.querySelector('.chat'), ch = document.querySelector('.composer'), f = document.querySelector('.ft'), n = document.querySelector('nav.nav');
    if (!c) return null;
    /* Enough bubbles that the box is held at its cap rather than by its content, or this would measure a
       short conversation instead of the cap. */
    for (let i = 0; i < 14; i++) { const d = document.createElement('div'); d.className = 'm e'; d.textContent = 'Message ' + i + ' with enough words in it to take a line or two on a phone screen.'; c.appendChild(d); }
    c.scrollIntoView({ block: 'start' });
    const box = e => { const x = e.getBoundingClientRect(); return { top: x.top, bottom: x.bottom, h: x.height }; };
    const cs = getComputedStyle(document.documentElement);
    const px = v => parseFloat(cs.getPropertyValue(v)) || 0;
    const maxH = parseFloat(getComputedStyle(c).maxHeight);
    return { chat: box(c), composer: box(ch), maxH, visible: innerHeight - px('--kb'), stack: px('--ch') + px('--fh') + px('--nh') };
  });
  if (!chat) fails.push(`${lang} ${h}px keyboard up: no conversation box to measure`);
  else {
    const floor = chat.visible / 3;
    if (!(chat.maxH >= floor - 1)) fails.push(`${lang} ${h}px keyboard up: the conversation cap is ${chat.maxH}px, under the floor of ${floor.toFixed(1)}px`);
    if (chat.chat.h > chat.maxH + 1) fails.push(`${lang} ${h}px keyboard up: the conversation box rendered ${chat.chat.h.toFixed(1)}px against a cap of ${chat.maxH}px`);
    const fits = chat.visible - chat.stack >= floor;
    if (fits && chat.maxH > chat.visible - chat.stack + 1) fails.push(`${lang} ${h}px keyboard up: the cap ${chat.maxH}px is larger than the ${(chat.visible - chat.stack).toFixed(1)}px available above the bottom stack`);
    if (fits && chat.chat.bottom > chat.composer.top + 1) fails.push(`${lang} ${h}px keyboard up: the conversation box ends at ${chat.chat.bottom.toFixed(1)}, below the composer top ${chat.composer.top.toFixed(1)}, though the visible area had room`);
    /* Control: the old flat 46dvh cap must be caught by the same check, or this pass means nothing.
       The cap is set inline by the fit now, so the control has to plant it inline too - a stylesheet rule
       would lose to the inline value and the control would silently measure nothing. */
    await p.evaluate(() => { const c = document.querySelector('.chat'); c.style.maxHeight = '46dvh'; });
    await new Promise(r => setTimeout(r, 150));
    const ctl = await p.evaluate(() => { const c = document.querySelector('.chat'); return { maxH: parseFloat(getComputedStyle(c).maxHeight), h: c.getBoundingClientRect().height }; });
    if (fits && ctl.maxH <= chat.visible - chat.stack + 1) fails.push(`${lang} ${h}px keyboard up: control did not restore an oversized cap, so the cap check is not measuring the keyboard`);
  }
  await p.evaluate(() => document.documentElement.style.removeProperty('--kb'));
  await new Promise(r => setTimeout(r, 150));
  /* Nothing may render between the composer's bottom edge and the tab bar's top: with the keyboard up that
     band is under the keyboard, so anything parked there is invisible on a device. */
  const tst = await p.evaluate(() => {
    const d = document.createElement('div'); d.className = 'toast'; d.textContent = 'probe'; document.body.appendChild(d);
    const t = d.getBoundingClientRect(), c = document.querySelector('.composer').getBoundingClientRect();
    const r = { toast: { top: t.top, bottom: t.bottom }, composerTop: c.top, composerBottom: c.bottom };
    d.remove(); return r;
  });
  if (tst.toast.bottom > tst.composerTop + 1) fails.push(`${lang} ${h}px: a toast renders below the composer's top edge (${tst.toast.bottom.toFixed(1)} > ${tst.composerTop.toFixed(1)}), in the band the keyboard covers`);

  /* A message must read in its own direction. In an Arabic page an English bubble used to flip its final
     full stop to the left end of the line. Measured on the glyphs, then planted back to prove the check. */
  const bidi = () => p.evaluate(() => {
    const c = document.getElementById('chat'); const d = document.createElement('div'); d.className = 'm e';
    d.textContent = 'This is a sentence.'; c.appendChild(d);
    const tn = d.firstChild, rng = document.createRange();
    rng.setStart(tn, 0); rng.setEnd(tn, 1); const first = rng.getBoundingClientRect();
    rng.setStart(tn, tn.length - 1); rng.setEnd(tn, tn.length); const last = rng.getBoundingClientRect();
    d.remove(); return { firstX: first.left, lastX: last.left };
  });
  const bd = await bidi();
  if (!(bd.lastX > bd.firstX + 1)) fails.push(`${lang} ${h}px: an English message reads backwards here (final full stop at x ${bd.lastX.toFixed(1)}, first character at x ${bd.firstX.toFixed(1)})`);
  if (lang === 'ar') {
    await p.addStyleTag({ content: '.m,.m.e,.m.u{unicode-bidi:normal}' });
    await new Promise(r => setTimeout(r, 150));
    const bd2 = await bidi();
    if (!(bd2.lastX < bd.firstX)) fails.push(`ar ${h}px: control did not flip the full stop back, so the direction check is not measuring the bubble`);
  }

  // Planted control: put the old rule back and require the overlap to reappear.
  await p.addStyleTag({ content: '.pg:has(.composer)~.ft{position:static;bottom:auto}.pg:has(.composer){padding-bottom:calc(150px + var(--sab))}.composer{bottom:calc(58px + var(--sab))}' });
  await new Promise(r => setTimeout(r, 200));
  const m2 = await measure(p);
  if (!problems(m2).some(x => /crosses the composer/.test(x))) fails.push(`${lang} ${h}px: control did not reproduce the overlap, so this check is not measuring the row`);
  await p.close();
}
await b.close();
srv.close();
if (fails.length) { console.log('FAIL'); for (const f of fails) console.log('  - ' + f); process.exit(1); }
console.log('legal row: clear of the composer in EN and AR at 390x844 and with the viewport shortened, and the planted control reproduces the overlap');
