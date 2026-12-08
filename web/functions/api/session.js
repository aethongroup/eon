import { J } from '../_lib.js';
import { brainCap, BRAIN_SESSION_MAX } from '../_cap.js';
/* SQLite's datetime() writes "2026-12-08 02:31:38": UTC, but with no zone marker. Date.parse reads that as LOCAL
   time, which in Cairo is two hours out and can make an open session look expired. Return real ISO UTC. */
const isoUtc = (v) => { const s = String(v || ''); return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s) ? s.replace(' ', 'T') + 'Z' : s; };

/* GET /api/session: the demo session allowance that is open right now, if any. Public and read-only: it carries no
   secret, only how many extra calls the account wall allows and when that window closes (docs/brain-session-allowance.md). */
export async function onRequestGet({ env }) {
  const base = brainCap(env);
  let extra = 0, until = '';
  if (env && env.DB) {
    try {
      const rows = await env.DB.prepare('SELECT until, extra FROM brain_session_allowance').all();
      const now = Date.now();
      (rows && rows.results ? rows.results : []).forEach((r) => {
        if (Date.parse(r.until) > now) { extra += Number(r.extra) || 0; if (r.until > until) until = r.until; }
      });
      extra = Math.min(extra, BRAIN_SESSION_MAX);
    } catch (e) { /* no table yet: no session */ }
  }
  return J({ ok: true, extra, until: isoUtc(until), cap: base + extra });
}
export const onRequest = () => J({ error: 'method' }, 405);
