/* Status pills must go through the dictionary. The dictionaries already carry the enum keys
   (ACTIVE, PAUSED, PENDING, ACCEPTED ...), so printing the raw value is untranslated copy in every
   language, English included. */
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../public/eon.js', import.meta.url), 'utf8');
const fails = [];
if (/'<span class="pill">'\+esc\(x\.status\)\+/.test(src)) fails.push('a pill prints x.status raw');
if (/'<span class="pill">'\+p\.status\+/.test(src)) fails.push('a pill prints p.status raw');
if (/esc\(m\.direction==='OUTBOUND'\?\(m\.delivery_status\|\|'QUEUED'\):m\.direction\)/.test(src)) fails.push('a delivery pill prints raw');
/* Since 1.12.11 a lifecycle value is data and its label is a key: stPill draws the text through stT(stateKey(s)),
   so STATEKEY names each state's own key once. The rule used to demand stT(s), which is the old shape and would
   reject the one routing that is right; it now accepts either, and still rejects a pill that bypasses stT(). */
const pillRoute = /function stPill\(s\)\{return '<span class="pill s-'\+s\+'">'\+stT\((?:stateKey\(s\)|s)\)/;
if (!pillRoute.test(src)) fails.push('stPill no longer routes through stT()');
/* control: a pill that prints the raw value must be rejected by the same rule */
if (pillRoute.test(src.replace(/stT\(stateKey\(s\)\)/, 's'))) fails.push('the raw-pill control was accepted');
if (fails.length) { fails.forEach(f => console.error(f)); process.exit(1); }
console.log('status pills: every pill text goes through the dictionary');
