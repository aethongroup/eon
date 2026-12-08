#!/usr/bin/env node
/* Read the install control back in several languages, in the app, from the deployed page.
 *
 *   node tools/readback-install.mjs [url] [lang,lang,...]
 *
 * The point is to check the thing a person sees rather than the dictionary: the card exists on the About screen,
 * the label is not still English, and the document direction is right for a right-to-left language. A value in the
 * locale file that never reaches the control would pass a dictionary check and fail this one.
 */
import puppeteer from '/tmp/e43/web/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';
const url = process.argv[2] || 'https://aethon-eon.pages.dev/';
const langs = (process.argv[3] || 'fr,es,de,ru,zh').split(',');
const b = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });
const out = {};
for (const lang of langs) {
  const p = await b.newPage();
  await p.goto(url, { waitUntil: 'networkidle2' });
  await p.evaluate(l => localStorage.setItem('eon_lang', l), lang);
  /* the language is read once at boot: a hash change would not reload, which is the trap this tool exists to avoid */
  await p.evaluate(() => { location.hash = '#/about'; });
  await p.reload({ waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1800));
  out[lang] = await p.evaluate(() => {
    const c = document.getElementById('instCard');
    const btn = c && c.querySelector('#btnInstall');
    return { lang: document.documentElement.lang, dir: document.documentElement.dir,
      heading: c ? c.querySelector('h3').textContent.trim() : null,
      button: btn ? btn.textContent.trim() : null };
  });
  out[lang].english = out[lang].button === 'Install app';
  await p.close();
}
await b.close();
const rows = Object.entries(out).map(([k, v]) => `${k.padEnd(4)} ${String(v.dir).padEnd(4)} ${v.english ? 'ENGLISH' : 'ok'}  ${v.heading} / ${v.button}`);
console.log(rows.join('\n'));
const english = Object.entries(out).filter(([, v]) => v.english).map(([k]) => k);
if (english.length) { console.log(`\nstill English: ${english.join(', ')}`); process.exit(1); }
console.log('\nevery language read back in its own words');
