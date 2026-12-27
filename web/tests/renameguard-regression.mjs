// Rename guard: a brand sweep must change visible copy only.
// Plumbing (code identifiers, globals, storage keys, file names, protocol constants, hosts)
// keeps its old spelling, and the wiring that makes the splash and the sign-in panel work
// is asserted here so a stray find-and-replace fails the build instead of shipping a dead button.
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
const pub = path.join(dir, '..', 'public');
const read = f => readFileSync(path.join(pub, f), 'utf8');
const js = read('eon.js');
const html = read('index.html');
const open = read('eon-open.js');
const crypto = read('federation-crypto.js');
const manifest = read('manifest.webmanifest');
const css = read('eon.css');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

// 1. every local asset the page loads exists on disk (a renamed file name would break the page silently)
const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1]).filter(u => !/^https?:|^data:|^\//.test(u));
const missing = refs.filter(u => !existsSync(path.join(pub, u.split('?')[0])));
ok(missing.length === 0, 'every local asset exists: missing ' + missing.join(', '));

// 2. sign-in plumbing: the global is defined once and referenced by the app
ok((js.match(/AethonAuth/g) || []).length >= 5, 'app still calls AethonAuth');
ok(!/window\.DATUMAuth/.test(js), 'no renamed copy of the sign-in global');

// 3. launch plumbing: the opening screen keeps its style key, and nothing was renamed under it
ok(/window\.EONOpen\s*=/.test(open), 'the opening screen defines window.EONOpen');
ok(open.includes("eon.open.style"), 'the opening style key keeps its spelling');
ok(js.includes("window.EONSplash"), 'the retired film dialog still reads its own global, so a rename sweep cannot silently rewire it');
ok(!/DATUMOpen|datum\.open\.style/.test(js + open), 'no renamed copy of the opening global or key');

// 4. stored keys keep their spelling, so no device loses its state on an update
for (const k of ["'eon_v1'", "'eon_lastbk'", "'eon_open_v1'", "'eon_open_film'", "'eon_ota_dismiss'", "'eon_lang'"]) {
  ok(js.includes(k), 'storage key kept: ' + k);
}

// 5. protocol and crypto constants keep their spelling, or signatures and stored entities break
ok(js.includes('AETHON-FED/0.3'), 'federation protocol version unchanged');
ok(js.includes("species:'AETHON_EON'"), 'entity species unchanged');
ok(js.includes('window.AETHONE2E'), 'app still uses the crypto module global');
ok(crypto.includes("'AETHON-EON-E2E/0.1'") && crypto.includes('root.AETHONE2E'), 'crypto module unchanged');

// 6. the sweep touched copy, never an identifier: DATUM may not be glued to code characters.
//    Two narrow corrections, decided by main on 9 Dec 2026, after this check went red on a file that
//    was right:
//      - comments are not identifiers. Three of its four hits were one documentation block in
//        datum-oauth.v1.js, and a guard that fails on prose teaches people to delete prose.
//      - a name that deliberately migrated is listed here, with the reason and the day, instead of a
//        blanket rule that forbids what the module legitimately defines. A name in this list was
//        decided; a name that is not in it is an accident. The list is short enough to read whenever
//        the next rename is reviewed, which is the point of it.
const ALLOWED = {
  DATUM_OAUTH: 'the shared OAuth client global, defined by datum-oauth.v1.js and called by the auth page; renamed from AETHON_OAUTH, decided 9 Dec 2026'
};
const stripComments = (f, s) => f.endsWith('.html')
  ? s.replace(/<!--[\s\S]*?-->/g, '')
  : s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
const files = readdirSync(pub).filter(f => /\.(js|html|webmanifest)$/.test(f));
const glued = [];
for (const f of files) {
  if (f === 'renameguard-regression.mjs') continue;
  const s = stripComments(f, read(f));
  for (const tok of s.match(/[A-Za-z0-9_$][A-Za-z0-9_$-]*DATUM[A-Za-z0-9_$-]*|DATUM[A-Za-z0-9_$-]*/g) || []) {
    if (tok === 'DATUM' || ALLOWED[tok]) continue;
    glued.push(f + ':' + tok);
  }
}
ok(glued.length === 0, 'DATUM never appears inside an identifier or key: ' + glued.slice(0, 5).join(', '));
const parentAssets = ['datum-mark-mono-light.svg', 'datum-mark-mono-dark.svg'];
/* The same rule for file names: a decided name is listed with its reason, an accident is not. */
const ALLOWED_FILES = {
  'datum-oauth.v1.js': 'the shared OAuth client module, served at /datum-oauth.v1.js and loaded by the auth page; its name is the module, not the product'
};
const datumNames = readdirSync(pub, { recursive: true }).filter(f => /datum/i.test(String(f))
  && !parentAssets.includes(String(f)) && !ALLOWED_FILES[String(f)]);
ok(datumNames.length === 0, 'no file was renamed to DATUM: ' + datumNames.join(', '));
for (const a of parentAssets) ok(existsSync(path.join(pub, a)), 'parent mark asset present: ' + a);
ok((js.match(/class="dmk"/g) || []).length >= 2, 'the parent mark sits with the DATUM credit on both surfaces');
ok(/background:url\(datum-mark-mono-light\.svg\)/.test(css), 'the parent mark is a bundled asset, not a remote fetch');
// Two hosts carry the datum spelling by design: the legal site (datum-legal.pages.dev, linked from
// the footer) and the account backend (datumhq.pages.dev, because the old host 301s /api/auth/*).
// Exactly those two are allowed; a sweep that rewrites any other datum
// host still fails here.
const LEGAL_HOST = 'datum-legal.pages.dev', AUTH_HOST = 'datumhq.pages.dev';
const plumbing = (js + html + manifest).split(LEGAL_HOST).join('').split(AUTH_HOST).join('');
// The guard is about hosts, not about the letters d-a-t-u-m: the account backend's own script is
// served at /datum-account.js, and a substring test would fail on that path while proving nothing.
const plumbingHosts = [...plumbing.matchAll(/https?:\/\/([^\/\s'"]+)/gi)].map(m => m[1]);
const otherDatumHosts = plumbingHosts.filter(h => /datum/i.test(h));
ok(otherDatumHosts.length === 0, 'no domain was renamed: ' + otherDatumHosts.slice(0, 5).join(', '));
ok(html.includes(AUTH_HOST + '/datum-account.js'), 'the account script is loaded from the one allowed backend host');
// The footer is the only place the legal host belongs, and it carries exactly two pages: privacy and terms.
// Any other use of that host - a third page, an API call, a redirect target - fails here.
// The legal row is filled by the shared account script, so EON's own source must not carry that host at all:
// one slot with the product slug is the whole contract, and a hard-coded URL here is how a page ends up
// drawing both languages at once.
const legalUrls = (js.match(/https:\/\/datum-legal\.pages\.dev[^"'\s]*/g) || []);
ok(legalUrls.length === 0, 'EON does not hard-code the legal host: ' + legalUrls.join(', '));
ok(!/data-datum-legal/.test(js), 'no legal row is drawn in the app: the slot the shared script fills is gone (his rule, 2026-12-12)');

// 7. no user-visible AETHON survives: only the plumbing tokens above may contain it
let stripped = js;
for (const t of ['AETHON-FED/0.3', 'AETHON-EON-E2E/0.1', 'AETHONE2E', 'AETHON_EON']) stripped = stripped.split(t).join('');
ok(!/AETHON/.test(stripped), 'no visible AETHON left in the app strings');

// 8. and the visible copy really does name DATUM
ok((js.match(/by DATUM/g) || []).length >= 2, 'brand lockup reads by DATUM');
ok(html.includes('EON by DATUM'), 'page description reads EON by DATUM');
ok(manifest.includes('By DATUM'), 'manifest description names DATUM');

console.log(`rename guard: ${n} assertions passed`);
