/* Opening EON used to cost four Function calls before the first paint: /api/session, /api/sync,
   /api/version and the account control's own identity read. The account has a daily allowance and
   the page should not spend four requests to draw itself.
   This loads the page, watches every request it makes for five seconds, then clicks once to prove
   the deferred sync still happens. Pass the base URL; the default is the production host. */
import puppeteer from '/tmp/e43/web/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const BASE = process.argv[2] || 'https://aethon-eon.pages.dev';
let fails = 0;
const ok = (c, m) => { if (!c) { console.error('FAIL ' + m); fails++; } else console.log('ok   ' + m); };

const b = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });
const page = await b.newPage();
await page.setViewport({ width: 390, height: 844 });
const calls = [];
page.on('request', (r) => {
  const u = r.url();
  if (!/\/api\//.test(u)) return;
  calls.push({ url: u.replace(/^https?:\/\/[^/]+/, ''), method: r.method(), at: Date.now() });
});

/* a signed-in person, because sync only runs when there is a session to sync */
await page.setRequestInterception(true);
page.on('request', (r) => {
  if (/\/api\/auth\/me/.test(r.url())) {
    return r.respond({ status: 200, contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' },
      body: JSON.stringify({ ok: true, email: 'qa@eon.test', hasPassword: true }) });
  }
  return r.continue();
});
await page.goto(BASE + '/', { waitUntil: 'networkidle2', timeout: 45000 });
await page.evaluate(() => localStorage.setItem('aethon_token', 'qa-test-token'));
const mark = calls.length;   /* count from the reload: a read that fires while the page is still drawing counts */
await page.reload({ waitUntil: 'networkidle2', timeout: 45000 });
await new Promise((r) => setTimeout(r, 5000));
const open = calls.slice(mark);
const ours = open.filter((c) => !/^\/api\/auth\//.test(c.url));
/* the browser's CORS preflight is not a second read; it is the OPTIONS in front of the one GET */
const identity = open.filter((c) => /^\/api\/auth\/(me|session)/.test(c.url) && c.method === 'GET');
const preflight = open.filter((c) => c.method === 'OPTIONS').length;

ok(!ours.some((c) => /^\/api\/session/.test(c.url)), 'no /api/session call on open: the numbers ride with sync');
ok(!ours.some((c) => /^\/api\/sync/.test(c.url)), 'no /api/sync before the person does anything');
ok(!ours.some((c) => /^\/api\/version/.test(c.url)), 'no /api/version on the open path');
ok(ours.length === 0, 'opening the page calls none of our own functions (' + ours.map((c) => c.url).join(', ') + ')');
ok(identity.length === 1, 'exactly one identity read on open (saw ' + identity.length + ': ' + identity.map((c) => c.url).join(', ') + ')');
console.log('     identity reads: ' + (identity.map((c) => c.url).join(', ') || 'none') + ' + ' + preflight + ' preflight | all calls: ' + (open.map((c) => c.url).join(', ') || 'none'));

const before = calls.length;
await page.mouse.click(200, 400);
await new Promise((r) => setTimeout(r, 4000));
const after = calls.slice(before).filter((c) => /^\/api\/sync/.test(c.url));
ok(after.length >= 1, 'the first interaction still syncs (saw ' + after.length + ')');

const ota = await page.evaluate(async () => {
  if (!window.__aethonOtaState || !window.__aethonOtaState.check) return 'missing';
  await window.__aethonOtaState.check({});
  return 'ran';
});
ok(ota === 'ran', 'the version check still runs when asked: ' + ota);

await b.close();
if (fails) { console.error(`open cost: ${fails} check(s) failed`); process.exit(1); }
console.log('open cost: the page draws itself without calling our functions, and syncs on first use');
