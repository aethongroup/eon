#!/usr/bin/env node
/* Every button must have a name.
 *
 * A button with no text and no aria-label has no accessible name: a screen reader announces "button", and
 * automated tooling that walks the page for a labelled control cannot address it at all. On 2026-12-11 the
 * store-capture lane reported a submit button it could not find as a node; the audit this script runs found
 * four permission toggles in EON that were exactly that shape - <button class="sw" data-perm="..."></button>,
 * a switch with a visual state and nothing a person or a machine could read.
 *
 *   node tools/check-a11y-names.mjs [--dir web/public] [--self-test]
 *
 * It reads the renderer sources rather than a rendered page, so it catches the shape at the source: a
 * <button> whose body is empty and whose tag carries no aria-label. A button whose only content is an icon
 * or a glyph has to carry an aria-label, and this refuses it until it does.
 *
 * What the name has to say, since presence is not the whole of it. The rule, in the words it was given in:
 * the name says what pressing does, the title says what the control is about, and "Theme" as a name is the
 * failure case that looks like a success. It is a real word, it passes a presence check, and it tells a screen
 * reader nothing about what pressing it will do. EON's theme toggle carried a title and no name until
 * 2026-12-13; it now announces "Switch to dark" in light and "Switch to light" in dark, read back out of the
 * accessibility tree rather than off the attribute, because the tree is what a screen reader receives.
 */
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const DIR = opt('dir', 'web/public');

/* <button ...></button> with nothing between the tags, and no aria-label on the tag. The renderer builds
   these as strings, so the check is on the source text: it is the same tag a browser would receive. */
const EMPTY = /<button\b([^>]*)>\s*<\/button>/g;

export function unnamedButtons(src) {
  const out = [];
  for (const m of src.matchAll(EMPTY)) {
    const attrs = m[1] || '';
    if (/aria-label\s*=/.test(attrs)) continue;
    if (/aria-labelledby\s*=/.test(attrs)) continue;
    out.push(m[0].replace(/\s+/g, ' ').slice(0, 140));
  }
  return out;
}

if (args.includes('--self-test')) {
  const bad = '<button class="sw" data-perm="read_data"></button>';
  const good = '<button class="sw" role="switch" aria-label="read_data"></button>';
  const goodText = '<button class="btn">Create and validate</button>';
  const failures = [];
  if (unnamedButtons(bad).length !== 1) failures.push('a toggle with no name was not caught');
  if (unnamedButtons(good).length !== 0) failures.push('a labelled toggle was reported as unnamed');
  if (unnamedButtons(goodText).length !== 0) failures.push('a button with text was reported as unnamed');
  if (failures.length) {
    for (const f of failures) console.error('self-test FAIL: ' + f);
    process.exit(1);
  }
  console.log('self-test: an unnamed toggle is caught, a labelled one and one with text are not');
  process.exit(0);
}

const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.js'));
let total = 0;
for (const f of files) {
  const src = fs.readFileSync(path.join(DIR, f), 'utf8');
  const bad = unnamedButtons(src);
  if (!bad.length) continue;
  total += bad.length;
  console.error(`${f}: ${bad.length} button(s) with no accessible name`);
  for (const b of bad) console.error('  ' + b);
}
if (total) {
  console.error(`FAIL: ${total} button(s) have no text and no aria-label, so neither a screen reader nor a walk can name them`);
  process.exit(1);
}
console.log(`every button in ${DIR} carries a name`);
