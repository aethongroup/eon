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
