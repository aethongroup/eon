import { J, who, sameOrigin, sha, readJson } from '../_lib.js';
import { sessionAllowance } from '../_cap.js';
export async function onRequestGet({ request, env }) {
  if (!sameOrigin(request)) return J({ error: 'forbidden' }, 403);
  if (!env.DB) return J({ error: 'no_db' }, 503);
  const email = await who(request);
  if (!email) return J({ error: 'auth' }, 401);
  const owner = await sha(email);
  const r = await env.DB.prepare('SELECT k, upd, v FROM kv WHERE owner = ? LIMIT 400').bind(owner).all();
  /* The session allowance rides along: the app needed this call anyway, and a second call on open for two
     numbers was one of four the page made before it drew anything. */
  let session = null;
  try { session = await sessionAllowance(env); } catch (e) { session = null; }
  return J({ ok: true, items: r.results || [], session });
}
export async function onRequestPut({ request, env }) {
  if (!sameOrigin(request, true)) return J({ error: 'forbidden' }, 403);
  if (!env.DB) return J({ error: 'no_db' }, 503);
  const email = await who(request);
  if (!email) return J({ error: 'auth' }, 401);
  const owner = await sha(email);
  const parsed = await readJson(request, 1200000);
  if (parsed.error) return J({ error: parsed.error }, parsed.error === 'payload_too_large' ? 413 : 400);
  const b = parsed.value;
  if (!b || typeof b !== 'object' || Array.isArray(b) || !Array.isArray(b.items)) return J({ error: 'bad_payload' }, 400);
  if (b.items.length > 60) return J({ error: 'too_many_items', max: 60 }, 413);
  const items = b.items;
  const valid = [];
  let totalBytes = 0;
  const seen = new Set();
  for (const it of items) {
    if (!it || typeof it !== 'object' || Array.isArray(it)) return J({ error: 'bad_item' }, 400);
    const k = typeof it.k === 'string' ? it.k : '';
    if (!/^(e:eon_[0-9a-f]{10}|audit|msgs|squads)$/.test(k)) return J({ error: 'bad_key' }, 400);
    if (seen.has(k)) return J({ error: 'duplicate_key' }, 400);
    seen.add(k);
    const upd = Number(it.upd);
    if (!Number.isSafeInteger(upd) || upd < 0) return J({ error: 'bad_timestamp' }, 400);
    if (it.v !== null && typeof it.v !== 'string') return J({ error: 'bad_value' }, 400);
    const v = it.v;
    const bytes = v == null ? 0 : new TextEncoder().encode(v).length;
    if (bytes > 300000) return J({ error: 'item_too_large' }, 413);
    totalBytes += bytes;
    if (totalBytes > 1000000) return J({ error: 'payload_too_large' }, 413);
    valid.push({ k, upd, v });
  }
  const st = valid.map(it => env.DB.prepare('INSERT INTO kv (owner,k,upd,v) VALUES (?,?,?,?) ON CONFLICT(owner,k) DO UPDATE SET upd=excluded.upd, v=excluded.v WHERE excluded.upd > kv.upd').bind(owner, it.k, it.upd, it.v));
  try { if (st.length) await env.DB.batch(st); }
  catch (e) { return J({ error: 'sync_unavailable' }, 503); }
  return J({ ok: true, n: st.length });
}
export const onRequest = () => J({ error: 'method' }, 405);
