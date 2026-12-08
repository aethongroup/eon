import { J, who, sameOrigin, sha, readJson } from '../../_lib.js';
import { validEntityId } from '../../_relations.js';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
async function auth(request, env, write = false) {
  if (!sameOrigin(request, write)) return { response: J({ error: 'forbidden' }, 403) };
  if (!env.DB) return { response: J({ error: 'database_unavailable' }, 503) };
  const email = await who(request); if (!email) return { response: J({ error: 'auth' }, 401) };
  return { owner: await sha(email) };
}
export async function onRequestGet({ request, env }) {
  const a = await auth(request, env); if (a.response) return a.response;
  const entityId = new URL(request.url).searchParams.get('entity_id');
  if (!validEntityId(entityId)) return J({ error: 'bad_entity' }, 400);
  try {
    const profile = await env.DB.prepare(`SELECT p.public_id FROM entity_federation_profiles p
      JOIN entity_federation_verifications v ON v.public_id=p.public_id
      WHERE p.owner=? AND p.entity_id=? AND p.active=1 LIMIT 1`).bind(a.owner, entityId).first();
    if (!profile) return J({ error: 'verified_profile_not_found' }, 404);
    const result = await env.DB.prepare(`SELECT c.remote_connection_id,c.initiator_public_id,c.recipient_public_id,c.status,
      c.created_at,c.updated_at,r.display_name AS initiator_name,r.protocol AS initiator_protocol,r.node_origin AS remote_origin
      FROM federation_remote_connections c JOIN federation_remote_profiles r ON r.public_id=c.initiator_public_id
      WHERE c.recipient_public_id=? ORDER BY c.updated_at DESC LIMIT 100`).bind(profile.public_id).all();
    return J({ ok: true, local_public_id: profile.public_id, connections: result.results || [] });
  } catch { return J({ error: 'remote_connections_unavailable' }, 503); }
}
export async function onRequestPost({ request, env }) {
  const a = await auth(request, env, true); if (a.response) return a.response;
  const parsed = await readJson(request, 4096); if (parsed.error) return J({ error: parsed.error }, parsed.error === 'payload_too_large' ? 413 : 400);
  const p = parsed.value;
  if (!p || typeof p !== 'object' || Array.isArray(p) || !validEntityId(p.entity_id) || !UUID.test(p.connection_id || '') || !['ACCEPTED','REJECTED'].includes(p.status)) return J({ error: 'bad_payload' }, 400);
  try {
    const profile = await env.DB.prepare(`SELECT p.public_id FROM entity_federation_profiles p
      JOIN entity_federation_verifications v ON v.public_id=p.public_id
      WHERE p.owner=? AND p.entity_id=? AND p.active=1 LIMIT 1`).bind(a.owner, p.entity_id).first();
    if (!profile) return J({ error: 'verified_profile_not_found' }, 404);
    const row = await env.DB.prepare(`SELECT remote_connection_id,status FROM federation_remote_connections
      WHERE remote_connection_id=? AND recipient_public_id=? LIMIT 1`).bind(p.connection_id, profile.public_id).first();
    if (!row || row.status !== 'PENDING') return J({ error: 'pending_request_not_found' }, 404);
    const result = await env.DB.prepare(`UPDATE federation_remote_connections SET status=?,updated_at=?
      WHERE remote_connection_id=? AND recipient_public_id=? AND status='PENDING'`).bind(p.status, Date.now(), p.connection_id, profile.public_id).run();
    if (!result.meta?.changes) return J({ error: 'request_state_changed' }, 409);
    return J({ ok: true, connection_id: p.connection_id, status: p.status });
  } catch { return J({ error: 'remote_connections_unavailable' }, 503); }
}
export const onRequest = () => J({ error: 'method' }, 405);
