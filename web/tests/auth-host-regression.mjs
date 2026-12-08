// Sign-in host wiring. The sign-in PAGE lives on aethongroup.pages.dev, but that host answers
// /api/auth/* with a 301 to the backend. A 301 turns a POST into a GET and a CORS preflight is not
// allowed to follow a redirect, so every API call must go straight to the backend host and the CSP
// must allow it. Measured live on 2026-12-07: aethongroup -> 301, datumhq -> 401 no_session /
// 401 invalid_code.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
const pub = path.join(dir, '..', 'public');
const auth = readFileSync(path.join(pub, 'aethon-auth.js'), 'utf8');
const { cspFor } = await import('../functions/_csp.js');
const csp = await cspFor(readFileSync(path.join(pub, 'index.html'), 'utf8'));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

ok(/var BASE = 'https:\/\/datumhq\.pages\.dev', API = 'https:\/\/datumhq\.pages\.dev'/.test(auth), 'auth page and API are the same backend origin');
ok(!/BASE = 'https:\/\/aethongroup/.test(auth), 'the sign-in page is not loaded from the redirecting host');
ok(/var url = API \+ path/.test(auth), 'every API call goes to the backend host');
ok(!/var url = BASE \+ path/.test(auth), 'no API call is built on the redirecting host');
ok((auth.match(/BASE \+ '\/\?return='/g) || []).length === 2, 'both sign-in redirects still use the page host');
ok(/connect-src 'self' https:\/\/aethongroup\.pages\.dev https:\/\/datumhq\.pages\.dev;/.test(csp), 'CSP connect-src allows the backend host');
ok(!/connect-src 'self' https:\/\/aethongroup\.pages\.dev;/.test(csp), 'CSP connect-src is not limited to the redirecting host');

// The desktop payload has its own gate in main.js: auth:fetch refuses any URL that is not the API
// host. With the page host in that slot the renderer's new request came back 400 {} and sign-in
// died inside the installed app while the website worked.
const deskMain = readFileSync(path.join(dir, '..', '..', 'desktop', 'main.js'), 'utf8');
ok(/const AUTH_API = 'https:\/\/datumhq\.pages\.dev'/.test(deskMain), 'desktop gate uses the API host');
ok(/!url\.startsWith\(AUTH_API \+ '\/api\/auth\/'\) && !url\.startsWith\(AUTH_PAGE \+ '\/api\/auth\/'\) && !url\.startsWith\(AUTH_LEGACY \+ '\/api\/auth\/'\)/.test(deskMain), 'desktop auth:fetch accepts the backend, the page and the legacy page host, and nothing else');
ok(!/AUTH_BASE/.test(deskMain), 'desktop no longer gates on the redirecting host');
ok(/const AUTH_PAGE = 'https:\/\/datumhq\.pages\.dev'/.test(deskMain), 'desktop opens the sign-in page on the backend host');

// The Android payload has no bridge gate: the auth script's plain fetch goes to the API host, and the
// shim only opens the sign-in page. It must not reintroduce a host check that rejects the backend.
const shim = readFileSync(path.join(dir, '..', '..', 'android', 'www', 'native-shim.js'), 'utf8');
ok(/indexOf\('https:\/\/datumhq\.pages\.dev\/api\/auth\/'\)!==0/.test(shim), 'android shim accepts only the backend auth path');
ok(!/aethongroup\.pages\.dev\/api\/auth/.test(shim), 'android shim never sends auth api calls to the page host');
ok(/https:\/\/datumhq\.pages\.dev\/\?return=/.test(shim), 'android opens the sign-in page on the backend host');

// Server-side token check: a cross-origin 301 drops the Authorization header, so this must be direct.
const lib = readFileSync(path.join(dir, '..', 'functions', '_lib.js'), 'utf8');
ok(/fetch\('https:\/\/datumhq\.pages\.dev\/api\/auth\/me'/.test(lib), 'server token check calls the backend directly');
ok(!/fetch\('https:\/\/aethongroup\.pages\.dev\/api\/auth\/me'/.test(lib), 'server token check does not go through the redirect');


// Behavioural check on the server-side verifier itself: who() must call the backend host directly and
// carry the bearer token, because a cross-origin 301 drops that header and the check fails closed.
{
  const { who } = await import('../functions/_lib.js');
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    calls.push({ url: String(url), auth: (opts && opts.headers && opts.headers.authorization) || '' });
    const bad = ((opts && opts.headers && opts.headers.authorization) || '').includes('tok-bad');
    if (String(url).includes('datumhq') && !bad) return new Response(JSON.stringify({ ok: true, email: 'User@Example.com' }), { status: 200, headers: { 'content-type': 'application/json' } });
    return new Response('{}', { status: 401 });
  };
  try {
    const email = await who(new Request('https://eon.test/api/x', { headers: { authorization: 'Bearer tok-abc' } }));
    ok(email === 'user@example.com', 'who() returns the normalised email from the backend answer: ' + email);
    ok(calls.length === 1 && calls[0].url === 'https://datumhq.pages.dev/api/auth/me', 'who() calls the backend host directly: ' + (calls[0] && calls[0].url));
    ok(calls[0].auth === 'Bearer tok-abc', 'who() forwards the bearer token');
    const none = await who(new Request('https://eon.test/api/x', { headers: { authorization: 'Bearer tok-bad' } }));
    ok(none === '', 'who() returns empty when the backend rejects the token');
  } finally { globalThis.fetch = realFetch; }
}


// The handoff return scheme must match the backend's allowlist. Measured 2026-12-07 on
// /api/auth/handoff?return=...: aethonprism:, aethonlucid:, aethonforge:, aethonomniverse: -> 401
// (accepted, needs a session); eon://auth and aethoneon://auth -> 400 {"error":"bad_return"}.
// EON hands back the group scheme and still accepts the old one, so the name matches the convention
// the moment the server adds it.
const manifest = readFileSync(path.join(dir, '..', '..', 'android', 'android', 'app', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
ok(/const ret = 'aethoneon:\/\/auth'/.test(deskMain), 'desktop hands back aethoneon://auth');
ok(/u\.startsWith\('eon:\/\/auth'\)/.test(deskMain), 'desktop still accepts the old eon://auth return');
ok(/android:scheme="aethoneon"/.test(manifest), 'android manifest catches aethoneon://');
ok(/android:scheme="eon"/.test(manifest), 'android manifest still catches eon://');
ok(/encodeURIComponent\('aethoneon:\/\/auth'\)/.test(shim), 'android shim asks for aethoneon://auth');

console.log(`${n} assertions passed`);
