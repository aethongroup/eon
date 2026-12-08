import { J, who, sha, sameOrigin, readJson } from '../_lib.js';
import { rankMemories } from '../_memory.js';
import { RULES, profile, mem, turns, cut, neutral, attr, brain, brainStatus, normalizeGenome, normalizeHistory, normalizePermissions } from '../_brain.js';
import { brainCap, BRAIN_SESSION_MAX } from '../_cap.js';
const LIMIT_USER = 150, LIMIT_ANON = 25;
const MODES = new Set(['', 'chat', 'genesis', 'evolve', 'eonp']);

// Builds the prompt from already-normalized input. Pure: it cannot throw on client-controlled data.
export function buildPrompt(mode, b) {
  const g = normalizeGenome(b.genome);
  const history = normalizeHistory(b.history, 10, 400);
  const perms = JSON.stringify(normalizePermissions(b.permissions));
  const message = cut(b.message, 1500);
  // The UI language travels with the request so entity descriptions and replies come back in the
  // language of the screen, instead of English text inside an Arabic page.
  const lang = /^[a-z]{2}(-[a-z]{2})?$/i.test(String(b.lang || '')) ? String(b.lang).toLowerCase() : '';
  const langRule = lang && lang !== 'en'
    ? `\nWrite every user-facing string in this reply (reply, purpose, traits, skills, goals, summary, rationale) in the language whose code is "${lang}". Do not answer in English.`
    : '';
  const memoryQuery = mode === 'evolve' ? history.slice(-5).map(h => cut(h.text, 240)).join(' ') : message;
  const relevantMemory = rankMemories(b.memory || [], memoryQuery, 24);
  if (mode === 'genesis') {
    return `${RULES}${langRule}\nThe user describes a new digital entity they want. Design its starting genome.\n<data kind="description">${neutral(cut(message, 800))}</data>\nReturn JSON: {"name": short unique name (max 24 chars), "purpose": one or two sentences, "traits": 3-5 short words, "skills": 2-5 short skill names, "goals": 1-3 short operating goals}.`;
  }
  if (mode === 'evolve') {
    return `${RULES}${langRule}\n${profile(g)}\n${mem(relevantMemory)}\n<data kind="recent_chat">\n${turns(history, 240)}\n</data>\nYou are the evolution engine. Look at how this entity has performed and propose ONE small improvement to its genome. You cannot change permissions, governance or limits. Return JSON: {"summary": one sentence, "rationale": one or two sentences, "changes": {"purpose": optional string, "add_traits": [..], "add_skills": [..], "add_goals": [..]}}.`;
  }
  if (mode === 'eonp') {
    return `${RULES}${langRule}\n${profile(g)}\n${mem(relevantMemory)}\nAnother entity sent you a task over EONP. Permissions granted for this request: ${perms}. If the task needs something not granted, say what you could not do and still help with reasoning only.\n<data kind="incoming_task" sender="${attr(b.sender, 40)}">${neutral(cut(message, 1200))}</data>\nReturn JSON: {"reply": your result text, "learn": [] }.`;
  }
  return `${RULES}${langRule}\n${profile(g)}\nPermissions: ${perms}. Autonomy: bounded.\n${mem(relevantMemory)}\n<data kind="conversation">\n${turns(history.slice(-8), 400)}\n</data>\nOwner says: <data kind="owner_message">${neutral(message)}</data>\nReturn JSON: {"reply": your answer, "learn": [up to 2 items {"type":"episodic|semantic|procedural","text": short durable fact or lesson worth remembering}], "goal": optional new goal string only if the owner clearly asked to set one}.`;
}

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request, true)) return J({ error: 'forbidden' }, 403);
  /* The Workers AI binding is a brain in its own right: no key, no card, free allocation. It was already wired in
     _brain.js (env.AI -> askWorkers) but this gate refused the request before it could be reached, which is why the
     app still said the brain was not set up on a build that had one. */
  if (!env.AI && !env.GROQ_KEY && !env.GEMINI_KEY) return J({ error: 'brain_not_configured' }, 503);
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
  {
    const email = await who(request);
    const key = email ? 'u:' + await sha(email) : 'ip:' + await sha(request.headers.get('cf-connecting-ip') || 'x');
    const max = email ? LIMIT_USER : LIMIT_ANON, day = new Date().toISOString().slice(0, 10);
    try {
      const row = await env.DB.prepare('INSERT INTO usage (k,day,n) VALUES (?,?,1) ON CONFLICT(k,day) DO UPDATE SET n = n + 1 RETURNING n').bind(key, day).first();
      if (!row || !Number.isFinite(Number(row.n))) return J({ error: 'usage_unavailable' }, 503);
      if (row.n > max) return J({ error: email ? 'daily_limit' : 'anon_limit', limit: max, signed_in: !!email }, 429);
    } catch (e) { return J({ error: 'usage_unavailable' }, 503); }
    // Housekeeping: the usage table only needs today's rows; trim old days now and then.
    if (Math.random() < 0.02) {
      try { env.DB.prepare('DELETE FROM usage WHERE day < ?').bind(new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10)).run().catch(() => {}); } catch (e) {}
    }
  }
  /* The account's Workers AI free pool (10,000 neurons a day) is shared with three other DATUM products, so EON takes
     a small fixed share and counts it BEFORE the request goes out. Without this, EON's calls could be the ones another
     product gets refused for, and neither product would know why. A missing table must not take the brain down: the
     per-entity limit still applies. */
  /* 100 calls a day, from arithmetic rather than taste: one EON turn is roughly 1,000 input and 200 output tokens,
     and gpt-oss-20b costs 18,182 neurons per million input and 27,273 per million output, so a turn is about 24
     neurons. 100 turns is ~2,400 neurons, about a quarter of the shared 10,000-neuron Free pool, which leaves the
     rest for almahdy-store, aethonforge and lucid-aethon. Raise it only with a measurement, not a guess. */
  const ACCOUNT_CAP = brainCap(env);
  const day = new Date().toISOString().slice(0, 10);
  /* A demo session raises the wall for a fixed window and expires on its own. It is a deliberate act by the operator
     (one row in D1, see docs/brain-session-allowance.md), never a silent change to the cap: the product is filmed, and a take
     that runs into the wall would advertise the limit instead of the entity. */
  let sessionExtra = 0, sessionUntil = '';
/* SQLite's datetime() writes "2026-12-08 02:31:38": UTC, but with no zone marker. Date.parse reads that as LOCAL
     time, which in Cairo is two hours out and can make an open session look expired. Return real ISO UTC. */
  const isoUtc = (v) => { const s = String(v || ''); return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s) ? s.replace(' ', 'T') + 'Z' : s; };
  
  try {
    const now = new Date().toISOString();
    /* compare in JavaScript, not in SQL: a stored "2026-12-08 01:46" and a JS ISO "2026-12-08T01:46:10Z" sort
       differently as strings, which is exactly how a session allowance silently fails to apply */
    const rows = await env.DB.prepare('SELECT until, extra FROM brain_session_allowance').all();
    const nowMs = Date.now();
    (rows && rows.results ? rows.results : []).forEach((r) => {
      if (Date.parse(r.until) > nowMs) { sessionExtra += Number(r.extra) || 0; if (r.until > sessionUntil) sessionUntil = r.until; }
    });
    /* A session can never lift the day above the ceiling the share was priced at, whatever row someone writes. */
    sessionExtra = Math.min(sessionExtra, BRAIN_SESSION_MAX);
  } catch (e) { /* no table yet: no session allowance */ }
  try {
    const row = await env.DB.prepare('INSERT INTO brain_account_usage(day, calls) VALUES(?1, 1) ON CONFLICT(day) DO UPDATE SET calls = calls + 1 RETURNING calls').bind(day).first();
    if (row && Number(row.calls) > ACCOUNT_CAP + sessionExtra) return J({ error: 'account_allowance', cap: ACCOUNT_CAP + sessionExtra, extra: sessionExtra, until: isoUtc(sessionUntil) }, 429);
  } catch (e) { /* no table yet: fall through, the per-entity cap still holds */ }
  const r = await brain(env, prompt);
  /* one row per outcome, so a day can be counted: how many calls, how many refused, and why */
  try {
    await env.DB.prepare('INSERT INTO brain_outcomes(day, provider, model, ok, code, ts) VALUES(?1, ?2, ?3, ?4, ?5, ?6)')
      .bind(day, 'chain', '', r.error ? 0 : 1, r.error || 'ok', new Date().toISOString()).run();
  } catch (e) {}
  if (r.error) return J({ error: r.error }, r.error === 'brain_allowance' ? 429 : brainStatus(r.error));
  /* the effective cap travels with every answer so the app can show the number the account is actually allowed */
  return J({ ok: true, out: r.out, cap: ACCOUNT_CAP + sessionExtra, extra: sessionExtra, until: isoUtc(sessionUntil) });
}
export const onRequest = () => J({ error: 'method' }, 405);
