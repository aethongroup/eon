#!/usr/bin/env node
/* EON's own deploy check - a fork of the shared tools/release/check-deploy.mjs, deliberately not a copy.
 *
 * NAME COLLISION, resolved 2026-12-15: aethongroup/aethon-desktop carries tools/release/check-deploy.mjs,
 * the shared tool, and the org scan could not tell it apart from this file because the basenames matched.
 * The two are not the same tool. Adopting the shared bytes here would change what this gate does, not only
 * how it is called:
 *
 *   - THIS FILE POLLS. The production alias trails a deploy by ten to twenty seconds, so it re-reads the
 *     host until the build id it wants appears or --wait seconds run out (45 by default). That poll is the
 *     gate: it answers "is the deploy that just happened live yet", which is the question EON's release
 *     legs ask immediately after publishing.
 *   - THE SHARED FILE SETTLES AND CHECKS ONCE. It takes <dir-or-url>, applies a byte floor to the entry
 *     pages it is given, drives a page for script errors and frame count, and exits 3 when it cannot
 *     measure. It answers "is this tree fit to deploy / did this page come up intact", not "has the alias
 *     caught up".
 *
 * Those are different questions with different failure modes, so this file keeps its behaviour and its
 * name says whose it is. It is called by tools/check-deploy-test.sh, web/tests/version-json-regression.mjs
 * and web/DEPLOY.md. If you are looking for the shared directory-and-page gate, you want
 * tools/release/check-deploy.mjs in aethon-desktop, not this file.
 */

/* Is the production host serving the build that is on disk?
 *
 * Two different things get printed next to the word "build" in this product, and confusing them is how a
 * deploy that shipped nothing looks fine:
 *   - the BUILD ID, "0.83", from VERSION.json. It is the same for every byte-identical rebuild and it is the
 *     only thing a check may compare against the disk.
 *   - the CONTENT FINGERPRINT, the hex after the dash ("0.83-63cb5411") in index.html and in the service
 *     worker's cache name. It changes with the bytes, so it cannot be compared to anything on disk without
 *     hashing the disk the same way. It is printed, labelled, and never used as a pass condition.
 *
 * Usage: node tools/check-deploy.mjs [baseUrl] [--wait seconds]
 * The production alias trails a deploy by ten to twenty seconds, so this polls instead of reading once.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const base = (argv.find((a) => /^https?:\/\//.test(a)) || 'https://aethon-eon.pages.dev').replace(/\/$/, '');
const waitIdx = argv.indexOf('--wait');
const waitFor = waitIdx > -1 ? Number(argv[waitIdx + 1] || 45) : 45;

const want = JSON.parse(fs.readFileSync(path.join(root, 'VERSION.json'), 'utf8')).build;
const wantProduct = JSON.parse(fs.readFileSync(path.join(root, 'VERSION.json'), 'utf8')).product;
const get = async (u) => { const r = await fetch(u, { cache: 'no-store' }); return r.ok ? r.text() : ''; };
const split = (v) => { const m = String(v || '').match(/^([0-9]+\.[0-9]+)(?:-([0-9a-f]{6,}))?$/); return { id: m ? m[1] : '', fp: m ? (m[2] || '') : '' }; };

async function read() {
  const html = (await get(base + '/')) || '';
  const page = { id: (html.match(/<meta name="build" content="([^"]*)">/)?.[1] || ''), fp: (html.match(/<meta name="fingerprint" content="([^"]*)">/)?.[1] || '') };
  /* A Function that answers with the site's HTML is the fail-open shape: Pages serves the shell for a path
     it has no Function for, with a 200. Parsed rather than assumed, and a body that is not JSON leaves
     health empty so the run fails on a missing build id instead of throwing. */
  let health = {};
  try { health = JSON.parse((await get(base + '/api/health')) || '{}'); } catch { health = {}; }
  /* The worker's cache name is the served build, and it has changed shape twice: it was
     'eon-<version>-<fingerprint>' (0.83-63cb5411), and since the build id became a content digest it is
     'eon-v<build>' (eon-v187f824b). The old pattern matched neither the tree nor this fixture, so the worker
     line always read '(none)' and this check could never pass - a gate that is red for a reason that has
     nothing to do with the deploy. Both shapes are read here, and a cache name in neither shape still reads
     as no build rather than as a pass. */
  const swRaw = ((await get(base + '/sw.js')) || '').match(/eon-(v[0-9a-f]{6,}|([0-9]+\.[0-9]+)-[0-9a-f]{6,})/)?.[1] || '';
  const sw = /^v/.test(swRaw) ? { id: swRaw.slice(1), fp: '' } : split(swRaw);
  /* /version.json is the machine-readable stamp. A 200 that carries HTML - the site's fallback page - is the
     worst answer a drift check can get: a hit that reads nothing. So it is parsed, and a body that is not JSON
     fails the deploy just as loudly as a wrong build id. */
  const versionRaw = (await get(base + '/version.json')) || '';
  let versionJson = null;
  try { versionJson = JSON.parse(versionRaw); } catch { versionJson = null; }
  const vjson = { isJson: !!versionJson, bytes: versionRaw.length,
    id: String((versionJson && versionJson.build) || ''), fp: String((versionJson && versionJson.fingerprint) || ''),
    product: String((versionJson && versionJson.product) || ''), version: String((versionJson && versionJson.version) || '') };
  /* The deploy trap this exists for: wrangler looks for ./functions relative to the directory it is run
     from, so a deploy started at the repository root uploads the static files with no Functions bundle and
     the site then answers every /api/* path with the shell and a 200. That is a site that looks alive and
     returns HTML to every API call. One known Function is read here and must be JSON and must not be the
     shell, so a wrong-directory deploy fails this check instead of passing it. */
  const apiRaw = (await get(base + '/api/version')) || '';
  let apiJson = null;
  try { apiJson = JSON.parse(apiRaw); } catch { apiJson = null; }
  const api = { isJson: !!apiJson, isShell: /<!doctype html|<meta name="build"|<html/i.test(apiRaw),
    id: String((apiJson && (apiJson.version || apiJson.build)) || ''), bytes: apiRaw.length };
  return { page, health: { id: String(health.build || ''), version: String(health.version || '') }, sw, vjson, api };
}

const deadline = Date.now() + waitFor * 1000;
let last = null, ok = false;
while (Date.now() < deadline) {
  last = await read();
  ok = !last.api.isShell && last.api.isJson &&
       last.page.id === want && last.health.id === want && last.sw.id === want &&
       last.vjson.isJson && last.vjson.id === want && last.vjson.fp === last.page.fp &&
       last.vjson.product === 'eon' && last.vjson.version === wantProduct;
  if (ok) break;
  await new Promise((r) => setTimeout(r, 5000));
}

const line = (what, id, fp, kind) => `  ${what.padEnd(16)} build id ${id || '(none)'}${id === want ? '' : '  <-- expected ' + want}${fp ? `   ${kind || 'content fingerprint'} ${fp} (not compared)` : ''}`;
console.log(`disk             build id ${want} (VERSION.json)`);
console.log(line('served page', last.page.id, last.page.fp));
console.log(line('served worker', last.sw.id, last.sw.fp, 'cache hash (includes index.html)'));
console.log(line('build endpoint', last.health.id, ''));
if (last.api.isShell) {
  console.log(`  api endpoint     answered /api/version with the site's HTML (${last.api.bytes} bytes) - no Functions bundle was uploaded, so every API path is the shell`);
} else if (!last.api.isJson) {
  console.log(`  api endpoint     /api/version answered ${last.api.bytes} bytes that are not JSON`);
} else {
  console.log(`  api endpoint     JSON, reporting ${last.api.id || '(no version field)'}`);
}
if (!last.vjson.isJson) {
  console.log(`  version.json     answered with ${last.vjson.bytes} bytes of something that is not JSON`);
} else {
  console.log(line('version.json', last.vjson.id, last.vjson.fp, 'content fingerprint'));
  if (last.vjson.fp !== last.page.fp) console.log(`  version.json     fingerprint ${last.vjson.fp} does not match the page's ${last.page.fp}`);
  if (last.vjson.product !== 'eon' || last.vjson.version !== wantProduct) console.log(`  version.json     product/version read "${last.vjson.product}/${last.vjson.version}", expected "eon/${wantProduct}"`);
}
if (last.health.version && last.health.version !== JSON.parse(fs.readFileSync(path.join(root, 'VERSION.json'), 'utf8')).product) {
  console.log(`  build endpoint  product ${last.health.version} does not match VERSION.json product`);
  ok = false;
}
console.log(ok ? 'OK: every served surface reports the build id on disk' : `STALE: after ${waitFor}s the served surfaces do not all report ${want}`);
process.exit(ok ? 0 : 1);
