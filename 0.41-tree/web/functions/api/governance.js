import { J, who, sameOrigin, sha, readJson } from '../_lib.js';
import { validEntityId } from '../_relations.js';

async function auth(request, env, write = false) {
  if (!sameOrigin(request, write)) return { response: J({ error: 'forbidden' }, 403) };
  if (!env.DB) return { response: J({ error: 'database_unavailable' }, 503) };
  const email = await who(request);
  if (!email) return { response: J({ error: 'auth' }, 401) };
  return { owner: await sha(email) };
}
async function owns(db, owner, id) {
  return !!(await db.prepare('SELECT k FROM kv WHERE owner = ? AND k = ? LIMIT 1').bind(owner, 'e:' + id).first());
}
const DAILY_GOVERNANCE = 100;
// Per-account daily ceiling on reports/appeals so one client cannot flood the tables.
async function withinDailyCap(db, owner) {
  const row = await db.prepare('INSERT INTO usage (k,day,n) VALUES (?,?,1) ON CONFLICT(k,day) DO UPDATE SET n = n + 1 RETURNING n').bind('gov:' + owner.slice(0, 24), new Date().toISOString().slice(0, 10)).first();
  if (!row || !Number.isFinite(Number(row.n))) return null;
  return Number(row.n) <= DAILY_GOVERNANCE;
}
const CATEGORIES = new Set(['spam','harassment','impersonation','unsafe_behavior','fraud','other']);
export async function onRequestGet({ request, env }) {
  const a = await auth(request, env); if (a.response) return a.response;
  const entity = new URL(request.url).searchParams.get('entity');
  try {
    if (entity && !validEntityId(entity)) return J({ error: 'bad_entity' }, 400);
    if (entity && !(await owns(env.DB, a.owner, entity))) return J({ error: 'entity_not_found' }, 404);
    const reports = await env.DB.prepare(`SELECT id, reporter_id, subject_id, category, details, status, resolution, created_at, updated_at
      FROM entity_governance_reports WHERE owner = ? ${entity ? 'AND (reporter_id = ? OR subject_id = ?)' : ''}
      ORDER BY created_at DESC LIMIT 100`).bind(...(entity ? [a.owner, entity, entity] : [a.owner])).all();
    const appeals = await env.DB.prepare(`SELECT id, report_id, appellant_id, details, status, created_at, updated_at
      FROM entity_governance_appeals WHERE owner = ? ${entity ? 'AND appellant_id = ?' : ''}
      ORDER BY created_at DESC LIMIT 100`).bind(...(entity ? [a.owner, entity] : [a.owner])).all();
    return J({ ok: true, reports: reports.results || [], appeals: appeals.results || [] });
  } catch (e) { return J({ error: 'governance_unavailable' }, 503); }
}
export async function onRequestPost({ request, env }) {
  const a = await auth(request, env, true); if (a.response) return a.response;
  const parsed = await readJson(request, 8192);
  if (parsed.error) return J({ error: parsed.error }, parsed.error === 'payload_too_large' ? 413 : 400);
  const p = parsed.value;
  if (!p || typeof p !== 'object' || Array.isArray(p)) return J({ error: 'bad_payload' }, 400);
  const now = Date.now();
  try {
    if (p.action === 'report') {
      if (!validEntityId(p.reporter) || !validEntityId(p.subject) || p.reporter === p.subject || !CATEGORIES.has(p.category) || typeof p.details !== 'string' || p.details.trim().length < 10 || p.details.length > 1500)
        return J({ error: 'bad_report' }, 400);
      if (!(await owns(env.DB, a.owner, p.reporter)) || !(await owns(env.DB, a.owner, p.subject))) return J({ error: 'entity_not_found' }, 404);
      const cap = await withinDailyCap(env.DB, a.owner); if (cap === null) return J({ error: 'governance_unavailable' }, 503); if (!cap) return J({ error: 'daily_governance_limit', limit: DAILY_GOVERNANCE }, 429);
      const id = crypto.randomUUID();
      await env.DB.prepare(`INSERT INTO entity_governance_reports (id, owner, reporter_id, subject_id, category, details, status, resolution, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 'OPEN', NULL, ?, ?)`).bind(id, a.owner, p.reporter, p.subject, p.category, p.details.trim(), now, now).run();
      return J({ ok: true, report: { id, status: 'OPEN', created_at: now } }, 201);
    }
    if (p.action === 'appeal') {
      if (typeof p.report_id !== 'string' || p.report_id.length > 80 || !validEntityId(p.appellant) || typeof p.details !== 'string' || p.details.trim().length < 10 || p.details.length > 1500)
        return J({ error: 'bad_appeal' }, 400);
      if (!(await owns(env.DB, a.owner, p.appellant))) return J({ error: 'entity_not_found' }, 404);
      const report = await env.DB.prepare(`SELECT id, subject_id, status FROM entity_governance_reports WHERE owner = ? AND id = ?`).bind(a.owner, p.report_id).first();
      if (!report || report.subject_id !== p.appellant) return J({ error: 'report_not_appealable' }, 404);
      if (!['RESOLVED','DISMISSED'].includes(report.status)) return J({ error: 'report_not_closed' }, 409);
      const pending = await env.DB.prepare(`SELECT id FROM entity_governance_appeals WHERE owner = ? AND report_id = ? AND status = 'PENDING' LIMIT 1`).bind(a.owner, p.report_id).first();
      if (pending) return J({ error: 'appeal_already_pending' }, 409);
      const cap = await withinDailyCap(env.DB, a.owner); if (cap === null) return J({ error: 'governance_unavailable' }, 503); if (!cap) return J({ error: 'daily_governance_limit', limit: DAILY_GOVERNANCE }, 429);
      const id = crypto.randomUUID();
      await env.DB.prepare(`INSERT INTO entity_governance_appeals (id, owner, report_id, appellant_id, details, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'PENDING', ?, ?)`).bind(id, a.owner, p.report_id, p.appellant, p.details.trim(), now, now).run();
      return J({ ok: true, appeal: { id, status: 'PENDING', created_at: now } }, 201);
    }
    if (p.action === 'review_appeal') {
      if (typeof p.appeal_id !== 'string' || p.appeal_id.length > 80 || !['accept','reject'].includes(p.decision))
        return J({ error: 'bad_appeal_review' }, 400);
      const status = p.decision === 'accept' ? 'ACCEPTED' : 'REJECTED';
      const appeal = await env.DB.prepare(`SELECT report_id FROM entity_governance_appeals WHERE owner = ? AND id = ? AND status = 'PENDING'`).bind(a.owner, p.appeal_id).first();
      if (!appeal) return J({ error: 'appeal_not_reviewable' }, 409);
      await env.DB.prepare(`UPDATE entity_governance_appeals SET status = ?, updated_at = ? WHERE owner = ? AND id = ? AND status = 'PENDING'`).bind(status, now, a.owner, p.appeal_id).run();
      if (status === 'ACCEPTED') await env.DB.prepare(`UPDATE entity_governance_reports SET status = 'OPEN', resolution = NULL, updated_at = ? WHERE owner = ? AND id = ?`).bind(now, a.owner, appeal.report_id).run();
      return J({ ok: true, appeal_id: p.appeal_id, status, human_review: true });
    }
    if (p.action === 'resolve' || p.action === 'dismiss') {
      if (typeof p.report_id !== 'string' || p.report_id.length > 80 || typeof p.resolution !== 'string' || p.resolution.trim().length < 5 || p.resolution.length > 1000)
        return J({ error: 'bad_review' }, 400);
      const status = p.action === 'resolve' ? 'RESOLVED' : 'DISMISSED';
      const result = await env.DB.prepare(`UPDATE entity_governance_reports SET status = ?, resolution = ?, updated_at = ?
        WHERE owner = ? AND id = ? AND status IN ('OPEN','UNDER_REVIEW')`).bind(status, p.resolution.trim(), now, a.owner, p.report_id).run();
      if (!result.meta?.changes) return J({ error: 'report_not_reviewable' }, 409);
      return J({ ok: true, report_id: p.report_id, status, human_review: true });
    }
    return J({ error: 'bad_action' }, 400);
  } catch (e) { return J({ error: 'governance_unavailable' }, 503); }
}
export const onRequest = () => J({ error: 'method' }, 405);
