/* Arabic counts a noun four ways and the noun changes shape for each: one, two, three to ten, and eleven and up.
 * The forms live in the pack, pipe-separated in one value, and cnt() picks the right one. This checks the four
 * cases on the real pack and the real functions, and it plants a control - the same call against a pack with one
 * form must come back as the plain "n noun" fallback, so a build where the forms were silently dropped fails here
 * instead of passing with English-shaped Arabic.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const src = fs.readFileSync(path.join(root, 'web', 'public', 'eon.js'), 'utf8');
const packOf = (file) => { const w = { EONTR: {} }; new Function('window', fs.readFileSync(path.join(root, 'web', 'public', 'i18n', file), 'utf8'))(w); return w.EONTR[file.replace(/\.js$/, '')]; };
const grab = (name) => { const i = src.indexOf('function ' + name + '('); let d = 0; const j = src.indexOf('{', i); for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}') { d--; if (!d) return src.slice(i, k + 1); } } throw new Error('no function ' + name); };
const rules = src.split('\n').find((l) => l.startsWith('var ATRULES='));
const build = (pack) => new Function('L', 'T', rules + '\n' + grab('arForm') + '\n' + grab('cnt') + '\n' + grab('AT') + '\nreturn { cnt, AT };')((k) => pack[k] || k, (k) => pack[k] || k);

const ar = packOf('ar.js');
const { cnt, AT } = build(ar);
const fails = [];
const eq = (got, want, what) => { if (got !== want) fails.push(`${what}: got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`); };

eq(cnt(1, 'members'), 'عضو واحد', 'one member takes the singular');
eq(cnt(2, 'members'), 'عضوان', 'two members takes the dual');
eq(cnt(3, 'members'), '3 أعضاء', 'three members takes the plural');
eq(cnt(10, 'members'), '10 أعضاء', 'ten members takes the plural');
eq(cnt(11, 'members'), '11 عضواً', 'eleven members takes the accusative singular');
eq(cnt(25, 'members'), '25 عضواً', 'twenty-five members takes the accusative singular');

const squad2 = AT('squad "Alpha" created with 2 members');
if (!squad2.includes('عضوان')) fails.push(`the squad line for two members did not use the dual: ${JSON.stringify(squad2)}`);
if (squad2.includes('{n')) fails.push(`the squad line kept a placeholder: ${JSON.stringify(squad2)}`);
if (!AT('created').includes('أُنشئ')) fails.push('a rule that carries no count stopped working');
eq(AT('nothing matches this'), 'nothing matches this', 'a line no rule matches passes through unchanged');

/* planted: the same call against a pack that carries one form must fall back, which is what a dropped plural
   looks like from the outside. If this ever returns the dual, the check above proves nothing. */
const flat = build({ ...ar, members: 'أعضاء' });
eq(flat.cnt(2, 'members'), '2 أعضاء', 'a pack with one form falls back to "n noun" (planted control)');

if (fails.length) { fails.forEach((f) => console.error('FAIL ' + f)); process.exit(1); }
console.log('arabic plurals: one, two, three to ten and eleven and up each take their own form, and a pack with one form still falls back');
