/* The language picker has to repaint everything, including markup that is not part of the view being
   redrawn. Another product shipped a picker that changed the dynamic strings and left the static markup
   in the previous language: the picker said English while the header still read in the old one.
   This drives the real picker on the built site and reads the rendered page, so a repaint path that
   misses a string fails here instead of in someone's hands.
   Needs Chrome and a served copy of web/public: pass the base URL, default is the production host. */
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
const heLatin = he.shell.filter((s) => /^[\x20-\x7E]+$/.test(s) && s.replace(/[^A-Za-z]/g, '').length > 2 && !BRANDS.test(s));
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

await b.close();
if (fails) { console.error(`language switch: ${fails} check(s) failed`); process.exit(1); }
console.log('language switch: the picker repaints the whole page, leaves nothing behind, and the choice survives a reload');
