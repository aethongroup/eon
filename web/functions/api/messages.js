import { J, who, sameOrigin, sha, readJson } from '../_lib.js';
import { validEntityId } from '../_relations.js';
import { normalizeMessageInput } from '../_messages.js';

const DAILY_MESSAGES = 300;
async function auth(request, env, write = false) {
  if (!sameOrigin(request, write)) return { response: J({ error: 'forbidden' }, 403) };
  if (!env.DB) return { response: J({ error: 'database_unavailable' }, 503) };
  const email = await who(request);
  if (!email) return { response: J({ error: 'auth' }, 401) };
  return { owner: await sha(email) };
}
async function owns(db, owner, id) {
  const row = await db.prepare('SELECT k FROM kv WHERE owner = ? AND k = ? LIMIT 1')
    .bind(owner, 'e:' + id).first();
  return !!row;
}
async function acceptedLink(db, owner, a, b) {
  const row = await db.prepare(`SELECT id FROM entity_relations
    WHERE owner = ? AND status = 'ACCEPTED'
      AND ((source_id = ? AND target_id = ?) OR (source_id = ? AND target_id = ?))
    LIMIT 1`).bind(owner, a, b, b, a).first();
  return !!row;
}
export async function onRequestGet({ request, env }) {
  const a = await auth(request, env);
  if (a.response) return a.response;
  const id = new URL(request.url).searchParams.get('entity');
  if (!validEntityId(id)) return J({ error: 'bad_entity' }, 400);
  try {
    if (!(await owns(env.DB, a.owner, id))) return J({ error: 'entity_not_found' }, 404);
    const rows = await env.DB.prepare(`SELECT id, sender_id, recipient_id, body, created_at, read_at
      FROM entity_messages WHERE owner = ? AND (sender_id = ? OR recipient_id = ?)
      ORDER BY created_at DESC LIMIT 100`).bind(a.owner, id, id).all();
    return J({ ok: true, messages: rows.results || [] });
  } catch (e) { return J({ error: 'messages_unavailable' }, 503); }
}
export async function onRequestPost({ request, env }) {
  const a = await auth(request, env, true);
  if (a.response) return a.response;
  const parsed = await readJson(request, 8192);
  if (parsed.error) return J({ error: parsed.error }, parsed.error === 'payload_too_large' ? 413 : 400);
  const payload = parsed.value;
  if (payload && payload.action === 'read') {
    if (!validEntityId(payload.entity) || !Array.isArray(payload.message_ids) || payload.message_ids.length < 1 || payload.message_ids.length > 100 || payload.message_ids.some(x => typeof x !== 'string' || x.length > 80))
      return J({ error: 'bad_read_request' }, 400);
    try {
      if (!(await owns(env.DB, a.owner, payload.entity))) return J({ error: 'entity_not_found' }, 404);
      const now = Date.now();
      const marks = payload.message_ids.map(id => env.DB.prepare(`UPDATE entity_messages SET read_at = ? WHERE id = ? AND owner = ? AND recipient_id = ? AND read_at IS NULL`).bind(now, id, a.owner, payload.entity));
      const results = await env.DB.batch(marks);
      // D1 reports per-statement changes; fall back to the requested count only if the driver gives none.
      const known = Array.isArray(results) && results.length === marks.length && results.every(x => x && x.meta && Number.isFinite(Number(x.meta.changes)));
      const marked = known ? results.reduce((n, x) => n + Number(x.meta.changes), 0) : payload.message_ids.length;
      return J({ ok: true, marked, requested: payload.message_ids.length, read_at: now });
    } catch (e) { return J({ error: 'messages_unavailable' }, 503); }
  }
  const normalized = normalizeMessageInput(payload);
  if (normalized.error) return J({ error: normalized.error }, 400);
  const b = normalized.value, body = b.body;
  try {
    if (!(await owns(env.DB, a.owner, b.sender)) || !(await owns(env.DB, a.owner, b.recipient)))
      return J({ error: 'entity_not_found' }, 404);
    if (!(await acceptedLink(env.DB, a.owner, b.sender, b.recipient)))
      return J({ error: 'accepted_relationship_required' }, 403);
    // Per-account daily ceiling so one signed-in client cannot fill the database.
    const day = new Date().toISOString().slice(0, 10);
    const used = await env.DB.prepare('INSERT INTO usage (k,day,n) VALUES (?,?,1) ON CONFLICT(k,day) DO UPDATE SET n = n + 1 RETURNING n').bind('msg:' + a.owner.slice(0, 24), day).first();
    if (!used || !Number.isFinite(Number(used.n))) return J({ error: 'messages_unavailable' }, 503);
    if (used.n > DAILY_MESSAGES) return J({ error: 'daily_message_limit', limit: DAILY_MESSAGES }, 429);
    const id = crypto.randomUUID(), now = Date.now();
    await env.DB.prepare(`INSERT INTO entity_messages
      (id, owner, sender_id, recipient_id, body, created_at, read_at)
      VALUES (?, ?, ?, ?, ?, ?, NULL)`).bind(id, a.owner, b.sender, b.recipient, body, now).run();
    return J({ ok: true, message: { id, sender_id: b.sender, recipient_id: b.recipient, body, created_at: now, read_at: null } }, 201);
  } catch (e) { return J({ error: 'messages_unavailable' }, 503); }
}
export const onRequest = () => J({ error: 'method' }, 405);
