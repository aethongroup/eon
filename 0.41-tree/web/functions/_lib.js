export const J = (o, s = 200, extra) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...(extra || {}) } });
// Standard rate-limit headers for the daily quotas (the window resets at 00:00 UTC). Retry-After is added once the quota is exceeded.
export function rateHeaders(limit, used, now = Date.now()) {
  const d = new Date(now), reset = Math.ceil(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) / 1000);
  const h = { 'x-ratelimit-limit': String(limit), 'x-ratelimit-remaining': String(Math.max(0, limit - used)), 'x-ratelimit-reset': String(reset) };
  if (used > limit) h['retry-after'] = String(Math.max(1, reset - Math.floor(now / 1000)));
  return h;
}
const cache = new Map();
export async function sha(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(b).slice(0, 12), x => x.toString(16).padStart(2, '0')).join('');
}
// Returns the signed-in AETHON account email, or '' when the token is missing or invalid.
export async function who(request) {
  const h = request.headers.get('authorization') || '';
  const t = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  if (!t || t.length > 400) return '';
  // Cache by a one-way token digest, never retain the bearer token as a Map key.
  try {
    const tokenKey = await sha(t);
    const hit = cache.get(tokenKey);
    if (hit && hit.exp > Date.now()) return hit.email;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    let r;
    try {
      r = await fetch('https://aethongroup.pages.dev/api/auth/me', {
        headers: { authorization: 'Bearer ' + t }, signal: controller.signal,
      });
    } finally { clearTimeout(timer); }
    if (!r.ok) return '';
    const d = await r.json();
    const email = d && d.ok && typeof d.email === 'string' ? d.email.trim().toLowerCase() : '';
    if (email && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      if (cache.size > 500) cache.clear();
      cache.set(tokenKey, { email, exp: Date.now() + 30 * 1000 });
    }
    return email;
  } catch (e) { return ''; }
}
export function sameOrigin(request, requireOrigin = false) {
  const o = request.headers.get('origin');
  // Mutating browser requests must carry an Origin header. Compare full origins
  // (scheme + host + port), not only host. Read-only requests may omit Origin.
  if (!o) return !requireOrigin;
  try { return new URL(o).origin === new URL(request.url).origin; }
  catch (e) { return false; }
}

// Read JSON with an enforced byte limit even when Content-Length is absent or false.
export async function readJson(request, maxBytes) {
  const declared = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(declared) && declared > maxBytes) return { error: 'payload_too_large' };
  let raw;
  try { raw = await request.text(); } catch (e) { return { error: 'bad_json' }; }
  if (new TextEncoder().encode(raw).byteLength > maxBytes) return { error: 'payload_too_large' };
  try { return { value: JSON.parse(raw) }; } catch (e) { return { error: 'bad_json' }; }
}
