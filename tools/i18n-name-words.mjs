#!/usr/bin/env node
/* A UI label that a machine translator can turn into a person.
 *
 * "Mark read" went into the German pack as "Mark hat gelesen" - grammatical, means something, and
 * wrong, because Mark was read as a name. The sentence survived review precisely because it reads
 * like a sentence. This finds the same shape before a reader does: a key that contains an English word
 * which is also a common first name, whose translated value keeps that word verbatim while the rest of
 * the value is translated. A name that stays English inside a translated sentence is the tell.
 *
 *   node tools/i18n-name-words.mjs            # the hits
 *   node tools/i18n-name-words.mjs --json
 *
 * It does not judge whether the value is right; it lists the cells a person should read.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { localeCodes } from './i18n-locale-set.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dir = path.join(root, 'web/public/i18n');
const asJson = process.argv.includes('--json');

/* words that are both ordinary English UI vocabulary and common given names */
const NAMES = ['Mark', 'Will', 'May', 'Bill', 'Rose', 'Grace', 'Hope', 'Faith', 'Guy', 'Art', 'Dawn',
  'Pat', 'Rich', 'Frank', 'Penny', 'Sunny', 'Chase', 'Hunter', 'Dean', 'Wade', 'Miles', 'Cliff',
  'Ray', 'Jack', 'Sue', 'Bob', 'Tom', 'Nick', 'Peg', 'Gene', 'Chuck', 'Rusty', 'Sandy', 'Violet',
  'Iris', 'June', 'April', 'Autumn', 'Summer', 'Olive', 'Pearl', 'Ruby', 'Jade', 'Amber', 'Crystal'];
const NAME_RE = new Map(NAMES.map(n => [n, new RegExp('(^|[^A-Za-z])' + n + '($|[^A-Za-z])')]));

const load = (c) => { const w = {}; new Function('window', fs.readFileSync(path.join(dir, c + '.js'), 'utf8'))(w); return w.EONTR[c] || {}; };
const packs = Object.fromEntries(localeCodes(dir).map(c => [c, load(c)]));

const hits = [];
for (const [code, dict] of Object.entries(packs)) {
  if (code === 'ar') continue;                       /* hand-written, reviewed */
  for (const [key, value] of Object.entries(dict)) {
    if (typeof value !== 'string' || value === key) continue;
    for (const [name, re] of NAME_RE) {
      if (!re.test(key)) continue;
      /* the name has to survive verbatim in a value that is otherwise translated */
      if (!re.test(value)) continue;
      const translated = /[^\x00-\x7F]/.test(value) || value.toLowerCase() !== key.toLowerCase();
      if (!translated) continue;
      hits.push({ code, name, key, value });
    }
  }
}

if (asJson) { console.log(JSON.stringify(hits, null, 1)); }
else {
  console.log(`name-word scan: ${hits.length} cell(s) where an English name survives inside a translated value`);
  const byKey = {};
  for (const h of hits) (byKey[h.key] = byKey[h.key] || []).push(h.code + '="' + h.value + '"');
  for (const [k, v] of Object.entries(byKey)) console.log(`  ${JSON.stringify(k)}  ${v.slice(0, 6).join('  ')}`);
}
/* Exit 0: this is a review list, not a gate. The gate for a specific cell is a hand value and a re-run. */
