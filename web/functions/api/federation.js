import { J, who, sameOrigin, sha, readJson } from '../_lib.js';
import { validEntityId } from '../_relations.js';

const MAX_OPEN_CHALLENGES = 5;
async function account(request, env, write = false) {
  if (!sameOrigin(request, write)) return { response: J({ error: 'forbidden' }, 403) };
  if (!env.DB) return { response: J({ error: 'database_unavailable' }, 503) };
  const email = await who(request);
  if (!email) return { response: J({ error: 'auth' }, 401) };
  return { owner: await sha(email) };
}
async function owns(db, owner, entity) {
  return !!(await db.prepare('SELECT k FROM kv WHERE owner = ? AND k = ? LIMIT 1').bind(owner, 'e:' + entity).first());
}

// Public lookup intentionally returns only the fields explicitly published by the owner.
export async function onRequestGet({ request, env }) {
  if (!env.DB) return J({ error: 'database_unavailable' }, 503);
  const url = new URL(request.url);
  const publicId = url.searchParams.get('public_id');
  try {
    if (publicId) {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(publicId)) return J({ error: 'bad_public_id' }, 400);
      const row = await env.DB.prepare(`SELECT p.public_id, p.display_name, p.public_key, p.protocol, p.created_at, p.updated_at,
        CASE WHEN v.public_id IS NULL THEN 0 ELSE 1 END AS verified, v.verified_at, v.key_fingerprint
        FROM entity_federation_profiles p LEFT JOIN entity_federation_verifications v ON v.public_id = p.public_id
        WHERE p.public_id = ? AND p.active = 1 LIMIT 1`).bind(publicId).first();
      return row ? J({ ok: true, profile: row }) : J({ error: 'profile_not_found' }, 404);
    }
    const a = await account(request, env); if (a.response) return a.response;
    const rows = await env.DB.prepare(`SELECT entity_id, public_id, display_name, public_key, protocol, active, created_at, updated_at
      FROM entity_federation_profiles WHERE owner = ? ORDER BY updated_at DESC LIMIT 100`).bind(a.owner).all();
    return J({ ok: true, profiles: rows.results || [] });
  } catch (e) { return J({ error: 'federation_unavailable' }, 503); }
}

export async function onRequestPost({ request, env }) {
  const a = await account(request, env, true); if (a.response) return a.response;
  const parsed = await readJson(request, 4096);
  if (parsed.error) return J({ error: parsed.error }, parsed.error === 'payload_too_large' ? 413 : 400);
  const p = parsed.value;
  if (!p || typeof p !== 'object' || Array.isArray(p)) return J({ error: 'bad_payload' }, 400);
  if (!validEntityId(p.entity_id)) return J({ error: 'bad_entity' }, 400);
  if (!(await owns(env.DB, a.owner, p.entity_id))) return J({ error: 'entity_not_found' }, 404);
  const now = Date.now();
  try {
    if (p.action === 'publish') {
      const name = typeof p.display_name === 'string' ? p.display_name.trim() : '';
      const key = typeof p.public_key === 'string' ? p.public_key.trim() : '';
      if (!name || name.length > 80 || !key || key.length > 512 || !/^[A-Za-z0-9+/_=-]+$/.test(key)) return J({ error: 'bad_public_profile' }, 400);
      const existing = await env.DB.prepare('SELECT public_id, public_key FROM entity_federation_profiles WHERE owner = ? AND entity_id = ? LIMIT 1').bind(a.owner, p.entity_id).first();
      const publicId = existing?.public_id || crypto.randomUUID();
      // A changed public key invalidates the previous proof-of-possession record and pending challenges.
      if (existing && existing.public_key !== key) {
        await env.DB.prepare('DELETE FROM entity_federation_verifications WHERE public_id = ?').bind(publicId).run();
        await env.DB.prepare('DELETE FROM entity_federation_challenges WHERE public_id = ?').bind(publicId).run();
      }
      await env.DB.prepare(`INSERT INTO entity_federation_profiles
        (owner, entity_id, public_id, display_name, public_key, protocol, active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'AETHON-FED/0.2', 1, ?, ?)
        ON CONFLICT(owner, entity_id) DO UPDATE SET display_name = excluded.display_name,
        public_key = excluded.public_key, active = 1, updated_at = excluded.updated_at`).bind(a.owner, p.entity_id, publicId, name, key, now, now).run();
      return J({ ok: true, public_id: publicId, protocol: 'AETHON-FED/0.2', active: true }, 201);
    }
    if (p.action === 'unpublish') {
      const result = await env.DB.prepare(`UPDATE entity_federation_profiles SET active = 0, updated_at = ? WHERE owner = ? AND entity_id = ? AND active = 1`).bind(now, a.owner, p.entity_id).run();
      if (!result.meta?.changes) return J({ error: 'profile_not_published' }, 404);
      return J({ ok: true, active: false });
    }
    return J({ error: 'bad_action' }, 400);
  } catch (e) { return J({ error: 'federation_unavailable' }, 503); }
}
export const onRequest = () => J({ error: 'method' }, 405);


// Public-key proof of possession. Only Ed25519 raw public keys (32 bytes) are
// verifiable in FED/0.2; legacy directory entries remain discoverable but unverified.
function decodeB64(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9+/_=-]+$/.test(value) || value.length > 700) return null;
  try {
    const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(normalized);
    return Uint8Array.from(binary, c => c.charCodeAt(0));
  } catch { return null; }
}
function encodeB64(bytes) {
  let binary = ''; for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
export async function onRequestPut({ request, env }) {
  if (!env.DB) return J({ error: 'database_unavailable' }, 503);
  const parsed = await readJson(request, 4096);
  if (parsed.error) return J({ error: parsed.error }, parsed.error === 'payload_too_large' ? 413 : 400);
  const p = parsed.value;
  if (!p || typeof p !== 'object' || Array.isArray(p) || typeof p.public_id !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(p.public_id)) return J({ error: 'bad_payload' }, 400);
  try {
    const profile = await env.DB.prepare('SELECT public_id, public_key, active FROM entity_federation_profiles WHERE public_id = ? LIMIT 1').bind(p.public_id).first();
    if (!profile || profile.active !== 1) return J({ error: 'profile_not_found' }, 404);
    if (p.action === 'challenge') {
      const rawKey = decodeB64(profile.public_key);
      if (!rawKey || rawKey.length !== 32) return J({ error: 'unsupported_public_key', supported: 'Ed25519 raw 32-byte base64/base64url' }, 422);
      // The challenge endpoint is public: drop expired rows and cap how many can be outstanding per profile.
      await env.DB.prepare('DELETE FROM entity_federation_challenges WHERE expires_at < ?').bind(Date.now()).run();
      const open = await env.DB.prepare('SELECT COUNT(*) AS n FROM entity_federation_challenges WHERE public_id = ?').bind(p.public_id).first();
      if (open && Number(open.n) >= MAX_OPEN_CHALLENGES) return J({ error: 'too_many_challenges', max: MAX_OPEN_CHALLENGES }, 429);
      const challengeId = crypto.randomUUID();
      const nonce = encodeB64(crypto.getRandomValues(new Uint8Array(32)));
      const expiresAt = Date.now() + 5 * 60 * 1000;
      await env.DB.prepare('INSERT INTO entity_federation_challenges (challenge_id, public_id, nonce, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
        .bind(challengeId, p.public_id, nonce, expiresAt, Date.now()).run();
      return J({ ok: true, challenge_id: challengeId, nonce, expires_at: expiresAt,
        signing_message: `AETHON-FED/0.2\n${p.public_id}\n${nonce}\n${expiresAt}` });
    }
    if (p.action === 'verify') {
      if (typeof p.challenge_id !== 'string' || typeof p.signature !== 'string' || p.signature.length > 200) return J({ error: 'bad_proof' }, 400);
      const challenge = await env.DB.prepare('SELECT challenge_id, public_id, nonce, expires_at FROM entity_federation_challenges WHERE challenge_id = ? AND public_id = ? LIMIT 1')
        .bind(p.challenge_id, p.public_id).first();
      if (!challenge || challenge.expires_at < Date.now()) return J({ error: 'challenge_expired_or_missing' }, 410);
      const publicKeyBytes = decodeB64(profile.public_key);
      const signature = decodeB64(p.signature);
      if (!publicKeyBytes || publicKeyBytes.length !== 32 || !signature || signature.length !== 64) return J({ error: 'bad_proof_format' }, 400);
      const message = new TextEncoder().encode(`AETHON-FED/0.2\n${p.public_id}\n${challenge.nonce}\n${challenge.expires_at}`);
      let valid = false;
      try {
        const key = await crypto.subtle.importKey('raw', publicKeyBytes, { name: 'Ed25519' }, false, ['verify']);
        valid = await crypto.subtle.verify({ name: 'Ed25519' }, key, signature, message);
      } catch { return J({ error: 'signature_verification_unavailable' }, 503); }
      if (!valid) return J({ error: 'invalid_signature' }, 401);
      const fingerprint = await sha(encodeB64(publicKeyBytes));
      await env.DB.prepare('INSERT INTO entity_federation_verifications (public_id, verified_at, key_fingerprint) VALUES (?, ?, ?) ON CONFLICT(public_id) DO UPDATE SET verified_at = excluded.verified_at, key_fingerprint = excluded.key_fingerprint')
        .bind(p.public_id, Date.now(), fingerprint).run();
      await env.DB.prepare('DELETE FROM entity_federation_challenges WHERE challenge_id = ?').bind(p.challenge_id).run();
      return J({ ok: true, verified: true, public_id: p.public_id, key_fingerprint: fingerprint });
    }
    return J({ error: 'bad_action' }, 400);
  } catch { return J({ error: 'federation_unavailable' }, 503); }
}
