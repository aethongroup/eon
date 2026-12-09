import { J, who, sameOrigin, sha, readJson } from '../_lib.js';
import { normalizeRelationInput, validEntityId } from '../_relations.js';

async function identity(request, env) {
  if (!sameOrigin(request)) return { response: J({ error: 'forbidden' }, 403) };
  if (!env.DB) return { response: J({ error: 'database_unavailable' }, 503) };
  const email = await who(request);
  if (!email) return { response: J({ error: 'auth' }, 401) };
  return { owner: await sha(email) };
}
async function ownsEntity(db, owner, id) {
  const row = await db.prepare('SELECT k FROM kv WHERE owner = ? AND k = ? LIMIT 1').bind(owner, 'e:' + id).first();
  return !!row;
}

export async function onRequestGet({ request, env }) {
  const auth = await identity(request, env);
  if (auth.response) return auth.response;
  try {
    const rows = await env.DB.prepare('SELECT id, source_id, target_id, relation_type, status, note, created_at, updated_at FROM entity_relations WHERE owner = ? ORDER BY updated_at DESC LIMIT 200').bind(auth.owner).all();
    return J({ ok: true, relations: rows.results || [] });
  } catch (e) { return J({ error: 'relations_unavailable' }, 503); }
}

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request, true)) return J({ error: 'forbidden' }, 403);
  if (!env.DB) return J({ error: 'database_unavailable' }, 503);
  const email = await who(request);
  if (!email) return J({ error: 'auth' }, 401);
  const owner = await sha(email);
  const parsed = await readJson(request, 4096);
  if (parsed.error) return J({ error: parsed.error }, parsed.error === 'payload_too_large' ? 413 : 400);
  const normalized = normalizeRelationInput(parsed.value);
  if (normalized.error) return J({ error: normalized.error }, 400);
  const v = normalized.value, now = Date.now();
  try {
    if (!(await ownsEntity(env.DB, owner, v.actor)) || !(await ownsEntity(env.DB, owner, v.peer))) return J({ error: 'entity_not_found' }, 404);
    if (v.action === 'create') {
      // A blocked pair stays blocked: a different relation type must not reopen the channel.
      const blocked = await env.DB.prepare(`SELECT id FROM entity_relations WHERE owner = ? AND status = 'BLOCKED'
        AND ((source_id = ? AND target_id = ?) OR (source_id = ? AND target_id = ?)) LIMIT 1`).bind(owner, v.actor, v.peer, v.peer, v.actor).first();
      if (blocked) return J({ error: 'relation_blocked' }, 403);
      const id = crypto.randomUUID();
      await env.DB.prepare(`INSERT INTO entity_relations (id, owner, source_id, target_id, relation_type, status, note, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'PENDING', ?, ?, ?)
        ON CONFLICT(owner, source_id, target_id, relation_type) DO UPDATE SET
          status = CASE WHEN entity_relations.status IN ('BLOCKED','ACCEPTED') THEN entity_relations.status ELSE 'PENDING' END,
          note = excluded.note, updated_at = excluded.updated_at`).bind(id, owner, v.actor, v.peer, v.type, v.note, now, now).run();
      const row = await env.DB.prepare('SELECT id, source_id, target_id, relation_type, status, note, created_at, updated_at FROM entity_relations WHERE owner = ? AND source_id = ? AND target_id = ? AND relation_type = ?').bind(owner, v.actor, v.peer, v.type).first();
      return J({ ok: true, relation: row }, 201);
    }
    if (v.action === 'accept') {
      const r = await env.DB.prepare(`UPDATE entity_relations SET status = 'ACCEPTED', updated_at = ?
        WHERE owner = ? AND source_id = ? AND target_id = ? AND status = 'PENDING'`).bind(now, owner, v.peer, v.actor).run();
      if (!r.meta || !r.meta.changes) return J({ error: 'pending_relation_not_found' }, 404);
      return J({ ok: true, status: 'ACCEPTED' });
    }
    const r = await env.DB.prepare(`UPDATE entity_relations SET status = 'BLOCKED', updated_at = ?
      WHERE owner = ? AND ((source_id = ? AND target_id = ?) OR (source_id = ? AND target_id = ?))`).bind(now, owner, v.actor, v.peer, v.peer, v.actor).run();
    if (!r.meta || !r.meta.changes) return J({ error: 'relation_not_found' }, 404);
    return J({ ok: true, status: 'BLOCKED' });
  } catch (e) { return J({ error: 'relations_unavailable' }, 503); }
}

export async function onRequestDelete({ request, env }) {
  if (!sameOrigin(request, true)) return J({ error: 'forbidden' }, 403);
  if (!env.DB) return J({ error: 'database_unavailable' }, 503);
  const email = await who(request);
  if (!email) return J({ error: 'auth' }, 401);
  const owner = await sha(email);
  const parsed = await readJson(request, 2048);
  if (parsed.error) return J({ error: parsed.error }, parsed.error === 'payload_too_large' ? 413 : 400);
  const b = parsed.value;
  if (!b || typeof b !== 'object' || Array.isArray(b) || typeof b.id !== 'string' || b.id.length > 64) return J({ error: 'bad_payload' }, 400);
  try {
    const r = await env.DB.prepare('DELETE FROM entity_relations WHERE owner = ? AND id = ?').bind(owner, b.id).run();
    if (!r.meta || !r.meta.changes) return J({ error: 'relation_not_found' }, 404);
    return J({ ok: true, deleted: true });
  } catch (e) { return J({ error: 'relations_unavailable' }, 503); }
}
export const onRequest = () => J({ error: 'method' }, 405);
