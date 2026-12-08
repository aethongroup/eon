/* Status pills must go through the dictionary. The dictionaries already carry the enum keys
   (ACTIVE, PAUSED, PENDING, ACCEPTED ...), so printing the raw value is untranslated copy in every
   language, English included. */
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../public/eon.js', import.meta.url), 'utf8');
const fails = [];
if (/'<span class="pill">'\+esc\(x\.status\)\+/.test(src)) fails.push('a pill prints x.status raw');
if (/'<span class="pill">'\+p\.status\+/.test(src)) fails.push('a pill prints p.status raw');
if (/esc\(m\.direction==='OUTBOUND'\?\(m\.delivery_status\|\|'QUEUED'\):m\.direction\)/.test(src)) fails.push('a delivery pill prints raw');
if (!/function stPill\(s\)\{return '<span class="pill s-'\+s\+'">'\+stT\(s\)/.test(src)) fails.push('stPill no longer routes through stT()');
if (fails.length) { fails.forEach(f => console.error(f)); process.exit(1); }
console.log('status pills: every pill text goes through the dictionary');
