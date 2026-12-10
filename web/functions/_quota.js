import { brainCap, sessionAllowance } from './_cap.js';

// Both chat routes reserve one turn before calling AI. The reservation is the charge:
// retain it on provider failure or crash because the upstream request may have spent quota.
export async function reserveBrainCall(env) {
  try {
    const base = brainCap(env);
    if (!Number.isSafeInteger(base) || base < 1 || !env?.DB) throw new Error('invalid quota config');
    const { extra, until } = await sessionAllowance(env);
    const cap = base + extra;
    if (!Number.isSafeInteger(cap) || extra < 0) throw new Error('invalid session quota');
    const day = new Date().toISOString().slice(0, 10);
    const dayEnd = Date.parse(day + 'T00:00:00Z') + 86400000;
    const sessionEnd = until ? Date.parse(until) : NaN;
    const validUntil = new Date(Number.isFinite(sessionEnd) && sessionEnd > Date.now() ? Math.min(dayEnd, sessionEnd) : dayEnd).toISOString();
    const row = await env.DB.prepare(`INSERT INTO brain_account_usage(day, calls) VALUES (?1, 1)
      ON CONFLICT(day) DO UPDATE SET calls = calls + 1
      WHERE typeof(calls) = 'integer' AND calls >= 0 AND calls < ?2 RETURNING calls`).bind(day, cap).first();
    if (!row) {
      const current = await env.DB.prepare('SELECT calls FROM brain_account_usage WHERE day = ?1').bind(day).first();
      if (!Number.isSafeInteger(current?.calls) || current.calls < cap) throw new Error('invalid counter');
      return { status: 429, body: { error: 'account_allowance', cap, extra, until, shared_remaining_today: 0, quota_valid_until: validUntil } };
    }
    if (!Number.isSafeInteger(row.calls) || row.calls < 1 || row.calls > cap) throw new Error('invalid reservation');
    return { status: 200, body: { cap, extra, until, shared_remaining_today: cap - row.calls, quota_valid_until: validUntil } };
  } catch {
    return { status: 503, body: { error: 'account_quota_unavailable' } };
  }
}
