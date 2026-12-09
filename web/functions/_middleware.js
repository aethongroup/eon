// Every HTML document this project serves gets its CSP built from the body being served.
// Non-HTML responses pass through untouched.
import { cspFor, securityHeaders } from './_csp.js';

const cache = new Map(); // body sha256 -> { csp, at }
const CACHE_MAX = 24;

async function bodyKey(html) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(html));
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, '0');
  return hex;
}

export async function onRequest(context) {
  const res = await context.next();
  const type = res.headers.get('content-type') || '';
  if (!/text\/html/i.test(type)) return res;

  /* The asset server answers the app shell for every path it does not have, so a caller that asks a
     host or a route that does not exist gets a 200 and believes it got an answer. Only the document
     itself is HTML here; every other path that falls through to the shell answers 404 in JSON. The
     app routes on the hash, so no real path depends on the fallback. */
  /* Pages answers a real HTML page for /auth/ (the sign-in callback), so the rule is about the shell:
     a path that has its own document is served, a path that fell through to the app shell is not. */
  const { pathname } = new URL(context.request.url);
  const ownDocument = pathname === '/' || pathname === '/index.html' || pathname === '/auth' || pathname === '/auth/'
    || pathname === '/404.html';
  if (!ownDocument) {
    return new Response(JSON.stringify({ ok: false, error: 'not_found', path: pathname }), {
      status: 404,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff'
      }
    });
  }

  const html = await res.text();
  const key = await bodyKey(html);
  let entry = cache.get(key);
  if (!entry) {
    entry = { csp: await cspFor(html) };
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(key, entry);
  }

  const headers = new Headers(res.headers);
  for (const [name, value] of Object.entries(securityHeaders(entry.csp))) headers.set(name, value);
  return new Response(html, { status: res.status, statusText: res.statusText, headers });
}
