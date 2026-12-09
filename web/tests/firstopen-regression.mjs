// First open: the one-screen rule means the first-run film dialog is retired. The opening screen
// (eon-open.js) is the only thing before the app on every launch, so firstOpen() must return before
// it builds anything, and the old per-device flag and its copy stay put for a future re-enable.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const dir = path.dirname(fileURLToPath(import.meta.url));
const pub = path.join(dir, '..', 'public');
const js = readFileSync(path.join(pub, 'eon.js'), 'utf8');
const html = readFileSync(path.join(pub, 'index.html'), 'utf8');
const open = readFileSync(path.join(pub, 'eon-open.js'), 'utf8');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

// 1. the film dialog never runs: firstOpen returns on its first line
ok(/function firstOpen\(\)\{\n  return;\/\* one opening screen only/.test(js), 'firstOpen returns immediately');
const body = js.slice(js.indexOf('function firstOpen(){'));
const beforeReturn = body.slice(0, body.indexOf('return;'));
ok(!/getElementById|appendChild|setItem/.test(beforeReturn), 'nothing is built before that return');
ok(!/firstOpen\(\)/.test(js.slice(js.indexOf('return;/* one opening screen'), js.indexOf('return;/* one opening screen') + 900)), 'the dialog does not call itself back');

// 2. the one screen is the opening screen, loaded once, self-starting
ok(/<script src="eon-open\.js\?v=[0-9a-f]{8}"><\/script>/.test(html), 'index.html loads the opening screen');
ok(!/data-mark/.test(html), 'index.html passes no mark path: the overlay draws the embedded mark');
ok(existsSync(path.join(pub, 'eon-mark.png')), 'the mark ships next to it');
ok(!/<script src="eon-splash/.test(html), 'the old film splash is not loaded');
ok(!existsSync(path.join(pub, 'eon-splash.js')), 'the old film splash is not shipped');

// 3. the retired dialog's per-device key is still a stable literal, so re-enabling it cannot double-fire
ok(js.includes("var FO='eon_open_v1';"), 'stable first-open key still present');
ok(!/var FO=[^;]*VER/.test(js), 'first-open key is not built from a version string');

// 4. the copy the dialog would use is intact and translated (it is the product intro, reused elsewhere)
ok(js.includes("'by DATUM'"), 'signature carries the parent company DATUM');
ok(!/L\('by DATUM'/.test(js), 'the lockup is never routed through translation');
/* the intro copy reads its Arabic from the pack now, so the assertion follows it there */
const arW = { EONTR: {} };
new Function('window', readFileSync(path.join(pub, 'i18n', 'ar.js'), 'utf8'))(arW);
ok(js.includes("L('Begin')") && arW.EONTR.ar['Begin'] === 'ابدأ', 'intro copy is asked in the bundle and answered in Arabic by the pack');
const i18nDir = path.join(pub, 'i18n');
const files = readdirSync(i18nDir).filter(f => f.endsWith('.js') && f !== 'index.js' && f !== 'provenance.js');
assert.ok(files.length >= 97, 'expected 97 translated language files');
ok(files.every(f => readFileSync(path.join(i18nDir, f), 'utf8').includes('"Begin":')), 'every language has "Begin"');
n++;
ok(html.includes('eon.js?v='), 'eon.js is cache-busted');

// 5. brand: DATUM everywhere visible, never translated, no AETHON left in strings
const brandBad = files.filter(f => /AETHON/.test(readFileSync(path.join(i18nDir, f), 'utf8')));
ok(brandBad.length === 0, 'no dictionary still names AETHON (found in: ' + brandBad.join(',') + ')');
const brandMissing = files.filter(f => !readFileSync(path.join(i18nDir, f), 'utf8').includes('DATUM'));
ok(brandMissing.length === 0, 'every dictionary carries DATUM (missing: ' + brandMissing.join(',') + ')');
ok(!/by AETHON|AETHON account|AETHON app/.test(js), 'no visible AETHON left in the app strings');

// 6. the opening screen is not a spinner and respects reduced motion
ok(/prefers-reduced-motion/.test(open), 'the opening screen honours reduced motion');
ok(!/spinner|\.spin/.test(open), 'no spinner in the opening screen');

console.log(`first-open regression: ${n} assertions passed`);
