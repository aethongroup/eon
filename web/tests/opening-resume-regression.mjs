/* Resume, the half of the opening screen that was never measured: the wrapper brings the app back to the
   foreground and the page has not reported its first paint. The page must raise the SAME cover node - not
   build a second cover, which would be a second look - and must answer the wrapper in one line:
     after resume vis=<visibilityState> hidden=<true|false> cover=<up|gone> painted=<0|1>
   A green here has to mean the node really came back: the check compares node identity, so a freshly built
   cover fails it, and it reads the cover's own paint (background image) plus the promotion of every
   descendant, so a cover that comes back blank or promoted fails too. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pub = path.join(root, 'public');
const MIME = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.webp': 'image/webp' };
const bare = (paint) => `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;background:#030c1b}</style></head><body>
<script>window.__marks=[];window.eonAndroid={mark:function(s){window.__marks.push(s)},
focus:function(){return 'focus cur=com.aethon.eon/com.aethon.eon.MainActivity app=com.aethon.eon wake=awake top=com.aethon.eon/com.aethon.eon.MainActivity'}};</script>
<script src="/eon-open.js" data-bg="#030c1b"></script>
${paint ? '<script>setTimeout(function(){window.EONOpen.ready()},300)</script>' : ''}
</body></html>`;

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/never.html' || url === '/paints.html') {
    res.writeHead(200, { 'content-type': 'text/html' });
    return res.end(bare(url === '/paints.html'));
  }
  const p = path.join(pub, url);
  if (!p.startsWith(pub) || !fs.existsSync(p)) { res.writeHead(404); return res.end('nope'); }
  res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const chrome = process.env.CHROME || '/opt/google/chrome/chrome';
if (!fs.existsSync(chrome)) { server.close(); console.error('FAIL no chrome at ' + chrome); process.exit(1); }
const b = await puppeteer.launch({ executablePath: chrome, args: ['--no-sandbox'] });
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); };

async function page(url, starve) {
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844 });
  if (starve) await p.evaluateOnNewDocument(() => { window.requestAnimationFrame = () => 0; window.cancelAnimationFrame = () => {}; });
  await p.goto(base + url, { waitUntil: 'domcontentloaded' });
  return p;
}
const up = (p) => p.evaluate(() => !!document.getElementById('eonopen'));
async function until(p, fn, ms) {
  for (let i = 0; i < ms / 25; i++) { if (await fn()) return true; await new Promise(r => setTimeout(r, 25)); }
  return false;
}

/* A. the page never painted and the cover was taken out on the 8 s backstop: a resume raises that node */
{
  const p = await page('/never.html', true);
  ok(await until(p, () => up(p), 3000), 'A: the cover never appeared');
  await p.evaluate(() => { window.__cover = document.getElementById('eonopen'); window.__cover.dataset.probe = 'first'; });
  ok(await until(p, async () => !(await up(p)), 11000), 'A: the cover never left on the backstop');
  const answer = await p.evaluate(() => window.EONOpen.reportResume());
  ok(/^after resume vis=\w+ hidden=(true|false) cover=up painted=0$/.test(answer), 'A: the resume line is not the agreed shape: ' + answer);
  const back = await p.evaluate(() => {
    const n = document.getElementById('eonopen');
    if (!n) return { there: false };
    const cs = getComputedStyle(n);
    const kids = [...n.querySelectorAll('*')].map(e => {
      const s = getComputedStyle(e);
      return { wc: s.willChange, p: s.perspective, ts: s.transformStyle };
    });
    return {
      there: true,
      sameNode: n === window.__cover,
      probe: n.dataset.probe,
      bg: cs.backgroundImage.slice(0, 24),
      opacity: cs.opacity,
      visibility: cs.visibility,
      promoted: kids.filter(k => (k.wc && k.wc !== 'auto') || (k.p && k.p !== 'none') || (k.ts && k.ts !== 'flat')).length
    };
  });
  ok(back.there, 'A: recover did not put a cover back');
  ok(back.sameNode && back.probe === 'first', 'A: recover built a second cover instead of raising the same node');
  ok(/data:image/.test(back.bg), 'A: the raised cover has no mark in its own paint: ' + back.bg);
  ok(back.opacity === '1' && back.visibility === 'visible', `A: the raised cover is not visible (${back.opacity}/${back.visibility})`);
  ok(back.promoted === 0, `A: ${back.promoted} descendant(s) of the raised cover are promoted or animating`);
  /* and the normal ready path still takes it down */
  await p.evaluate(() => window.EONOpen.ready());
  ok(await until(p, async () => !(await up(p)), 4000), 'A: ready() no longer takes the raised cover down');
  const marks = await p.evaluate(() => window.__marks);
  ok(marks.some(m => /^after resume vis=\w+ hidden=(true|false) cover=up painted=0$/.test(m)), 'A: the resume line never reached the wrapper bridge');
  ok(marks.some(m => /^focus cur=\S+ app=\S+ wake=\w+ top=\S+$/.test(m)), 'A: the wrapper was never asked what is in front, so the gate has nothing to refuse on: ' + JSON.stringify(marks));
  await p.close();
}

/* B. the cover is still in the document but hidden, which is the state the inline 8 s animation leaves:
      a resume must make that node visible again rather than leave a hidden cover over a page that has not
      painted */
{
  const p = await page('/never.html', false);
  ok(await until(p, () => up(p), 3000), 'B: the cover never appeared');
  await p.evaluate(() => {
    const n = document.getElementById('eonopen');
    window.__cover = n;
    n.style.animation = 'none';
    n.style.opacity = '0';
    n.style.visibility = 'hidden';
  });
  const r = await p.evaluate(() => ({ rec: window.EONOpen.recover(), answer: window.EONOpen.reportResume() }));
  const st = await p.evaluate(() => {
    const n = document.getElementById('eonopen');
    const cs = n ? getComputedStyle(n) : null;
    return { there: !!n, same: n === window.__cover, opacity: cs && cs.opacity, vis: cs && cs.visibility };
  });
  ok(r.rec === 'up', 'B: recover reported ' + r.rec + ' over a hidden cover');
  ok(/ cover=up painted=0$/.test(r.answer), 'B: the line is wrong: ' + r.answer);
  ok(st.there && st.same, 'B: the hidden cover was not the node that came back');
  ok(st.opacity === '1' && st.vis === 'visible', `B: the cover stayed hidden (${st.opacity}/${st.vis})`);
  await p.close();
}

/* C. the page painted: a resume must not raise anything, and the line must say so */
{
  const p = await page('/paints.html');
  ok(await until(p, async () => (await up(p)) === false, 5000), 'C: the cover never left after the app reported paint');
  const r = await p.evaluate(() => ({ rec: window.EONOpen.recover(), answer: window.EONOpen.reportResume(), there: !!document.getElementById('eonopen') }));
  /* the four fields have to mean what they say: hidden from visibilityState, painted from the app's own
     first-paint marker, not from a flag that the leave path forgot to set */
  const honest = await p.evaluate(() => {
    window.__eonAppUpAt = Math.round(performance.now());
    const a = window.EONOpen.reportResume();
    const parts = a.split(' ');
    const get = (k) => (parts.find(x => x.startsWith(k + '=')) || '').split('=')[1];
    return { line: a, hidden: get('hidden'), vis: get('vis'), painted: get('painted'), realHidden: document.visibilityState === 'hidden' };
  });
  ok(honest.painted === '1', 'C: a painted app still reports painted=0 after the cover left: ' + honest.line);
  ok(honest.hidden === String(honest.realHidden), 'C: hidden disagrees with visibilityState: ' + honest.line);
  ok(r.rec === 'gone', 'C: recover reported ' + r.rec + ' after the app had already painted');
  ok(/ cover=gone painted=1$/.test(r.answer), 'C: the line after paint is wrong: ' + r.answer);
  ok(!r.there, 'C: a cover came back over an app that had already painted');
  await p.close();
}

await b.close(); server.close();
if (fails.length) { fails.forEach(f => console.error('FAIL ' + f)); process.exit(1); }
console.log('opening resume: the same cover node is raised when nothing has painted, the app-ready path still takes it down, and the wrapper gets the agreed line');
