import { J, who, sameOrigin, sha, readJson } from '../_lib.js';
const cut = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const list = (a, n, m) => (Array.isArray(a) ? a : []).slice(0, n).map(x => cut(x, m)).filter(Boolean);
const BAD = /https?:|www\.|<\/?[a-z]|ignore (all |any )?(previous|prior|above)|system prompt|you are now|disregard/i;
function clean(g) {
  g = g || {};
  const o = { name: cut(g.name, 24), purpose: cut(g.purpose, 300), traits: list(g.traits, 6, 30), skills: list(g.skills, 8, 30), goals: list(g.goals, 4, 120) };
  if (o.name.length < 2 || o.purpose.length < 10) return { error: 'name_and_purpose_required' };
  if (BAD.test(JSON.stringify(o))) return { error: 'content_not_allowed' };
  return { o };
}
const jp = v => { try { return v ? JSON.parse(v) : null; } catch (e) { return null; } };
const row = r => ({ id: r.id, name: r.name, purpose: r.purpose, traits: JSON.parse(r.traits), skills: JSON.parse(r.skills), goals: JSON.parse(r.goals), author: r.author, installs: r.installs, created: r.created,
  name_ar: r.name_ar || null, purpose_ar: r.purpose_ar || null, traits_ar: jp(r.traits_ar), skills_ar: jp(r.skills_ar), goals_ar: jp(r.goals_ar) });
export async function onRequestGet({ request, env }) {
  if (!env.DB) return J({ error: 'no_db' }, 503);
  const u = new URL(request.url);
  if (u.searchParams.get('mine')) {
    if (!sameOrigin(request)) return J({ error: 'forbidden' }, 403);
    const email = await who(request); if (!email) return J({ error: 'auth' }, 401);
    const r = await env.DB.prepare('SELECT * FROM market WHERE owner = ? ORDER BY created DESC LIMIT 20').bind(await sha(email)).all();
    return J({ ok: true, items: (r.results || []).map(row) });
  }
  const r = await env.DB.prepare('SELECT * FROM market ORDER BY installs DESC, created DESC LIMIT 60').all();
  return J({ ok: true, items: (r.results || []).map(row) });
}
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request, true)) return J({ error: 'forbidden' }, 403);
  if (!env.DB) return J({ error: 'no_db' }, 503);
  const u = new URL(request.url);
  let b = {};
  if (request.method === 'POST' && !u.searchParams.get('install')) {
    const parsed = await readJson(request, 20000);
    if (parsed.error) return J({ error: parsed.error }, parsed.error === 'payload_too_large' ? 413 : 400);
    b = parsed.value;
    if (!b || typeof b !== 'object' || Array.isArray(b)) return J({ error: 'bad_json' }, 400);
  }
  if (u.searchParams.get('install')) {
    const id = String(u.searchParams.get('install'));
    if (!/^mk_[0-9a-f]{10}$/.test(id)) return J({ error: 'bad_id' }, 400);
    const ip = await sha(request.headers.get('cf-connecting-ip') || 'x'), day = new Date().toISOString().slice(0, 10);
    let n;
    try { n = await env.DB.prepare('INSERT INTO usage (k,day,n) VALUES (?,?,1) ON CONFLICT(k,day) DO UPDATE SET n = n + 1 RETURNING n').bind('m:' + ip, day).first(); }
    catch (e) { return J({ error: 'usage_unavailable' }, 503); }
    if (!n || !Number.isFinite(Number(n.n))) return J({ error: 'usage_unavailable' }, 503);
    if (n.n > 40) return J({ error: 'daily_limit' }, 429);
    const r = await env.DB.prepare('SELECT * FROM market WHERE id = ?').bind(id).first();
    if (!r) return J({ error: 'not_found' }, 404);
    await env.DB.prepare('UPDATE market SET installs = installs + 1 WHERE id = ?').bind(id).run();
    return J({ ok: true, genome: row(r) });
  }
  const email = await who(request); if (!email) return J({ error: 'auth' }, 401);
  const owner = await sha(email);
  const c = clean(b.genome); if (c.error) return J({ error: c.error }, 400);
  const day0 = Date.now() - 86400000;
  const recent = await env.DB.prepare('SELECT COUNT(*) n FROM market WHERE owner = ? AND created > ?').bind(owner, day0).first();
  if (recent && recent.n >= 5) return J({ error: 'publish_limit', max: 5 }, 429);
  const total = await env.DB.prepare('SELECT COUNT(*) n FROM market WHERE owner = ?').bind(owner).first();
  if (total && total.n >= 20) return J({ error: 'max_listings', max: 20 }, 400);
  const id = 'mk_' + Array.from(crypto.getRandomValues(new Uint8Array(5)), x => x.toString(16).padStart(2, '0')).join('');
  const author = 'Builder ' + owner.slice(0, 4).toUpperCase();
  await env.DB.prepare('INSERT INTO market (id, owner, name, purpose, traits, skills, goals, author, created, installs) VALUES (?,?,?,?,?,?,?,?,?,0)')
    .bind(id, owner, c.o.name, c.o.purpose, JSON.stringify(c.o.traits), JSON.stringify(c.o.skills), JSON.stringify(c.o.goals), author, Date.now()).run();
  return J({ ok: true, id });
}
export async function onRequestDelete({ request, env }) {
  if (!sameOrigin(request, true)) return J({ error: 'forbidden' }, 403);
  if (!env.DB) return J({ error: 'no_db' }, 503);
  const email = await who(request); if (!email) return J({ error: 'auth' }, 401);
  const id = String(new URL(request.url).searchParams.get('id') || '');
  if (!/^mk_[0-9a-f]{10}$/.test(id)) return J({ error: 'bad_id' }, 400);
  const r = await env.DB.prepare('DELETE FROM market WHERE id = ? AND owner = ?').bind(id, await sha(email)).run();
  return J({ ok: true, deleted: (r.meta && r.meta.changes) || 0 });
}
