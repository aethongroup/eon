#!/usr/bin/env node
/* What counts as a locale, decided in one place.
 *
 * Everything that enumerates i18n/ used to list the directory and skip index.js by name, so the day
 * i18n/provenance.js appeared it became a 97th language in the audit, a pack in the census, a file the
 * token test tried to parse, and an undeclared locale in three web tests. The fix is not another name in
 * another skip list: a locale is a file whose own bytes are a dictionary assignment for its own code.
 *
 *   window.EONTR=window.EONTR||{};window.EONTR["de"]={"Language": "Sprache", ...};
 *
 * A declaration, an index or an asset that happens to live in the same directory cannot match that shape,
 * and a pack that stops matching it is a defect rather than a silently skipped file.
 */
import fs from 'node:fs';
import path from 'node:path';

const SHAPE = /^window\.EONTR\s*=\s*window\.EONTR\s*\|\|\s*\{\}\s*;\s*window\.EONTR\["([^"]+)"\]\s*=\s*\{/;

/* the locale code a file declares, or null when the file is not a pack */
export function localeCodeOf(file) {
  let head = '';
  try {
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(400);
    const n = fs.readSync(fd, buf, 0, 400, 0);
    fs.closeSync(fd);
    head = buf.slice(0, n).toString('utf8');
  } catch (e) { return null; }
  const m = head.match(SHAPE);
  return m ? m[1] : null;
}

/* every pack in a directory, as { code, file }, sorted by code. A file that ends in .js and does not
   declare a pack is returned in `skipped` so a caller can say what it ignored instead of dropping it. */
export function localeSet(dir) {
  const packs = [], skipped = [];
  for (const f of fs.readdirSync(dir).filter(n => n.endsWith('.js')).sort()) {
    const file = path.join(dir, f);
    const code = localeCodeOf(file);
    if (code) packs.push({ code, file }); else skipped.push(f);
  }
  packs.sort((a, b) => a.code.localeCompare(b.code));
  return { packs, skipped };
}

export function localeCodes(dir) { return localeSet(dir).packs.map(p => p.code); }

/* Run directly: print the decision for a directory, so a disagreement between tools is visible. */
if (process.argv[1] && process.argv[1].endsWith('i18n-locale-set.mjs')) {
  const dir = process.argv[2] || path.join(path.dirname(path.dirname(new URL(import.meta.url).pathname)), 'web/public/i18n');
  const { packs, skipped } = localeSet(dir);
  console.log(`${packs.length} locale(s) in ${dir}`);
  console.log('not a locale: ' + (skipped.join(', ') || '(none)'));
}
