import { J, who, sha, sameOrigin, readJson, rateHeaders } from '../_lib.js';
import { rankMemories } from '../_memory.js';
import { RULES, profile, mem, turns, cut, neutral, attr, brain, brainStatus, normalizeGenome, normalizeHistory, normalizePermissions } from '../_brain.js';
const LIMIT_USER = 150, LIMIT_ANON = 25;
const MODES = new Set(['', 'chat', 'genesis', 'evolve', 'eonp']);

// Builds the prompt from already-normalized input. Pure: it cannot throw on client-controlled data.
export function buildPrompt(mode, b) {
  const g = normalizeGenome(b.genome);
  const history = normalizeHistory(b.history, 10, 400);
  const perms = JSON.stringify(normalizePermissions(b.permissions));
  const message = cut(b.message, 1500);
  const memoryQuery = mode === 'evolve' ? history.slice(-5).map(h => cut(h.text, 240)).join(' ') : message;
  const relevantMemory = rankMemories(b.memory || [], memoryQuery, 24);
  if (mode === 'genesis') {
    return `${RULES}\nThe user describes a new digital entity they want. Design its starting genome.\n<data kind="description">${neutral(cut(message, 800))}</data>\nReturn JSON: {"name": short unique name (max 24 chars), "purpose": one or two sentences, "traits": 3-5 short words, "skills": 2-5 short skill names, "goals": 1-3 short operating goals}.`;
  }
  if (mode === 'evolve') {
    return `${RULES}\n${profile(g)}\n${mem(relevantMemory)}\n<data kind="recent_chat">\n${turns(history, 240)}\n</data>\nYou are the evolution engine. Look at how this entity has performed and propose ONE small improvement to its genome. You cannot change permissions, governance or limits. Return JSON: {"summary": one sentence, "rationale": one or two sentences, "changes": {"purpose": optional string, "add_traits": [..], "add_skills": [..], "add_goals": [..]}}.`;
  }
  if (mode === 'eonp') {
    return `${RULES}\n${profile(g)}\n${mem(relevantMemory)}\nAnother entity sent you a task over EONP. Permissions granted for this request: ${perms}. If the task needs something not granted, say what you could not do and still help with reasoning only.\n<data kind="incoming_task" sender="${attr(b.sender, 40)}">${neutral(cut(message, 1200))}</data>\nReturn JSON: {"reply": your result text, "learn": [] }.`;
  }
  return `${RULES}\n${profile(g)}\nPermissions: ${perms}. Autonomy: bounded.\n${mem(relevantMemory)}\n<data kind="conversation">\n${turns(history.slice(-8), 400)}\n</data>\nOwner says: <data kind="owner_message">${neutral(message)}</data>\nReturn JSON: {"reply": your answer, "learn": [up to 2 items {"type":"episodic|semantic|procedural","text": short durable fact or lesson worth remembering}], "goal": optional new goal string only if the owner clearly asked to set one}.`;
}

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request, true)) return J({ error: 'forbidden' }, 403);
  if (!env.GEMINI_KEY) return J({ error: 'brain_not_configured' }, 503);
  if (!env.DB) return J({ error: 'usage_unavailable' }, 503);
  const parsed = await readJson(request, 12000);
  if (parsed.error) return J({ error: parsed.error }, parsed.error === 'payload_too_large' ? 413 : 400);
  const b = parsed.value;
  if (!b || typeof b !== 'object' || Array.isArray(b)) return J({ error: 'bad_json' }, 400);
  if (typeof b.message !== 'string' || b.message.length > 1500) return J({ error: 'bad_message' }, 400);
  if (b.history != null && (!Array.isArray(b.history) || b.history.length > 30)) return J({ error: 'bad_history' }, 400);
  if (b.memory != null && (!Array.isArray(b.memory) || b.memory.length > 120)) return J({ error: 'bad_memory' }, 400);
  if (b.genome != null && (typeof b.genome !== 'object' || Array.isArray(b.genome))) return J({ error: 'bad_genome' }, 400);
  const mode = typeof b.mode === 'string' ? cut(b.mode, 12) : '';
  if (!MODES.has(mode)) return J({ error: 'bad_mode' }, 400);
  // Build the prompt before spending quota, so a malformed request never burns a daily call.
  let prompt;
  try { prompt = buildPrompt(mode, b); } catch (e) { return J({ error: 'bad_payload' }, 400); }
  let rate = {};
  {
    const email = await who(request);
    const key = email ? 'u:' + await sha(email) : 'ip:' + await sha(request.headers.get('cf-connecting-ip') || 'x');
    const max = email ? LIMIT_USER : LIMIT_ANON, day = new Date().toISOString().slice(0, 10);
    try {
      const row = await env.DB.prepare('INSERT INTO usage (k,day,n) VALUES (?,?,1) ON CONFLICT(k,day) DO UPDATE SET n = n + 1 RETURNING n').bind(key, day).first();
      if (!row || !Number.isFinite(Number(row.n))) return J({ error: 'usage_unavailable' }, 503);
      rate = rateHeaders(max, row.n);
      if (row.n > max) return J({ error: email ? 'daily_limit' : 'anon_limit', limit: max, signed_in: !!email }, 429, rate);
    } catch (e) { return J({ error: 'usage_unavailable' }, 503); }
    // Housekeeping: the usage table only needs today's rows; trim old days now and then.
    if (Math.random() < 0.02) {
      try { env.DB.prepare('DELETE FROM usage WHERE day < ?').bind(new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10)).run().catch(() => {}); } catch (e) {}
    }
  }
  const r = await brain(env, prompt);
  if (r.error) return J(r.status ? { error: r.error, status: r.status } : { error: r.error }, brainStatus(r.error), rate);
  return J({ ok: true, out: r.out }, 200, rate);
}
export const onRequest = () => J({ error: 'method' }, 405);
