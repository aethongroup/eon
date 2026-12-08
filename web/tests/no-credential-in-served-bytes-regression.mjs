#!/usr/bin/env node
/* The page must never carry a credential. EON's brain reaches the model through a platform binding, not a key, and
   that only stays true if a build stops the next person who reaches for one. This scans every byte that ships -
   HTML, JS, JSON, CSS, the manifest, the worker - for the shapes a leaked key takes, and for the environment
   variable names that would betray a key being read at the edge and forwarded to the browser.
 *
 * The planted control matters here more than usual: a scanner that never matches anything looks exactly like a
 * clean build, so it writes a fake key into a served file, expects the scan to catch it, then removes the file.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pub = path.join(root, 'public');
const SHAPES = [
  [/\bgsk_[A-Za-z0-9]{20,}/, 'a Groq key'],
  [/\bsk-[A-Za-z0-9_-]{20,}/, 'an OpenAI-style key'],
  [/\bAIza[0-9A-Za-z_-]{30,}/, 'a Google API key'],
  [/Bearer\s+[A-Za-z0-9._-]{24,}/, 'a bearer token'],
  [/\bGROQ_KEY\b/, 'the Groq environment variable name'],
  [/\bGEMINI_KEY\b/, 'the Gemini environment variable name'],
  [/\bCLOUDFLARE_API_TOKEN\b/, 'the Cloudflare API token name'],
];
const walk = (d, out = []) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(html|js|json|css|webmanifest|txt|svg)$/i.test(e.name)) out.push(p);
  }
  return out;
};
const scan = () => {
  const hits = [];
  for (const f of walk(pub)) {
    const text = fs.readFileSync(f, 'utf8');
    for (const [re, what] of SHAPES) if (re.test(text)) hits.push(`${path.relative(pub, f)} looks like ${what}`);
  }
  return hits;
};
const fails = scan();
/* planted control: a fake key in a served file has to be caught */
const probe = path.join(pub, 'zz-credential-probe.js');
fs.writeFileSync(probe, "const k='gsk_00000000000000000000000000000000abcdef';\n");
const caught = scan().some(h => h.startsWith('zz-credential-probe.js'));
fs.unlinkSync(probe);
if (!caught) fails.push('the planted key was not caught, so a clean scan proves nothing');
if (fails.length) { console.log('FAIL'); for (const f of fails.slice(0, 10)) console.log('  - ' + f); process.exit(1); }
console.log(`no credential in served bytes: ${walk(pub).length} shipped file(s) scanned for seven key shapes, planted key caught`);
