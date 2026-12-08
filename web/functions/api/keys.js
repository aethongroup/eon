import { J, who, sameOrigin, sha, readJson } from '../_lib.js';
async function owner(request, env) {
  if (!sameOrigin(request)) return [null, J({ error: 'forbidden' }, 403)];
  if (!env.DB) return [null, J({ error: 'no_db' }, 503)];
  const email = await who(request);
  if (!email) return [null, J({ error: 'auth' }, 401)];
  return [await sha(email), null];
}
export async function onRequestGet({ request, env }) {
  const [o, err] = await owner(request, env); if (err) return err;
  const r = await env.DB.prepare('SELECT hash, label, prefix, created, last FROM apikeys WHERE owner = ? ORDER BY created DESC LIMIT 10').bind(o).all();
  return J({ ok: true, keys: (r.results || []).map(k => ({ id: k.hash.slice(0, 12), label: k.label, prefix: k.prefix, created: k.created, last: k.last })) });
}
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request, true)) return J({ error: 'forbidden' }, 403);
  const [o, err] = await owner(request, env); if (err) return err;
  const parsed = await readJson(request, 4000);
  if (parsed.error) return J({ error: parsed.error }, parsed.error === 'payload_too_large' ? 413 : 400);
  const b = parsed.value;
  if (!b || typeof b !== 'object' || Array.isArray(b)) return J({ error: 'bad_json' }, 400);
  const label = String(b.label || 'My key').replace(/[^\p{L}\p{N} _.-]/gu, '').slice(0, 30) || 'My key';
  const c = await env.DB.prepare('SELECT COUNT(*) n FROM apikeys WHERE owner = ?').bind(o).first();
  if (c && c.n >= 5) return J({ error: 'max_keys', max: 5 }, 400);
  const raw = 'eonk_' + Array.from(crypto.getRandomValues(new Uint8Array(20)), x => x.toString(16).padStart(2, '0')).join('');
  const full = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw)));
  const hash = Array.from(full, x => x.toString(16).padStart(2, '0')).join('');
  await env.DB.prepare('INSERT INTO apikeys (hash, owner, label, prefix, created, last) VALUES (?,?,?,?,?,0)').bind(hash, o, label, raw.slice(0, 10), Date.now()).run();
  return J({ ok: true, key: raw, id: hash.slice(0, 12), label, note: 'Shown once. Store it safely.' });
}
export async function onRequestDelete({ request, env }) {
  if (!sameOrigin(request, true)) return J({ error: 'forbidden' }, 403);
  const [o, err] = await owner(request, env); if (err) return err;
  const id = String(new URL(request.url).searchParams.get('id') || '');
  if (!/^[0-9a-f]{12}$/.test(id)) return J({ error: 'bad_id' }, 400);
  const r = await env.DB.prepare('DELETE FROM apikeys WHERE owner = ? AND substr(hash,1,12) = ?').bind(o, id).run();
  return J({ ok: true, deleted: (r.meta && r.meta.changes) || 0 });
}
