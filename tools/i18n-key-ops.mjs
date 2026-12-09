#!/usr/bin/env node
/* Rename, delete and add keys in the packs without touching a single other byte.

   A pack is one line: `window.EONTR=window.EONTR||{};window.EONTR["xx"]={...}` and sometimes a trailing comment.
   Round-tripping the object through JSON would re-serialise every key and value in the file, so a mistake in the
   writer's spacing would rewrite all 600 rows and hide itself among them. This instead finds the exact span of
   each key token and each value token in the original text and replaces only the spans the operation names.
   Everything else in the file stays byte for byte what it was, which is also what makes the read-back check
   meaningful: every value the operation did not name must come back identical, and any that does not is a problem.

   node tools/i18n-key-ops.mjs --dir web/public/i18n --rename OLD=NEW --delete KEY --add KEY [--set ar:KEY=VALUE] [--check]

   --rename  a key renamed in place, keeping its position and its value
   --delete  a key removed with its value
   --add     a key appended to every pack, with the English key as its value (which is what those packs render
             today when the key is missing: the lookup falls back to the key itself)
   --set     locale:KEY=VALUE, one locale's value for a key that was added
   --check   report what would change and write nothing
*/
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : null; };
const all = (n) => { const out = []; args.forEach((a, i) => { if (a === '--' + n) out.push(args[i + 1]); }); return out; };
const dir = flag('dir') || path.join('web', 'public', 'i18n');
const check = args.includes('--check');
const renames = new Map(all('rename').map(s => { const i = s.indexOf('='); return i > 0 ? [s.slice(0, i), s.slice(i + 1)] : null; }).filter(Boolean));
const deletes = new Set(all('delete'));
const adds = all('add');
const sets = new Map(all('set').map(s => { const m = s.match(/^([^:]+):([^=]+)=(.*)$/s); return m ? [m[1] + '\u0000' + m[2], m[3]] : null; }).filter(Boolean));

/* the pack object: the last `window.EONTR["xx"]=` assignment, not the `||{}` initialiser before it */
const packObject = (text) => {
  const m = [...text.matchAll(/window\.EONTR\s*\[\s*"[^"]*"\s*\]\s*=\s*/g)].pop();
  if (!m) return null;
  const open = text.indexOf('{', m.index + m[0].length);
  if (open < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let j = open; j < text.length; j++) {
    const c = text[j];
    if (inStr) {
      if (esc) { esc = false; continue; }
      if (c === '\\') { esc = true; continue; }
      if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') { inStr = true; continue; }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return { open, close: j, body: text.slice(open, j + 1) };
  }
  return null;
};

/* every top-level member of the object as the span it occupies: [keyStart,keyEnd) and [valStart,valEnd) */
const members = (text, open, close) => {
  const out = [];
  let i = open + 1, depth = 0, inStr = false, esc = false, keyStart = -1, keyEnd = -1, valStart = -1, key = null;
  const readString = (at) => {
    let j = at + 1;
    while (j < close) {
      if (text[j] === '\\') { j += 2; continue; }
      if (text[j] === '"') return j + 1;
      j++;
    }
    return -1;
  };
  while (i < close) {
    const c = text[i];
    if (inStr) {
      if (esc) { esc = false; i++; continue; }
      if (c === '\\') { esc = true; i++; continue; }
      if (c === '"') inStr = false;
      i++; continue;
    }
    if (depth === 0) {
      if (c === '"') {                       // a key at the top level of the object
        const end = readString(i);
        if (end < 0) return null;
        let j = end;
        while (j < close && /\s/.test(text[j])) j++;
        if (text[j] === ':') {
          keyStart = i; keyEnd = end;
          key = JSON.parse(text.slice(i, end));
          j++;
          while (j < close && /\s/.test(text[j])) j++;
          valStart = j;
          /* walk to the end of this value */
          if (text[j] === '"') { const ve = readString(j); if (ve < 0) return null; out.push({ key, keyStart, keyEnd, valStart, valEnd: ve }); i = ve; continue; }
          let d2 = 0, k = j, inS = false, es2 = false;
          for (; k < close; k++) {
            const ch = text[k];
            if (inS) { if (es2) es2 = false; else if (ch === '\\') es2 = true; else if (ch === '"') inS = false; continue; }
            if (ch === '"') inS = true;
            else if (ch === '{' || ch === '[') d2++;
            else if (ch === '}' || ch === ']') { if (d2 === 0) break; d2--; }
            else if (ch === ',' && d2 === 0) break;
          }
          out.push({ key, keyStart, keyEnd, valStart, valEnd: k });
          i = k; continue;
        }
        i = end; continue;
      }
      if (c === ',' || /\s/.test(c)) { i++; continue; }
      i++; continue;
    }
    if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') depth--;
    i++;
  }
  return out;
};

let files = 0, renamed = 0, deleted = 0, added = 0, problems = [];
const names = fs.readdirSync(dir).filter(f => f.endsWith('.js') && f !== 'index.js' && f !== 'provenance.js').sort();
for (const f of names) {
  const loc = f.slice(0, -3);
  const p = path.join(dir, f);
  const text = fs.readFileSync(p, 'utf8');
  const pack = packObject(text);
  if (!pack) { problems.push(`${f}: could not find the pack object`); continue; }
  const mem = members(text, pack.open, pack.close);
  if (!mem || mem.length < 50) { problems.push(`${f}: parsed ${mem ? mem.length : 0} keys - wrong object, nothing written`); continue; }
  const before = {};
  for (const m of mem) before[m.key] = JSON.parse(text.slice(m.valStart, m.valEnd));

  /* edits are spans on the original text, applied from the end so earlier offsets stay valid */
  const edits = [];
  const seen = new Set();
  for (const m of mem) {
    if (deletes.has(m.key)) { deleted++; seen.add(m.key); edits.push({ start: m.keyStart, end: m.valEnd, drop: true, key: m.key }); continue; }
    const to = renames.get(m.key);
    if (to) {
      if (to in before) problems.push(`${f}: renaming ${m.key} to ${to} would collide with an existing key`);
      renamed++; seen.add(m.key);
      edits.push({ start: m.keyStart, end: m.keyEnd, text: JSON.stringify(to), key: m.key, to });
    }
  }
  const appended = [];
  for (const k of adds) {
    if (k in before) continue;
    const custom = sets.get(loc + '\u0000' + k);
    appended.push(JSON.stringify(k) + ': ' + JSON.stringify(custom === undefined ? k : custom));
    added++;
  }
  for (const [k, val] of sets) {
    const [l, kk] = k.split('\u0000');
    if (l !== loc || !(kk in before) || adds.includes(kk)) continue;
    const m = mem.find(x => x.key === kk);
    if (m) edits.push({ start: m.valStart, end: m.valEnd, text: JSON.stringify(val), key: kk, setValue: true });
  }

  /* remove the comma that went with a dropped member, so the object stays valid JSON */
  const drops = edits.filter(e => e.drop).sort((a, b) => a.start - b.start);
  for (const d of drops) {
    let j = d.end;
    while (j < pack.close && /\s/.test(text[j])) j++;
    if (text[j] === ',') { d.end = j + 1; while (d.end < pack.close && text[d.end] === ' ') d.end++; }
    else {                                   // last member: take the comma in front of it instead
      let k = d.start - 1;
      while (k > pack.open && /\s/.test(text[k])) k--;
      if (text[k] === ',') d.start = k;
    }
  }
  let out = text;
  for (const e of edits.sort((a, b) => b.start - a.start)) {
    out = out.slice(0, e.start) + (e.drop ? '' : e.text) + out.slice(e.end);
  }
  if (appended.length) {
    const pack2 = packObject(out);
    let insertAt = pack2.close;
    while (insertAt > pack2.open && /\s/.test(out[insertAt - 1])) insertAt--;
    out = out.slice(0, insertAt) + ', ' + appended.join(', ') + out.slice(insertAt);
  }

  /* read it back: it must parse, carry exactly the intended keys in order, and every value that was not named
     must be identical to what was there before */
  let got;
  try { got = JSON.parse(packObject(out).body); } catch (e) { problems.push(`${f}: result does not parse (${e.message})`); continue; }
  const want = [];
  for (const m of mem) {
    if (deletes.has(m.key)) continue;
    want.push(renames.get(m.key) || m.key);
  }
  for (const k of adds) if (!(k in before)) want.push(k);
  if (Object.keys(got).join('\u0000') !== want.join('\u0000')) {
    problems.push(`${f}: key order or set is wrong (${Object.keys(got).length} keys vs ${want.length} wanted)`);
    continue;
  }
  const lost = [];
  for (const m of mem) {
    if (deletes.has(m.key)) continue;
    const to = renames.get(m.key) || m.key;
    const setEdit = edits.find(e => e.setValue && e.key === to);
    const expect = setEdit ? JSON.parse(setEdit.text) : before[m.key];
    if (got[to] !== expect) lost.push(m.key);
  }
  if (lost.length) { problems.push(`${f}: ${lost.length} value(s) came back changed: ${lost.slice(0, 3).join(', ')}`); continue; }

  files++;
  if (!check) fs.writeFileSync(p, out);
}

console.log(`${check ? 'would touch' : 'touched'} ${files} pack(s): ${renamed} key rename(s), ${deleted} deletion(s), ${added} addition(s)`);
if (problems.length) { console.error('\nproblems:'); for (const p of problems) console.error('  ' + p); process.exit(1); }
