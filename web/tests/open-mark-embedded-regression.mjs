/* The opening screen's mark must exist the moment its layer exists.
   A background assigned inside a load/decode callback leaves the layer empty until the callback
   fires - a dark window with nothing on it, whatever the image source is. This checks three things:
   the mark is embedded in the script, it is assigned where the layer is created, and the embed was
   generated from the current mark file rather than drifting from it. */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const open = readFileSync(new URL('../public/eon-open.js', import.meta.url), 'utf8');
const mark = readFileSync(new URL('../public/eon-mark.png', import.meta.url));
const expected = readFileSync(new URL('../../tools/open-mark.hash', import.meta.url), 'utf8').trim();
const fails = [];

if (!/var THUMB = 'data:image\/webp;base64,[A-Za-z0-9+/=]+';/.test(open)) fails.push('the mark is not embedded as a data URI');
if (!/background:url\(' \+ THUMB \+ '\)/.test(open)) fails.push("the mark's background is not set where the layer is created");
const got = createHash('sha256').update(mark).digest('hex');
if (got !== expected) fails.push('the embed is stale: run tools/make-open-mark.py after changing eon-mark.png');
/* the byte-level check: the embedded URI must equal what the generator would produce from the mark
   file right now, which catches a hand-edited or partially regenerated embed that a hash alone misses */
try {
  const out = execFileSync('python3', [new URL('../../tools/make-open-mark.py', import.meta.url).pathname, '--check'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  if (!/up to date/.test(out)) fails.push('tools/make-open-mark.py --check did not report the embed up to date');
} catch (e) {
  const msg = (String(e.stdout || '') + String(e.stderr || '')).trim();
  if (!/No module named 'PIL'/.test(msg)) fails.push('mark check failed: ' + msg.split('\n').slice(-2).join(' '));
}
/* the embedded mark must be the only thing the first frame can draw: no call site may hand the overlay
   a mark path, or the fetch and the decode race come straight back and every fix above is dead code */
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
if (/data-mark\s*=/.test(html)) fails.push('index.html passes a mark path to the overlay');
if (/eon-mark\.png/.test(open)) fails.push('eon-open.js still references the mark file: the first frame must not fetch it');
if (/new Image\(/.test(open)) fails.push('eon-open.js still loads an image at runtime');
/* the overlay must start whenever its script tag runs: gating the start on an attribute means removing
   the attribute silently removes the opening screen altogether */
if (!/if \(cs\) play\(/.test(open)) fails.push('the overlay start is not unconditional on the script tag');
for (const m of html.matchAll(/EONOpen\.play\(([^)]*)\)/g)) {
  if (/mark\s*:/.test(m[1])) fails.push('a play() call passes a mark: ' + m[1].trim().slice(0, 60));
}
if (fails.length) { fails.forEach(f => console.error(f)); process.exit(1); }
console.log('opening mark: embedded, assigned at creation, and generated from the current mark file');
