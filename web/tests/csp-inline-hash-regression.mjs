/* A CSP that covers an inline script by sha256 fails silently: change one character of that script and
   the browser blocks it, the page still renders, and the logic in it never runs. EON's header carries
   two such hashes, so the hashes are checked against the scripts they cover, in the same tree, every run. */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
const { cspFor } = await import('../functions/_csp.js');
const fails = [];
const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const csp = await cspFor(html);
const inHeader = new Set([...csp.matchAll(/'sha256-([A-Za-z0-9+/=]+)'/g)].map(m => m[1]));
const sha = s => createHash('sha256').update(s, 'utf8').digest('base64');
const inPage = new Set(inline.map(sha));
if (!inline.length) fails.push('index.html has no inline script, so this check is measuring nothing');
if (!inHeader.size) fails.push('the policy built for the document carries no sha256 for its inline scripts');
for (const h of inPage) if (!inHeader.has(h)) fails.push(`an inline script in index.html has hash ${h} which the policy does not allow: the browser will block it silently`);
for (const h of inHeader) if (!inPage.has(h)) fails.push(`the policy allows ${h} but no inline script in index.html hashes to it: a stale hash covers nothing`);
// The trap this test exists for: a typed hash in a static file outlives the script it covers.
if (/Content-Security-Policy:\s*[^\n]*sha256-/i.test(headers)) fails.push('public/_headers still types a script hash: it will go stale on the next edit and the page will paint without running');
if (fails.length) { fails.forEach(f => console.error(f)); process.exit(1); }
console.log(`csp: ${inline.length} inline script(s), the built policy hashes exactly those, and no static file types one`);
