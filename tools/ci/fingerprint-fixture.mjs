#!/usr/bin/env node
/* The fingerprint must name the bytes, including the ones that are not text.
 *
 * contentFingerprint is eon's build id. Until 14 December 2026 it ran every file through
 * data.toString('utf8') and back - blankedForHash decoded each file, not only the one carrying a literal -
 * so every byte that is not valid UTF-8 became U+FFFD before it was hashed. Two different binaries could
 * therefore hash to the same id: the id stopped naming those bytes, which is the one thing a content id is
 * for. On eon's own tree that was 481,310 bytes of PNG and MP4 collapsing to replacement characters.
 *
 * This fixture is the proof, and it is written so that it fails on the old code rather than only passing on
 * the new one:
 *
 *   binary pair   two files identical except in bytes that are invalid UTF-8. They must hash differently.
 *                 On the old rule they hash the same, and this prints the two identical ids as the evidence.
 *   text pair     two files differing in ASCII. They must hash differently on both rules - this is the
 *                 control, so a fixture that passed by hashing everything differently is caught.
 *   id literal    two eon.js files differing only in var VER='...'. They must hash the SAME, because the
 *                 literal is blanked: writing the id must not move the id.
 *
 *   node tools/ci/fingerprint-fixture.mjs
 */
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { contentFingerprint } from '../sync-builds.mjs';

let failed = 0;
const check = (name, got, want) => {
  const ok = got === want;
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}: ${got}${ok ? '' : ` (expected ${want})`}`);
};

function tree(files) {
  const d = mkdtempSync(join(tmpdir(), 'eon-fp-'));
  for (const [name, bytes] of Object.entries(files)) writeFileSync(join(d, name), bytes);
  return d;
}

/* Two PNG-ish blobs whose only difference is 0xff vs 0xfe. Neither byte is ever valid in UTF-8, and both
   decode to U+FFFD, so a decode-and-re-encode step erases the difference entirely. */
const A = Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), Buffer.from([0xff, 0x00, 0x41])]);
const B = Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), Buffer.from([0xfe, 0x00, 0x41])]);
const da = tree({ 'arc.png': A });
const db = tree({ 'arc.png': B });
const fa = contentFingerprint(da);
const fb = contentFingerprint(db);
console.log(`      the two binaries: ${fa} and ${fb}`);
check('two binaries differing in non-UTF-8 bytes hash differently', fa === fb ? 'same id' : 'different ids', 'different ids');

/* The control: ASCII differences must move the id under any rule, or the fixture above could pass for the
   wrong reason. */
const dc = tree({ 'eon.js': Buffer.from("var x = 'one';\n") });
const dd = tree({ 'eon.js': Buffer.from("var x = 'two';\n") });
check('two text files differing in ASCII hash differently',
      contentFingerprint(dc) === contentFingerprint(dd) ? 'same id' : 'different ids', 'different ids');

/* And the id literal is blanked: writing the id must not move it. */
const de = tree({ 'eon.js': Buffer.from("var VER='11111111';\nvar x=1;\n") });
const df = tree({ 'eon.js': Buffer.from("var VER='22222222';\nvar x=1;\n") });
check('the id literal is blanked, so writing it does not move the id',
      contentFingerprint(de) === contentFingerprint(df) ? 'same id' : 'different ids', 'same id');

for (const d of [da, db, dc, dd, de, df]) rmSync(d, { recursive: true, force: true });

if (failed) {
  console.log(`\nFAIL: ${failed} case(s). The fingerprint does not name the bytes it claims to.`);
  process.exit(1);
}
console.log('\nPASS: the fingerprint names the bytes, text and binary alike, and blanking still holds.');
