import { J, who, sameOrigin, sha, readJson } from '../../_lib.js';
import { validEntityId } from '../../_relations.js';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
async function auth(request, env, write = false) {
  if (!sameOrigin(request, write)) return { response: J({ error: 'forbidden' }, 403) };
  if (!env.DB) return { response: J({ error: 'database_unavailable' }, 503) };
  const email = await who(request);
  if (!email) return { response: J({ error: 'auth' }, 401) };
  return { owner: await sha(email) };
}
async function ownedProfile(db, owner, entityId) {
  return db.prepare(`SELECT p.public_id, p.entity_id, p.active,
    CASE WHEN v.public_id IS NULL THEN 0 ELSE 1 END AS verified
    FROM entity_federation_profiles p LEFT JOIN entity_federation_verifications v ON v.public_id = p.public_id
    WHERE p.owner = ? AND p.entity_id = ? LIMIT 1`).bind(owner, entityId).first();
}
async function publicProfile(db, publicId) {
  return db.prepare(`SELECT p.public_id, p.owner, p.active,
    CASE WHEN v.public_id IS NULL THEN 0 ELSE 1 END AS verified
    FROM entity_federation_profiles p LEFT JOIN entity_federation_verifications v ON v.public_id = p.public_id
    WHERE p.public_id = ? LIMIT 1`).bind(publicId).first();
}
export async function onRequestGet({ request, env }) {
  const a = await auth(request, env); if (a.response) return a.response;
  const entityId = new URL(request.url).searchParams.get('entity_id');
  if (!validEntityId(entityId)) return J({ error: 'bad_entity' }, 400);
  try {
    const profile = await ownedProfile(env.DB, a.owner, entityId);
    if (!profile) return J({ error: 'entity_not_found' }, 404);
    const rows = await env.DB.prepare(`SELECT c.connection_id, c.initiator_public_id, c.recipient_public_id,
      c.status, c.created_at, c.updated_at, a.display_name AS initiator_name, b.display_name AS recipient_name
      FROM entity_federation_connections c
      JOIN entity_federation_profiles a ON a.public_id = c.initiator_public_id
      JOIN entity_federation_profiles b ON b.public_id = c.recipient_public_id
      WHERE c.initiator_public_id = ? OR c.recipient_public_id = ?
      ORDER BY c.updated_at DESC LIMIT 100`).bind(profile.public_id, profile.public_id).all();
    return J({ ok: true, connections: rows.results || [] });
  } catch { return J({ error: 'federation_unavailable' }, 503); }
}
export async function onRequestPost({ request, env }) {
  const a = await auth(request, env, true); if (a.response) return a.response;
  const parsed = await readJson(request, 4096);
  if (parsed.error) return J({ error: parsed.error }, parsed.error === 'payload_too_large' ? 413 : 400);
  const p = parsed.value;
  if (!p || typeof p !== 'object' || Array.isArray(p)) return J({ error: 'bad_payload' }, 400);
  const now = Date.now();
  try {
    if (p.action === 'request') {
      if (!validEntityId(p.entity_id) || typeof p.target_public_id !== 'string' || !UUID.test(p.target_public_id)) return J({ error: 'bad_payload' }, 400);
      const local = await ownedProfile(env.DB, a.owner, p.entity_id);
      if (!local || local.active !== 1) return J({ error: 'local_profile_not_published' }, 404);
      if (!local.verified) return J({ error: 'local_identity_not_verified' }, 403);
      const remote = await publicProfile(env.DB, p.target_public_id);
      if (!remote || remote.active !== 1) return J({ error: 'remote_profile_not_found' }, 404);
      if (!remote.verified) return J({ error: 'remote_identity_not_verified' }, 403);
      if (remote.public_id === local.public_id || remote.owner === a.owner) return J({ error: 'invalid_remote_identity' }, 400);
      const existing = await env.DB.prepare(`SELECT connection_id, status FROM entity_federation_connections WHERE (initiator_public_id = ? AND recipient_public_id = ?) OR (initiator_public_id = ? AND recipient_public_id = ?) LIMIT 1`).bind(local.public_id, remote.public_id, remote.public_id, local.public_id).first();
      if (existing) return J({ error: 'connection_already_exists', connection: existing }, 409);
      const id = crypto.randomUUID();
      await env.DB.prepare(`INSERT INTO entity_federation_connections (connection_id, initiator_public_id, recipient_public_id, status, created_at, updated_at) VALUES (?, ?, ?, 'PENDING', ?, ?)`).bind(id, local.public_id, remote.public_id, now, now).run();
      return J({ ok: true, connection_id: id, status: 'PENDING' }, 201);
    }
    if (['accept', 'reject', 'cancel'].includes(p.action)) {
      if (typeof p.connection_id !== 'string' || !UUID.test(p.connection_id) || !validEntityId(p.entity_id)) return J({ error: 'bad_payload' }, 400);
      const local = await ownedProfile(env.DB, a.owner, p.entity_id);
      if (!local || local.active !== 1) return J({ error: 'local_profile_not_published' }, 404);
      const row = await env.DB.prepare(`SELECT connection_id, initiator_public_id, recipient_public_id, status FROM entity_federation_connections WHERE connection_id = ? LIMIT 1`).bind(p.connection_id).first();
      if (!row || row.status !== 'PENDING') return J({ error: 'pending_connection_not_found' }, 404);
      const isRecipient = row.recipient_public_id === local.public_id;
      const isInitiator = row.initiator_public_id === local.public_id;
      if ((p.action === 'cancel' && !isInitiator) || (p.action !== 'cancel' && !isRecipient)) return J({ error: 'not_authorized_for_request' }, 403);
      if (p.action === 'accept') {
        const other = await publicProfile(env.DB, row.initiator_public_id);
        if (!local.verified || !other || other.active !== 1 || !other.verified) return J({ error: 'identity_verification_required' }, 403);
      }
      const status = p.action === 'accept' ? 'ACCEPTED' : p.action === 'reject' ? 'REJECTED' : 'CANCELLED';
      const result = await env.DB.prepare(`UPDATE entity_federation_connections SET status = ?, updated_at = ? WHERE connection_id = ? AND status = 'PENDING'`).bind(status, now, p.connection_id).run();
      if (!result.meta?.changes) return J({ error: 'connection_state_changed' }, 409);
      return J({ ok: true, connection_id: p.connection_id, status });
    }
    return J({ error: 'bad_action' }, 400);
  } catch { return J({ error: 'federation_unavailable' }, 503); }
}
export const onRequest = () => J({ error: 'method' }, 405);
