import { J, who, sameOrigin, sha, readJson } from '../../_lib.js';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
async function auth(request, env, write = false) {
  if (!sameOrigin(request, write)) return { response: J({ error: 'forbidden' }, 403) };
  if (!env.DB) return { response: J({ error: 'database_unavailable' }, 503) };
  const email = await who(request);
  if (!email) return { response: J({ error: 'auth' }, 401) };
  return { owner: await sha(email) };
}
export async function onRequestGet({ request, env }) {
  const a = await auth(request, env); if (a.response) return a.response;
  const entity = new URL(request.url).searchParams.get('entity_id');
  if (!UUID.test(entity || '')) return J({ error: 'bad_entity' }, 400);
  try {
    const profile = await env.DB.prepare('SELECT public_id FROM entity_federation_profiles WHERE owner=? AND entity_id=? AND active=1 LIMIT 1').bind(a.owner, entity).first();
    if (!profile) return J({ error: 'profile_not_found' }, 404);
    const rows = await env.DB.prepare(`SELECT m.message_id,m.remote_public_id,m.remote_origin,m.direction,m.body,m.created_at,m.read_at,p.display_name AS remote_name,'RECEIVED' AS delivery_status
      FROM federation_messages m LEFT JOIN federation_remote_profiles p ON p.public_id=m.remote_public_id
      WHERE m.owner=? AND m.local_entity_id=?
      UNION ALL
      SELECT o.message_id,o.remote_public_id,o.remote_origin,'OUTBOUND' AS direction,o.body,o.created_at,NULL AS read_at,p.display_name AS remote_name,o.status AS delivery_status
      FROM federation_outgoing_messages o LEFT JOIN federation_remote_profiles p ON p.public_id=o.remote_public_id
      WHERE o.owner=? AND o.local_entity_id=? ORDER BY created_at DESC LIMIT 100`).bind(a.owner, entity, a.owner, entity).all();
    return J({ ok: true, messages: rows.results || [] });
  } catch { return J({ error: 'federated_messages_unavailable' }, 503); }
}
export async function onRequestPost({ request, env }) {
  const a = await auth(request, env, true); if (a.response) return a.response;
  const parsed = await readJson(request, 8192); if (parsed.error) return J({ error: parsed.error }, parsed.error === 'payload_too_large' ? 413 : 400);
  const p = parsed.value;
  if (!p || !UUID.test(p.entity_id || '') || !Array.isArray(p.message_ids) || p.message_ids.length < 1 || p.message_ids.length > 100 || p.message_ids.some(x => typeof x !== 'string' || !UUID.test(x))) return J({ error: 'bad_read_request' }, 400);
  try {
    const profile = await env.DB.prepare('SELECT public_id FROM entity_federation_profiles WHERE owner=? AND entity_id=? AND active=1 LIMIT 1').bind(a.owner, p.entity_id).first();
    if (!profile) return J({ error: 'profile_not_found' }, 404);
    const now = Date.now();
    const updates = p.message_ids.map(id => env.DB.prepare(`UPDATE federation_messages SET read_at=? WHERE message_id=? AND owner=? AND local_entity_id=? AND direction='INBOUND' AND read_at IS NULL`).bind(now, id, a.owner, p.entity_id));
    await env.DB.batch(updates);
    return J({ ok: true, marked: p.message_ids.length, read_at: now });
  } catch { return J({ error: 'federated_messages_unavailable' }, 503); }
}
export const onRequest = () => J({ error: 'method' }, 405);
