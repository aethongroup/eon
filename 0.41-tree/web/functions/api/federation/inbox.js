import { J, readJson } from '../../_lib.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const B64URL = /^[A-Za-z0-9_-]+$/;
const ALLOWED = new Set(['connection.requested', 'connection.accepted', 'connection.rejected', 'profile.updated']);

function decode(value) {
  if (typeof value !== 'string' || !B64URL.test(value) || value.length > 200) return null;
  try { const s = value.replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(s + '='.repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0)); }
  catch { return null; }
}
function canonical(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
}
async function hexSha(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}
function trustedKey(env, sender) {
  try {
    const config = JSON.parse(env.FEDERATION_TRUSTED_KEYS || '{}');
    const encoded = config && config[sender];
    const bytes = decode(encoded);
    return bytes && bytes.length === 32 ? bytes : null;
  } catch { return null; }
}

// Signed envelope format: AETHON-FED/0.3\nPOST\n/api/federation/inbox\nsender\ntimestamp\nnonce\nevent_id\nevent_type\nSHA256(canonical(payload))
export async function onRequestPost({ request, env }) {
  if (!env.DB) return J({ error: 'database_unavailable' }, 503);
  const parsed = await readJson(request, 8192);
  if (parsed.error) return J({ error: parsed.error }, parsed.error === 'payload_too_large' ? 413 : 400);
  const p = parsed.value;
  if (!p || typeof p !== 'object' || Array.isArray(p) ||
      typeof p.sender_public_id !== 'string' || !UUID.test(p.sender_public_id) ||
      typeof p.event_id !== 'string' || !UUID.test(p.event_id) ||
      typeof p.event_type !== 'string' || !ALLOWED.has(p.event_type) ||
      !Number.isSafeInteger(p.timestamp) || typeof p.nonce !== 'string' || !B64URL.test(p.nonce) || p.nonce.length < 22 || p.nonce.length > 86 ||
      !p.payload || typeof p.payload !== 'object' || Array.isArray(p.payload) ||
      typeof p.signature !== 'string' || p.signature.length > 100) return J({ error: 'bad_envelope' }, 400);
  const now = Date.now();
  if (Math.abs(now - p.timestamp) > 5 * 60 * 1000) return J({ error: 'timestamp_out_of_window' }, 401);
  const keyBytes = trustedKey(env, p.sender_public_id);
  if (!keyBytes) return J({ error: 'untrusted_sender' }, 403);
  const signature = decode(p.signature);
  if (!signature || signature.length !== 64) return J({ error: 'bad_signature_format' }, 400);
  const payloadText = canonical(p.payload);
  if (new TextEncoder().encode(payloadText).byteLength > 4096) return J({ error: 'payload_too_large' }, 413);
  const payloadHash = await hexSha(payloadText);
  const message = `AETHON-FED/0.3\nPOST\n/api/federation/inbox\n${p.sender_public_id}\n${p.timestamp}\n${p.nonce}\n${p.event_id}\n${p.event_type}\n${payloadHash}`;
  try {
    const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'Ed25519' }, false, ['verify']);
    if (!(await crypto.subtle.verify({ name: 'Ed25519' }, key, signature, new TextEncoder().encode(message)))) return J({ error: 'invalid_signature' }, 401);
  } catch { return J({ error: 'signature_verification_unavailable' }, 503); }
  try {
    // Nonces only matter inside the 5-minute timestamp window (kept 10): drop expired ones so the table cannot grow forever.
    try { await env.DB.prepare('DELETE FROM federation_inbox_nonces WHERE expires_at < ?').bind(now).run(); } catch {}
    // Unique sender+nonce and event ID provide replay/idempotency protection.
    await env.DB.prepare('INSERT INTO federation_inbox_nonces (sender_public_id, nonce, expires_at, created_at) VALUES (?, ?, ?, ?)')
      .bind(p.sender_public_id, p.nonce, now + 10 * 60 * 1000, now).run();
    await env.DB.prepare(`INSERT INTO federation_inbox_events
      (event_id, sender_public_id, event_type, payload, received_at, status)
      VALUES (?, ?, ?, ?, ?, 'PENDING')`)
      .bind(p.event_id, p.sender_public_id, p.event_type, payloadText, now).run();
    return J({ ok: true, accepted: true, event_id: p.event_id, status: 'PENDING' }, 202);
  } catch (error) {
    const message = String(error?.message || '');
    if (/unique|constraint/i.test(message)) return J({ error: 'replay_or_duplicate_event' }, 409);
    return J({ error: 'inbox_unavailable' }, 503);
  }
}
export const onRequest = () => J({ error: 'method' }, 405);
