/* The language picker has to repaint everything, including markup that is not part of the view being
   redrawn. Another product shipped a picker that changed the dynamic strings and left the static markup
   in the previous language: the picker said English while the header still read in the old one.
   This drives the real picker on the built site and reads the rendered page, so a repaint path that
   misses a string fails here instead of in someone's hands.
   Needs Chrome and a served copy of web/public: pass the base URL, default is the production host.
   The last case reads the popup a signed-in person opens; it answers the account check with a test
   identity, so no real account is involved. */
import puppeteer from '/tmp/e43/web/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const BASE = process.argv[2] || 'https://aethon-eon.pages.dev';
const HEBREW = /[\u0590-\u05FF]/;
const ARABIC = /[\u0600-\u06FF]/;
const BRANDS = /^(EON|DATUM|Google|GitHub|Scout)$/;
let fails = 0;
const ok = (cond, msg) => { if (!cond) { console.error('FAIL ' + msg); fails++; } else console.log('ok   ' + msg); };

const b = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });
const page = await b.newPage();
await page.setViewport({ width: 390, height: 844 });

const snap = () => page.evaluate(() => {
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const texts = (sel) => [...document.querySelectorAll(sel)].map((e) => clean(e.innerText)).filter(Boolean);
  const attrs = (sel, a) => [...document.querySelectorAll(sel)].map((e) => clean(e.getAttribute(a))).filter(Boolean);
  return {
    lang: document.documentElement.getAttribute('lang'),
    dir: document.documentElement.getAttribute('dir'),
    /* shell = the strings that belong to the frame and must be identical in the same language every
       time. The body is deliberately not in here: it carries a clock, counts and live status, so
       comparing it to an earlier read compares two different moments, not two languages. */
    shell: [...new Set([
      ...texts('header'), ...texts('button'), ...texts('h1, h2, h3'), ...texts('label'),
      ...attrs('button', 'aria-label'), ...attrs('button', 'title'), ...attrs('input, textarea', 'placeholder'),
      ...attrs('[title]', 'title'), ...attrs('[aria-label]', 'aria-label')
    ])],
    body: [...new Set(texts('main'))]
  };
});

async function switchTo(code) {
  await page.click('#bL');
  await new Promise((r) => setTimeout(r, 400));
  const clicked = await page.evaluate((c) => {
    const el = [...document.querySelectorAll('[data-l]')].find((x) => x.getAttribute('data-l') === c);
    if (!el) return false;
    el.click();
    return true;
  }, code);
  if (!clicked) throw new Error('the picker has no entry for ' + code);
  await new Promise((r) => setTimeout(r, 3000));
}

await page.goto(BASE + '/', { waitUntil: 'networkidle2', timeout: 45000 });
await new Promise((r) => setTimeout(r, 1200));
const en0 = await snap();
ok(en0.lang === 'en' && en0.dir === 'ltr', 'the page starts in English, left to right');
ok(![...en0.shell, ...en0.body].some((s) => HEBREW.test(s) || ARABIC.test(s)), 'no Hebrew or Arabic on the English page to begin with');

await switchTo('he');
const he = await snap();
ok(he.lang === 'he' && he.dir === 'rtl', 'picking Hebrew sets lang=he and dir=rtl');
ok(he.shell.filter((s) => HEBREW.test(s)).length >= 5, 'the header, buttons and labels are actually Hebrew after the pick');
/* the brand lockup "EON by DATUM" is a literal in every language, and the picker shows a two-letter
   code, so both are removed before looking for a leftover English word */
const noBrand = (s) => s.replace(/EON\s*by\s*DATUM/g, ' ').replace(/\b[A-Z]{2}\b/g, ' ');
const heLatin = he.shell.filter((s) => /^[\x20-\x7E]+$/.test(s) && noBrand(s).replace(/[^A-Za-z]/g, '').length > 2 && !BRANDS.test(s));
ok(heLatin.length === 0, 'nothing is left in English while Hebrew is picked' + (heLatin.length ? ': ' + heLatin.slice(0, 6).map((s) => JSON.stringify(s)).join(', ') : ''));

await switchTo('ar');
const ar = await snap();
ok(ar.lang === 'ar' && ar.dir === 'rtl', 'picking Arabic sets lang=ar and dir=rtl');
ok(ar.shell.filter((s) => ARABIC.test(s)).length >= 5, 'the page is actually Arabic after the pick');
ok(![...ar.shell, ...ar.body].some((s) => HEBREW.test(s)), 'no Hebrew left over from the previous pick');

await switchTo('en');
const en1 = await snap();
ok(en1.lang === 'en' && en1.dir === 'ltr', 'switching back to English restores lang=en and dir=ltr');
const stale = [...en1.shell, ...en1.body].filter((s) => HEBREW.test(s) || ARABIC.test(s));
ok(stale.length === 0, 'nothing stayed in the previous language after switching back' + (stale.length ? ': ' + stale.slice(0, 6).map((s) => JSON.stringify(s)).join(', ') : ''));
const missing = en0.shell.filter((s) => !en1.shell.includes(s));
ok(missing.length === 0, 'every English string that was there at the start is there again' + (missing.length ? ': ' + missing.slice(0, 6).map((s) => JSON.stringify(s)).join(', ') : ''));

/* the choice has to survive a reload, so a returning user is not put back into the previous language */
await switchTo('he');
await page.reload({ waitUntil: 'networkidle2', timeout: 45000 });
await new Promise((r) => setTimeout(r, 1500));
const reloaded = await snap();
ok(reloaded.lang === 'he' && reloaded.shell.some((s) => HEBREW.test(s)), 'Hebrew survives a reload');
await switchTo('en');

/* The popup a signed-in person actually opens. Its labels live inside the account control, not in the
   page's own dictionaries, so it is the place a repaint path misses. The signed-in state comes from
   answering the account check with a test identity: no real account, no token that works anywhere. */
await page.setRequestInterception(true);
page.on('request', (r) => {
  if (r.url().includes('/api/auth/me')) {
    return r.respond({
      status: 200, contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' },
      body: JSON.stringify({ ok: true, email: 'qa@eon.test', hasPassword: true })
    });
  }
  return r.continue();
});
await page.evaluate(() => localStorage.setItem('aethon_token', 'qa-test-token'));
await page.reload({ waitUntil: 'networkidle2', timeout: 45000 });
await new Promise((r) => setTimeout(r, 1800));
const signedIn = await page.evaluate(() => { try { const u = window.AethonAuth.user(); return (u && u.email) || ''; } catch (e) { return ''; } });
ok(signedIn === 'qa@eon.test', 'the account check answers with the test identity, so the signed-in popup is reachable');

const popup = () => page.evaluate(() => {
  const d = document.querySelector('[role="dialog"], [aria-modal="true"]');
  if (!d) return null;
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  return { dir: d.getAttribute('dir') || '', text: clean(d.innerText), btns: [...d.querySelectorAll('button')].map((x) => clean(x.innerText)).filter(Boolean) };
});
const openPopup = async () => { await page.evaluate(() => window.AethonAuth.open()); await new Promise((r) => setTimeout(r, 900)); };
const closePopup = async () => {
  await page.evaluate(() => {
    const d = document.querySelector('[role="dialog"], [aria-modal="true"]');
    const x = d && [...d.querySelectorAll('button')].find((b) => /^[\u00d7\u2715x]$/i.test((b.innerText || '').trim()));
    if (x) x.click();
  });
  await new Promise((r) => setTimeout(r, 500));
};
/* the picker sits behind the popup's overlay, so drive it in the page rather than with the mouse */
const pickUnder = async (code) => {
  await page.evaluate(() => { const el = document.querySelector('#bL'); if (el) el.click(); });
  await new Promise((r) => setTimeout(r, 400));
  await page.evaluate((c) => { const el = [...document.querySelectorAll('[data-l]')].find((x) => x.getAttribute('data-l') === c); if (el) el.click(); }, code);
  await new Promise((r) => setTimeout(r, 1800));
};

await openPopup();
const p0 = await popup();
ok(!!p0 && /Sign out/.test(p0.text), 'the signed-in popup opens with its own English labels');

await pickUnder('he');
const p1 = await popup();
ok(!!p1 && HEBREW.test(p1.text), 'the open signed-in popup follows the picker into Hebrew without a reload');
ok(!!p1 && p1.dir === 'rtl', 'the signed-in popup flips to rtl with the page');
ok(!!p1 && !/Sign out|Your account|Signed in as/.test(p1.text), 'no English label is left in the Hebrew popup');

await pickUnder('ar');
const p2 = await popup();
ok(!!p2 && ARABIC.test(p2.text), 'the open signed-in popup follows the picker into Arabic');

await pickUnder('en');
const p3 = await popup();
ok(!!p3 && p3.dir === 'ltr' && p3.text === p0.text, 'switching back restores the signed-in popup exactly' + (p3 && p3.text !== p0.text ? ': ' + JSON.stringify(p3.text) : ''));

/* A value that is the English source again, only wrapped in bidi isolate marks, is not a translation.
   German is left to right, so bidi() adds nothing of its own: any isolate mark on the page came from a
   value that was accepted as a translation. Plant one for a nav label and re-render. */
await pickUnder('de');
await page.evaluate(() => {
  window.EONTR = window.EONTR || {};
  window.EONTR.de = window.EONTR.de || {};
  window.EONTR.de['Home'] = '\u2066Home\u2069';
  location.hash = '#/about';
});
await new Promise((r) => setTimeout(r, 900));
await page.evaluate(() => { location.hash = '#/'; });
/* wait for the nav to paint rather than guess a delay: a fixed wait made this check flake (one red
   run, one green run on the same build), and a check that fails for timing teaches people to ignore it */
await page.waitForFunction(() => /Home/.test(document.body.innerText), { timeout: 6000 }).catch(() => {});
const planted = await page.evaluate(() => ({
  text: document.body.innerText.replace(/\s+/g, ' ').trim().slice(0, 4000),
  marks: /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/.test(document.body.innerText)
}));
ok(!planted.marks, 'an English value wrapped in isolate marks is not taken as a translation' + (planted.marks ? ': the page carries the marks' : ''));
ok(/Home/.test(planted.text), 'the planted label falls back to the plain English string');
await page.evaluate(() => { try { delete window.EONTR.de['Home']; } catch (e) {} });
await pickUnder('en');
await pickUnder('en');

await closePopup();
await page.evaluate(() => { try { localStorage.removeItem('aethon_token'); } catch (e) {} });

await b.close();
if (fails) { console.error(`language switch: ${fails} check(s) failed`); process.exit(1); }
console.log('language switch: the picker repaints the whole page, leaves nothing behind, and the choice survives a reload');
