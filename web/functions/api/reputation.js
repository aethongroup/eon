import { J, who, sameOrigin, sha, readJson } from '../_lib.js';
import { validEntityId } from '../_relations.js';

async function identity(request, env, write = false) {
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
async function linked(db, owner, a, b) {
  const row = await db.prepare(`SELECT id FROM entity_relations WHERE owner = ? AND status = 'ACCEPTED'
    AND ((source_id = ? AND target_id = ?) OR (source_id = ? AND target_id = ?)) LIMIT 1`)
    .bind(owner, a, b, b, a).first();
  return !!row;
}
export async function onRequestGet({ request, env }) {
  const auth = await identity(request, env);
  if (auth.response) return auth.response;
  const entity = new URL(request.url).searchParams.get('entity');
  if (!validEntityId(entity)) return J({ error: 'bad_entity' }, 400);
  try {
    if (!(await owns(env.DB, auth.owner, entity))) return J({ error: 'entity_not_found' }, 404);
    const row = await env.DB.prepare(`SELECT COUNT(*) AS ratings, ROUND(AVG(rating), 2) AS score,
      SUM(CASE WHEN rating >= 4 THEN 1 ELSE 0 END) AS positive,
      SUM(CASE WHEN rating <= 2 THEN 1 ELSE 0 END) AS negative
      FROM entity_reputation WHERE owner = ? AND subject_id = ?`)
      .bind(auth.owner, entity).first();
    return J({ ok: true, entity, reputation: {
      ratings: Number(row?.ratings || 0), score: row?.score == null ? null : Number(row.score),
      positive: Number(row?.positive || 0), negative: Number(row?.negative || 0),
      method: 'peer_feedback_v1'
    } });
  } catch (e) { return J({ error: 'reputation_unavailable' }, 503); }
}
export async function onRequestPost({ request, env }) {
  const auth = await identity(request, env, true);
  if (auth.response) return auth.response;
  const parsed = await readJson(request, 2048);
  if (parsed.error) return J({ error: parsed.error }, parsed.error === 'payload_too_large' ? 413 : 400);
  const p = parsed.value;
  if (!p || typeof p !== 'object' || Array.isArray(p) || !validEntityId(p.rater) ||
      !validEntityId(p.subject) || p.rater === p.subject || !Number.isInteger(p.rating) || p.rating < 1 || p.rating > 5)
    return J({ error: 'bad_rating' }, 400);
  try {
    if (!(await owns(env.DB, auth.owner, p.rater)) || !(await owns(env.DB, auth.owner, p.subject)))
      return J({ error: 'entity_not_found' }, 404);
    if (!(await linked(env.DB, auth.owner, p.rater, p.subject)))
      return J({ error: 'accepted_relationship_required' }, 403);
    const now = Date.now();
    await env.DB.prepare(`INSERT INTO entity_reputation (owner, rater_id, subject_id, rating, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(owner, rater_id, subject_id)
      DO UPDATE SET rating = excluded.rating, updated_at = excluded.updated_at`)
      .bind(auth.owner, p.rater, p.subject, p.rating, now, now).run();
    const aggregate = await env.DB.prepare(`SELECT COUNT(*) AS ratings, ROUND(AVG(rating), 2) AS score,
      SUM(CASE WHEN rating >= 4 THEN 1 ELSE 0 END) AS positive,
      SUM(CASE WHEN rating <= 2 THEN 1 ELSE 0 END) AS negative
      FROM entity_reputation WHERE owner = ? AND subject_id = ?`).bind(auth.owner, p.subject).first();
    return J({ ok: true, entity: p.subject, reputation: {
      ratings: Number(aggregate?.ratings || 0), score: aggregate?.score == null ? null : Number(aggregate.score),
      positive: Number(aggregate?.positive || 0), negative: Number(aggregate?.negative || 0), method: 'peer_feedback_v1'
    } });
  } catch (e) { return J({ error: 'reputation_unavailable' }, 503); }
}
export const onRequest = () => J({ error: 'method' }, 405);
