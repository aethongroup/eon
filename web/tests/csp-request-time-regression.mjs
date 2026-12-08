// The CSP for an HTML document is derived from the body being served, at request time.
//
// A typed sha256 in a header file passes today and dies on the next copy edit: the page still
// paints and none of its inline script runs. This test holds the derivation, and proves it is a
// derivation by editing a visible string and watching the header change with it.
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, '..');
const { inlineScripts, cspFor } = await import(join(web, 'functions/_csp.js'));

let checks = 0;
function ok(cond, msg) {
  checks++;
  if (!cond) {
    console.error('FAIL csp-request-time-regression.mjs\n' + msg);
    process.exit(1);
  }
}

// Independent of the module: find inline script bodies straight from the bytes.
function inlineBodies(html) {
  const bodies = [];
  const parts = html.split(/<script/i).slice(1);
  for (const part of parts) {
    const close = part.search(/<\/script>/i);
    if (close < 0) continue;
    const head = part.slice(0, part.indexOf('>') + 1);
    if (/\bsrc\s*=/i.test(head)) continue;
    const body = part.slice(part.indexOf('>') + 1, close);
    if (body.trim()) bodies.push(body);
  }
  return bodies;
}
const hashOf = (s) => createHash('sha256').update(s, 'utf8').digest('base64');

const html = readFileSync(join(web, 'public/index.html'), 'utf8');
const bodies = inlineBodies(html);
ok(bodies.length >= 2, `index.html should have at least two inline scripts, found ${bodies.length}`);

const csp = await cspFor(html);
const scriptSrc = (csp.match(/script-src ([^;]+)/) || [, ''])[1];

// 1. Every inline script of the body is hashed in the header, and the hash is the body's own.
for (const body of bodies) {
  const want = "'sha256-" + hashOf(body) + "'";
  ok(scriptSrc.includes(want), `the CSP is missing the hash of an inline script in the served body (${want})`);
}

// 2. Nothing in the header is a hash of something that is not in the body.
const inHeader = [...csp.matchAll(/'sha256-([A-Za-z0-9+/=]+)'/g)].map((m) => m[1]);
const inBody = new Set(bodies.map(hashOf));
ok(inHeader.length === bodies.length, `the header carries ${inHeader.length} script hashes for ${bodies.length} inline scripts`);
for (const h of inHeader) ok(inBody.has(h), `the header allows a hash that matches nothing in the served body (${h})`);

// 3. A copy edit to the document leaves a header that still matches the document it serves.
const edited = html.replace('persistent digital entities', 'persistent digital beings');
ok(edited !== html, 'the planted copy edit did not change the body, so it proves nothing');
const editedCsp = await cspFor(edited);
const editedSrc = (editedCsp.match(/script-src ([^;]+)/) || [, ''])[1];
for (const body of inlineBodies(edited)) ok(editedSrc.includes("'sha256-" + hashOf(body) + "'"), 'the edited body is not hashed in its own header');

// 4. Editing only inline script text must move a hash, since that is what a copy edit does.
const withScriptEdit = html.replace('window.__datumWantsModal=1;', 'window.__datumWantsModal=0;');
ok(withScriptEdit !== html, 'the planted script edit did not change the body');
ok((await cspFor(withScriptEdit)) !== csp, 'editing an inline script did not change the CSP');

// 5. No typed script hash anywhere in the shipped tree: a hash in a static file is the defect.
const headers = readFileSync(join(web, 'public/_headers'), 'utf8');
ok(!/sha256-/.test(headers), 'public/_headers still carries a typed script hash; the CSP must come from the response, not the file');
for (const f of ['_routes.json', 'index.html']) {
  const text = readFileSync(join(web, 'public', f), 'utf8');
  ok(!/sha256-[A-Za-z0-9+/=]{20,}/.test(text), `public/${f} carries a typed script hash`);
}

// 6. The middleware only produces this header if it runs for the document, so / must route to functions.
const routes = JSON.parse(readFileSync(join(web, 'public/_routes.json'), 'utf8'));
ok(routes.include.includes('/*'), 'public/_routes.json does not route the document through functions, so the header would never be built');
ok(!routes.exclude.includes('/') && !routes.exclude.includes('/index.html'), 'public/_routes.json excludes the document from functions');

// 7. A non-HTML response must not be rewritten by the middleware.
const src = readFileSync(join(web, 'functions/_middleware.js'), 'utf8');
ok(/text\\\/html/i.test(src), 'the middleware does not gate on the response being HTML');

// 8. A document with no inline script gets no script hash at all, not a stale one.
const bare = '<!doctype html><html><body><p>plain</p></body></html>';
const bareCsp = await cspFor(bare);
ok(!/sha256-/.test(bareCsp), 'a document with no inline script still got a script hash');
ok(/script-src 'self'/.test(bareCsp) && !/script-src[^;]*'none'/.test(bareCsp), 'a document with no inline script should fall back to plain self, not to a contradictory none');

const tmp = mkdtempSync(join(tmpdir(), 'csp-'));
writeFileSync(join(tmp, 'probe.html'), edited);
ok(inlineBodies(readFileSync(join(tmp, 'probe.html'), 'utf8')).length === bodies.length, 'the probe document lost a script');

console.log(`csp: the header is built from the served body at request time (${bodies.length} inline scripts, ${checks} checks, planted edit moved the hash)`);
