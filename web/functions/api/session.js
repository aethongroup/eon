import { J } from '../_lib.js';
import { sessionAllowance } from '../_cap.js';
/* GET /api/session: the demo session allowance that is open right now, if any. Public and read-only: it carries no
   secret, only how many extra calls the account wall allows and when that window closes (docs/brain-session-allowance.md).
   The app no longer calls this on open: /api/sync carries the same numbers, so one call covers both. */
export async function onRequestGet({ env }) {
  const a = await sessionAllowance(env);
  return J({ ok: true, extra: a.extra, until: a.until, cap: a.cap });
}
export const onRequest = () => J({ error: 'method' }, 405);
