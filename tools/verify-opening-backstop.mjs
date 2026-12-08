#!/usr/bin/env node
/* Proves the opening screen's backstop works with no JavaScript at all.
   Loads the live page, waits for the overlay, then disables script execution in the page so nothing but
   the CSS animation can hide it, and checks the mark is still there at 3.0 s and the overlay is gone by
   8.6 s. Run it by hand against a deploy (it needs the network, so it is not part of the unit suite):
       node tools/verify-opening-backstop.mjs [url]
   Needs puppeteer-core and a Chrome binary, as the other probes in this repo do. */
import puppeteer from '/tmp/e43/web/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';
import { assertSubject } from '../web/tests/subject-guard.mjs';

const url = process.argv[2] || 'https://aethon-eon.pages.dev/';
const b = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });
const p = await b.newPage(); await p.setViewport({ width: 390, height: 844 });
const cdp = await p.target().createCDPSession();
await p.goto(url, { waitUntil: 'domcontentloaded' });
await p.evaluate(() => { localStorage.clear(); localStorage.setItem('eon.open.style', '0'); });
await p.reload({ waitUntil: 'domcontentloaded' });
await new Promise(r => setTimeout(r, 250));
/* prove the subject before measuring it: a gate that photographs something else and still prints numbers
   is worse than one that fails. This has to happen before script execution is disabled. */
const subject = { origin: new URL(url).origin, title: /EON/, selector: '#eonopen', label: 'opening backstop' };
try { await assertSubject(p, subject); } catch (e) { console.error('FAIL ' + e.message); await b.close(); process.exit(1); }
const token = await p.evaluate(() => { const t = Math.random().toString(36).slice(2); window.__subjectToken = t; return t; });
await cdp.send('Emulation.setScriptExecutionDisabled', { value: true });

const pixels = async (file) => {
  await p.screenshot({ path: file });
  const { execFileSync } = await import('node:child_process');
  const out = execFileSync('python3', ['-c', `
from PIL import Image
im=Image.open('${file}').convert('RGB'); px=im.load(); w,h=im.size; bg=(3,12,27); n=0
for y in range(0,h,2):
    for x in range(0,w,2):
        r,g,b=px[x,y]
        if abs(r-bg[0])+abs(g-bg[1])+abs(b-bg[2])>24: n+=1
im2=im.resize((80,80)); c=len(set(im2.getdata()))
print(n, c)`], { encoding: 'utf8' });
  const [n, c] = out.trim().split(/\s+/).map(Number);
  if (c < 8) { console.error('FAIL the capture at ' + file + ' is a flat image (' + c + ' colours): not the app'); process.exit(1); }
  return n;
};

const t0 = Date.now();
await new Promise(r => setTimeout(r, Math.max(0, 3000 - (Date.now() - t0))));
const at3 = await pixels('/tmp/backstop-3s.png');
await new Promise(r => setTimeout(r, Math.max(0, 8600 - (Date.now() - t0))));
await p.screenshot({ path: '/tmp/backstop-8.6s.png' });

/* the overlay is hidden by CSS, so its element is still in the document: ask the computed style, not
   the DOM, and do it after re-enabling scripts so the question can be asked at all */
await cdp.send('Emulation.setScriptExecutionDisabled', { value: false });
/* the two captures have to belong to the document that was measured: a reload, a crash to another page or
   a replaced tab would otherwise still hand back two pictures and a state reading that agree with nothing */
const sameDoc = await p.evaluate(() => window.__subjectToken || null);
if (sameDoc !== token) { console.error('FAIL the page changed under the probe: captures are not from the measured document'); await b.close(); process.exit(1); }
const state = await p.evaluate(() => { const e = document.getElementById('eonopen'); if (!e) return { gone: true }; const cs = getComputedStyle(e); return { gone: cs.visibility === 'hidden' || +cs.opacity === 0, visibility: cs.visibility, opacity: cs.opacity }; });
await b.close();

const ok = at3 > 0 && state.gone;
/* this is a mechanism test, not a launch measurement: it deliberately starves the page of JavaScript so
   the backstop is the only thing that can hide the overlay. A launch where endedBy === 'backstop' is a
   FAIL of the opening rule, and this script must never be read as a passing launch number. */
console.log(JSON.stringify({ mechanism: 'css backstop with script execution disabled', markPixelsAt3s: at3, overlayAt8_6s: state, mechanismHolds: ok }));
process.exit(ok ? 0 : 1);
