// Request-time CSP for HTML documents.
//
// The inline script hashes are computed from the body we are about to serve, never typed into a
// header file. A copy edit to a page therefore cannot leave a stale hash behind: the header is
// derived from the same bytes the browser will parse, per body, and cached by that body's hash.

const BASE = [
  "default-src 'self'",
  "script-src 'self' {HASHES}https://datumhq.pages.dev",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self' https://aethongroup.pages.dev https://datumhq.pages.dev",
  "manifest-src 'self'",
  "media-src 'self' blob:",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  'frame-ancestors https://orion-2t5.pages.dev https://*.orion-2t5.pages.dev',
].join('; ');

const SCRIPT_RE = /<script([^>]*)>([\s\S]*?)<\/script>/gi;
const JS_TYPES = /^(?:module|text\/javascript|application\/javascript|text\/ecmascript|application\/ecmascript)$/i;

// The text of every inline executable script, exactly as the browser will parse it.
export function inlineScripts(html) {
  const out = [];
  SCRIPT_RE.lastIndex = 0;
  let m;
  while ((m = SCRIPT_RE.exec(html)) !== null) {
    const attrs = m[1] || '';
    const body = m[2] || '';
    if (/\bsrc\s*=/i.test(attrs)) continue;
    const type = (attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/i) || [])[1];
    if (type && !JS_TYPES.test(type)) continue;
    if (!body.trim()) continue;
    out.push(body);
  }
  return out;
}

export async function sha256Base64(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  const bytes = new Uint8Array(digest);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export async function cspFor(html) {
  const hashes = [];
  for (const script of inlineScripts(html)) hashes.push("'sha256-" + (await sha256Base64(script)) + "'");
  return BASE.replace('{HASHES}', hashes.length ? hashes.join(' ') + ' ' : '');
}

export function securityHeaders(csp) {
  return {
    'Content-Security-Policy': csp,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Permissions-Policy':
      'camera=(self), microphone=(self), geolocation=(self), payment=(), usb=(), serial=(), interest-cohort=()',
  };
}
