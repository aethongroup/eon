import { reserveBrainCall } from '../../_quota.js';
import { RULES, profile, mem, cut, neutral, brain, brainStatus } from '../../_brain.js';
import { readJson } from '../../_lib.js';
import { rankMemories } from '../../_memory.js';
const H = { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: H });
const LIMIT = 100;
async function hashKey(raw) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw))), x => x.toString(16).padStart(2, '0')).join('');
}
function view(e) {
  return { id: e.id, name: e.name, purpose: e.purpose, traits: e.traits, skills: e.skills, goals: e.goals, lifecycle: e.lifecycle, version: e.genome && e.genome.version, algorithm: e.alg, public_key: e.pub, fingerprint: e.fp, parent: e.parent || null, memories: (e.mem || []).length, created: e.ts || null };
}
export async function onRequest({ request, env, params }) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: H });
  if (!env.DB) return J({ error: 'unavailable' }, 503);
  const h = request.headers.get('authorization') || '';
  const raw = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  if (!/^eonk_[0-9a-f]{40}$/.test(raw)) return J({ error: 'invalid_key', hint: 'Send Authorization: Bearer eonk_...' }, 401);
  const hash = await hashKey(raw);
  const k = await env.DB.prepare('SELECT owner FROM apikeys WHERE hash = ?').bind(hash).first();
  if (!k) return J({ error: 'invalid_key' }, 401);
  env.DB.prepare('UPDATE apikeys SET last = ? WHERE hash = ?').bind(Date.now(), hash).run().catch(() => {});
  const path = [].concat(params.path || []);
  const ents = async () => {
    const r = await env.DB.prepare("SELECT k, v FROM kv WHERE owner = ? AND k LIKE 'e:eon_%' AND v IS NOT NULL LIMIT 200").bind(k.owner).all();
    return (r.results || []).map(x => { try { return JSON.parse(x.v); } catch (e) { return null; } }).filter(Boolean);
  };
  if (path[0] === 'entities' && path.length === 1 && request.method === 'GET') {
    const l = await ents();
    return J({ ok: true, count: l.length, entities: l.map(view) });
  }
  if (path[0] === 'entities' && /^eon_[0-9a-f]{10}$/.test(path[1] || '')) {
    const e = (await ents()).find(x => x.id === path[1]);
    if (!e) return J({ error: 'not_found' }, 404);
    if (path.length === 2 && request.method === 'GET') return J({ ok: true, entity: view(e) });
    if (path[2] === 'chat' && path.length === 3 && request.method === 'POST') {
      if (e.lifecycle !== 'ACTIVE') return J({ error: 'entity_not_active', lifecycle: e.lifecycle }, 409);
      // Enforce the byte limit on the real body, not only the (spoofable / absent) Content-Length header.
      const parsed = await readJson(request, 12000);
      if (parsed.error) return J({ error: parsed.error }, parsed.error === 'payload_too_large' ? 413 : 400);
      const b = parsed.value;
      if (!b || typeof b !== 'object' || Array.isArray(b)) return J({ error: 'bad_json' }, 400);
      const msg = typeof b.message === 'string' ? cut(b.message, 1500).trim() : '';
      if (!msg) return J({ error: 'message_required' }, 400);
      const day = new Date().toISOString().slice(0, 10);
      let row;
      try {
        row = await env.DB.prepare('INSERT INTO usage (k,day,n) VALUES (?,?,1) ON CONFLICT(k,day) DO UPDATE SET n = n + 1 RETURNING n').bind('k:' + hash.slice(0, 24), day).first();
      } catch (x) { return J({ error: 'usage_unavailable' }, 503); }
      if (!row || !Number.isFinite(Number(row.n))) return J({ error: 'usage_unavailable' }, 503);
      if (row.n > LIMIT) return J({ error: 'daily_limit', limit: LIMIT }, 429);
      const g = { name: e.name, purpose: e.purpose, traits: e.traits, skills: e.skills, goals: e.goals, version: e.genome && e.genome.version };
      const prompt = `${RULES}\n${profile(g)}\nPermissions: {"read_data":true,"modify_data":false,"external_actions":false}. This message arrives through the EON developer API (stateless).\n${mem(rankMemories(e.mem || [], msg, 12))}\nA developer app says: <data kind="developer_message">${neutral(msg)}</data>\nReturn JSON: {"reply": your answer}`;
      const quota = await reserveBrainCall(env);
      if (quota.status !== 200) return J(quota.body, quota.status);
      let r; try { r = await brain(env, prompt); } catch (x) { r = { error: 'brain_error' }; }
      if (r.error) return J({ error: r.error }, brainStatus(r.error));
      return J({ ok: true, entity: e.id, reply: String((r.out && r.out.reply) || '').slice(0, 3000), remaining_today: Math.max(0, LIMIT - Number(row.n)), shared_remaining_today: quota.body.shared_remaining_today });
    }
  }
  return J({ error: 'not_found', routes: ['GET /api/v1/entities', 'GET /api/v1/entities/{id}', 'POST /api/v1/entities/{id}/chat'] }, 404);
}
