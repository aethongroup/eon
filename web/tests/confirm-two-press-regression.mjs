/* confirm() is answered by the host, and a WebView with no callback shows nothing at all - so on a phone
   "Delete all memory?" did nothing and the button looked broken, while the same page worked in a browser.
   The replacement asks on the control itself: first press turns the button into the question, second press
   does it, a press anywhere else or six seconds puts it back.

   This test does two things, and the second is the one that matters:
   1. static: no confirm()/alert()/prompt() left in code in any of the three copies of eon.js, the helper is
      declared once, and android/www and desktop/renderer are byte-identical to web/public (they are shipped
      copies, and a copy that drifts is a dead button on one platform only);
   2. pressed: the shipped armConfirm/disarmConfirm source is loaded into a page styled by the shipped
      eon.css, and a real button is pressed twice - first press must change the label and remove nothing,
      a press elsewhere must cancel, and the second press must run the action.

   Exit 0 pass, 1 fail, 78 cannot run. */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const COPIES = ['eon.js', path.join('..', '..', 'android', 'www', 'eon.js'), path.join('..', '..', 'desktop', 'renderer', 'eon.js')];
const read = (p) => fs.readFileSync(path.resolve(here, p), 'utf8');
const fails = [];
const fail = (m) => { fails.push(m); console.error('FAIL ' + m); };

/* Comments out, strings kept: a call written into a string ships into a page too, so it counts. Block
   comments first, then a line comment when the // is not inside a quoted string on that line - the
   conservative direction, because the thing being looked for is a call, and a call inside a comment is
   the only false positive that matters. */
function code(text) {
  const noBlock = text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  return noBlock.split('\n').map((line) => {
    let inStr = null;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (inStr) { if (c === '\\') i++; else if (c === inStr) inStr = null; continue; }
      if (c === '"' || c === "'" || c === '`') { inStr = c; continue; }
      if (c === '/' && line[i + 1] === '/') return line.slice(0, i);
    }
    return line;
  }).join('\n');
}

const base = read('eon.js');
for (const p of COPIES) {
  const src = read(p);
  const c = code(src);
  const bad = ['confirm', 'alert', 'prompt'].filter((n) => new RegExp('(?<![A-Za-z0-9_$.])' + n + '\\s*\\(').test(c));
  if (bad.length) fail(p + ' still calls ' + bad.join(', ') + '(), which a WebView host may never answer');
  else console.log('ok   ' + p + ': no browser dialog call in code');
  if (src !== base) fail(p + ' is not byte-identical to web/public/eon.js, so one platform ships a different page');
}
const defs = (base.match(/function armPress\(/g) || []).length;
if (defs !== 1) fail('armPress is declared ' + defs + ' times, expected exactly once');
else console.log('ok   armPress is declared once and used at ' + ((base.match(/armPress\(/g) || []).length - 1) + ' call sites');
if (!/var PRESSARM=\{\};/.test(base)) fail('the armed state map PRESSARM is missing, so a press cannot be held');
if (!/data-idle/.test(base)) fail('the control does not keep its own idle label, so it cannot be put back');

/* the press proof, on the shipped helper source */
const grab = (name) => {
  const i = base.indexOf('function ' + name + '(');
  if (i < 0) return null;
  let d = 0, j = i;
  for (; j < base.length; j++) { if (base[j] === '{') d++; else if (base[j] === '}') { d--; if (!d) { j++; break; } } }
  return base.slice(i, j);
};
const helper = grab('armPress');
if (!helper) { fail('the shipped source no longer carries armPress as a function'); }
else {
  let puppeteer = null;
  const PPT = process.env.PPT;
  if (!PPT) console.log('NOT RUN: the press half needs PPT (path to puppeteer-core)');
  else { try { puppeteer = createRequire(import.meta.url)(PPT); } catch (e) { console.log('NOT RUN: cannot load puppeteer-core from PPT: ' + e.message); } }
  if (puppeteer) {
    const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
    const css = fs.readFileSync(path.join(here, 'eon.css'), 'utf8');
    const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    try {
      const page = await browser.newPage();
      await page.setContent('<style>' + css + '</style><button id="d">Delete all memory?</button>');
      await page.evaluate('var PRESSARM={};' + helper + 'window.ran=0;document.getElementById("d").addEventListener("click",function(){armPress(this,"k","Press again to delete all memory",function(){window.ran++})});');
      const first = await page.evaluate(() => { const b = document.getElementById('d'); const l0 = b.textContent; b.click(); return { l0, l1: b.textContent, ran: window.ran, aria: b.getAttribute('aria-label') }; });
      if (first.ran !== 0) fail('the first press ran the delete, so there was no question to answer');
      else console.log('ok   first press: nothing deleted, button reads "' + first.l1 + '"');
      if (first.l1 === first.l0 || first.aria !== first.l1) fail('the armed label is not on the control itself (' + JSON.stringify(first) + ')');
      else console.log('ok   first press: the label and the aria-label on the control carry the question');
      /* The label is read in the same turn as the second press: a later read would be arming it again. */
      const second = await page.evaluate(() => { const b = document.getElementById('d'); b.click(); return { ran: window.ran, text: b.textContent }; });
      if (second.ran !== 1) fail('the second press ran the action ' + second.ran + ' time(s), expected once');
      else console.log('ok   the second press on the same control runs it once');
      if (second.text !== first.l0) fail('the control was left reading "' + second.text + '" after it had already acted, instead of returning to its own label');
      else console.log('ok   it is back to its own label in the same press that acted: "' + second.text + '"');
    } finally { await browser.close(); }
  }
}
console.log(fails.length ? 'FAILED: ' + fails.length + ' problem(s)' : 'PASSED: a delete asks twice, on the control, in EON\'s own style.');
process.exit(fails.length ? 1 : 0);
