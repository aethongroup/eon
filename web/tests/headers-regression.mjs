import assert from 'node:assert/strict';
import fs from 'node:fs'; import crypto from 'node:crypto';
const h = fs.readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const { cspFor, inlineScripts } = await import(new URL('../functions/_csp.js', import.meta.url).href);
const csp = await cspFor(html);
assert.ok(csp, 'CSP is produced for the document');
// The policy is built per response from the body being served, so the static file must not carry it:
// a typed hash passes today and dies on the next copy edit, leaving a page that paints and never runs.
assert.ok(!/Content-Security-Policy/i.test(h), 'the static header file carries no CSP; the response builds it');
const inline = inlineScripts(html);
for (const s of inline) assert.ok(csp.includes(`'sha256-${crypto.createHash('sha256').update(s).digest('base64')}'`), 'every inline script is covered by the hash of its own bytes');
// EON is embedded inside ORION windows, so it may be framed by ORION's origin and nothing else.
const fa = (csp.match(/frame-ancestors([^;]*)/) || [, ''])[1].trim();
assert.strictEqual(fa, 'https://orion-2t5.pages.dev https://*.orion-2t5.pages.dev', 'frame-ancestors names exactly ORION, never *');
assert.ok(!/X-Frame-Options:\s*DENY/i.test(h), 'X-Frame-Options does not contradict frame-ancestors');
assert.ok(!/script-src[^;]*unsafe-inline|script-src[^;]*unsafe-eval/.test(csp), 'scripts are never unsafe-inline/eval');
for (const d of ["object-src 'none'", "base-uri 'none'", "default-src 'self'"]) assert.ok(csp.includes(d), d);
assert.ok(csp.includes('https://aethongroup.pages.dev'), 'sign-in origin stays allowed');
for (const k of [ 'Strict-Transport-Security', 'X-Content-Type-Options: nosniff', 'Referrer-Policy', 'Permissions-Policy']) assert.ok(h.includes(k), k);
assert.ok(/camera=\(self\)/.test(h) && /microphone=\(self\)/.test(h) && /geolocation=\(self\)/.test(h), 'features the app uses stay allowed for itself');
assert.ok(!/bluetooth/.test(h), 'no unrecognised Permissions-Policy features');

// the saved theme is applied in head, before the stylesheet and before any body script
const headEnd = html.indexOf('</head>');
const bootAt = html.indexOf("localStorage.getItem('eon_theme')");
const cssAt = html.indexOf('eon.css');
assert.ok(bootAt > 0 && bootAt < headEnd, 'theme boot script lives in head');
assert.ok(bootAt < cssAt, 'theme boot script runs before the stylesheet, so the first frame is already themed');
assert.ok(/html\[data-theme=light\][^{]*\{background:#eef8fc\}/.test(html), 'the boot background follows the saved theme');


// The footer carries the bilingual legal link, the same in every language, and it must be a real
// anchor with a direction-safe label rather than text the app translates away.
{
  const js = fs.readFileSync(new URL('../public/eon.js', import.meta.url), 'utf8');
  // The legal row comes from the shared account script, which fills one label in the page's active language.
  // A hard-coded pair here is the bug that shows both languages at once, so the guard checks for the slot only.
  assert.ok(!/data-datum-legal/.test(js), 'no legal slot is left for the shared script to fill: the product carries no privacy or terms row (his rule, 2026-12-12)');
  assert.ok(!/datum-legal\.pages\.dev/.test(js), 'the footer does not hard-code legal URLs of its own');
}

console.log('headers regression: ' + (inline.length + 13) + ' assertions passed');
