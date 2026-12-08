/* A dictionary that is complete makes no difference if the app never asks the device what language it
   is in. The fault found on SENTRIX: the language variable started at 'en' and was only ever replaced
   by a stored choice, so a phone set to Arabic opened in English. Here the device decides when nothing
   is stored: exact tag first (ar-EG), then the base tag (ar), then English. A stored choice still wins,
   and direction is read off the same variable, never a separate flag. */
import { readFileSync } from 'node:fs';
const js = readFileSync(new URL('../public/eon.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const fails = [];
const at = js.indexOf('var lang=');
if (at < 0) fails.push('the language variable is gone');
/* The window has to cover the resolver as it stands, not the size it happened to be: adding the Chinese alias
   table pushed the device lookup past 1200 characters and this test reported the device as never read. */
const end = js.indexOf('})();', at);
const init = js.slice(at, end > at ? end : at + 4000);
if (/var lang=localStorage\.getItem\(LK\)\|\|'en'/.test(js)) fails.push('the language still starts at English and is only replaced by a stored choice');
if (!/navigator\.languages/.test(init) || !/navigator\.language\b/.test(init)) fails.push('the device language is never read');
if (!/split\('-'\)/.test(init)) fails.push('no base-tag fallback: ar-EG would not find ar');
if (!/getItem\(LK\)/.test(init)) fails.push('a stored choice no longer wins');
const storedFirst = init.indexOf('if(stored) return stored;');
const deviceAt = init.indexOf('navigator.languages');
if (storedFirst < 0) fails.push('the stored choice is not returned first');
else if (deviceAt >= 0 && storedFirst > deviceAt) fails.push('the device language is consulted before the stored choice');
if (!/EONLANGS|EONTR/.test(init)) fails.push('the language list is not consulted, so the match is a guess');
if (!/document\.documentElement\.dir=RTLS\.indexOf\(lang\)>=0\?'rtl':'ltr'/.test(js)) fails.push('direction is not derived from the language variable');
if (/EONLANGS\.js|i18n\/index\.js/.test(html) && html.indexOf('i18n/index.js') > html.indexOf('eon.js')) fails.push('eon.js loads before the language list it matches against');
if (fails.length) { fails.forEach(f => console.error(f)); process.exit(1); }
console.log('language: the device decides when nothing is stored, exact tag then base tag, stored choice wins, direction follows the same variable');
