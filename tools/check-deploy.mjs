#!/usr/bin/env node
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
  const health = JSON.parse((await get(base + '/api/health')) || '{}');
  const sw = split(((await get(base + '/sw.js')) || '').match(/eon-([0-9]+\.[0-9]+-[0-9a-f]{6,})/)?.[1]);
  /* /version.json is the machine-readable stamp. A 200 that carries HTML - the site's fallback page - is the
     worst answer a drift check can get: a hit that reads nothing. So it is parsed, and a body that is not JSON
     fails the deploy just as loudly as a wrong build id. */
  const versionRaw = (await get(base + '/version.json')) || '';
  let versionJson = null;
  try { versionJson = JSON.parse(versionRaw); } catch { versionJson = null; }
  const vjson = { isJson: !!versionJson, bytes: versionRaw.length,
    id: String((versionJson && versionJson.build) || ''), fp: String((versionJson && versionJson.fingerprint) || ''),
    product: String((versionJson && versionJson.product) || ''), version: String((versionJson && versionJson.version) || '') };
  return { page, health: { id: String(health.build || ''), version: String(health.version || '') }, sw, vjson };
}

const deadline = Date.now() + waitFor * 1000;
let last = null, ok = false;
while (Date.now() < deadline) {
  last = await read();
  ok = last.page.id === want && last.health.id === want && last.sw.id === want &&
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
