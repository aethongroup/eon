/* The shared daily reservation on BOTH routes that can spend the account's AI allowance.
   What this measures: the counter is read and written before the model call, an exhausted or
   unreadable counter refuses with a distinct code and ZERO model calls, and the two routes
   share one counter instead of each keeping its own. The last block is the planted control:
   the old fail-open shape, run against the same broken store, which must come back 200. */
import assert from 'node:assert/strict';
import * as think from '../functions/api/think.js';
import { onRequest as publicApi } from '../functions/api/v1/[[path]].js';

const originalFetch = globalThis.fetch;
let modelCalls = 0, providerDown = false;
globalThis.fetch = async (url, opts) => {
  if (/aethongroup|datumhq/.test(String(url))) return new Response('{}', { status: 401 });
  if (providerDown) return new Response('{"error":"upstream"}', { status: 500 });
  modelCalls++;
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"reply":"ok"}' }] } }] }), { status: 200 });
};

const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
const ENTITY = { id: 'eon_0123456789', name: 'T', purpose: 'A test entity', traits: [], skills: [], goals: [], lifecycle: 'ACTIVE', genome: { version: '1' }, mem: [] };

function makeDb(opts = {}) {
  const state = { account: new Map(), usage: new Map(), session: opts.session || [], broken: !!opts.broken, malformed: !!opts.malformed, reservations: 0 };
  const handle = (sql, args) => {
    const q = norm(sql);
    if (/^SELECT until, extra FROM brain_session_allowance/.test(q)) return { results: state.session };
    if (/^INSERT INTO brain_account_usage/.test(q)) {
      state.reservations++;
      if (state.broken) throw new Error('d1 unavailable');
      if (state.malformed) return null;
      const day = args[0], cap = Number(args[1]);
      const cur = state.account.get(day) || 0;
      if (cur >= cap) return null;
      state.account.set(day, cur + 1);
      return { calls: cur + 1 };
    }
    if (/^SELECT calls FROM brain_account_usage/.test(q)) {
      if (state.malformed) return { calls: 'x' };
      const v = state.account.get(args[0]);
      return v === undefined ? null : { calls: v };
    }
    if (/^INSERT INTO usage/.test(q)) { const k = args[0] + ':' + args[1]; const n = (state.usage.get(k) || 0) + 1; state.usage.set(k, n); return { n }; }
    if (/^INSERT INTO brain_outcomes/.test(q)) return {};
    if (/^DELETE FROM usage/.test(q)) return {};
    if (/^SELECT owner FROM apikeys/.test(q)) return { owner: 'o' };
    if (/^UPDATE apikeys/.test(q)) return {};
    if (/^SELECT k, v FROM kv/.test(q)) return { results: [{ k: 'e:' + ENTITY.id, v: JSON.stringify(ENTITY) }] };
    throw new Error('fixture saw SQL it does not model: ' + q);
  };
  const stmt = (sql) => {
    const build = (args) => ({ first: async () => handle(sql, args), all: async () => handle(sql, args), run: async () => handle(sql, args) });
    return Object.assign(build([]), { bind: (...a) => build(a) });
  };
  return { state, db: { prepare: stmt } };
}

const thinkReq = () => new Request('https://eon.test/api/think', { method: 'POST', headers: { origin: 'https://eon.test', 'content-type': 'application/json' }, body: JSON.stringify({ message: 'hi' }) });
const apiReq = () => new Request('https://eon.test/api/v1/entities/' + ENTITY.id + '/chat', { method: 'POST', headers: { authorization: 'Bearer eonk_' + 'b'.repeat(40) }, body: JSON.stringify({ message: 'hi' }) });
const envFor = (db, cap) => ({ GEMINI_KEY: 'k', DB: db, BRAIN_ACCOUNT_CAP: String(cap) });
const say = async (r) => ({ status: r.status, body: await r.json() });

let checks = 0;
const ok = (cond, msg) => { assert(cond, msg); checks++; };
try {
  /* 1. The boundary, walked one call at a time: cap 2 means N-1, N, then refuse - and the refuse spends nothing. */
  {
    const { state, db } = makeDb();
    const env = envFor(db, 2);
    let r = await say(await think.onRequestPost({ request: thinkReq(), env }));
    ok(r.status === 200 && r.body.shared_remaining_today === 1, 'call 1 of 2 answers and reports 1 left, got ' + JSON.stringify(r));
    ok(modelCalls === 1, 'call 1 reached the model once');
    r = await say(await think.onRequestPost({ request: thinkReq(), env }));
    ok(r.status === 200 && r.body.shared_remaining_today === 0, 'call 2 of 2 answers and reports 0 left, got ' + JSON.stringify(r));
    ok(modelCalls === 2, 'call 2 reached the model');
    r = await say(await think.onRequestPost({ request: thinkReq(), env }));
    ok(r.status === 429 && r.body.error === 'account_allowance', 'call 3 of 2 is refused as the account wall, got ' + JSON.stringify(r));
    ok(r.body.shared_remaining_today === 0 && r.body.cap === 2, 'the refusal carries the cap and zero remaining');
    ok(modelCalls === 2, 'the refused call spent no model call, model calls are ' + modelCalls);
    ok(state.account.get(new Date().toISOString().slice(0, 10)) === 2, 'the counter is exactly the cap, not cap+1');
  }

  /* 2. The two routes share one counter: the developer API cannot spend past a wall the chat route already reached. */
  {
    const { db } = makeDb();
    const env = envFor(db, 2);
    let r = await say(await publicApi({ request: apiReq(), env, params: { path: ['entities', ENTITY.id, 'chat'] } }));
    ok(r.status === 200 && r.body.shared_remaining_today === 1, 'the developer API reserves from the same counter, got ' + JSON.stringify(r));
    ok(r.body.remaining_today === 99, 'the per-key remainder is still reported separately and unchanged, got ' + r.body.remaining_today);
    ok(modelCalls === 3, 'the developer API call reached the model once');
    await think.onRequestPost({ request: thinkReq(), env });
    r = await say(await publicApi({ request: apiReq(), env, params: { path: ['entities', ENTITY.id, 'chat'] } }));
    ok(r.status === 429 && r.body.error === 'account_allowance', 'after the chat route spends the second call the API is refused, got ' + JSON.stringify(r));
    ok(modelCalls === 4, 'the refused API call spent no model call');
  }

  /* 3. An unreadable counter fails CLOSED, with its own code, before any model call. */
  {
    const { db } = makeDb({ broken: true });
    const before = modelCalls;
    const r = await say(await think.onRequestPost({ request: thinkReq(), env: envFor(db, 2) }));
    ok(r.status === 503 && r.body.error === 'account_quota_unavailable', 'a broken counter refuses as account_quota_unavailable, got ' + JSON.stringify(r));
    ok(modelCalls === before, 'a broken counter spent no model call');
    ok(r.body.ok === undefined && r.body.cap === undefined, 'the refusal claims no allowance it could not read');
  }

  /* 4. A malformed counter row is not treated as zero and not treated as room. */
  {
    const { db } = makeDb({ malformed: true });
    const before = modelCalls;
    const r = await say(await think.onRequestPost({ request: thinkReq(), env: envFor(db, 2) }));
    ok(r.status === 503 && r.body.error === 'account_quota_unavailable', 'a malformed counter refuses closed, got ' + JSON.stringify(r));
    ok(modelCalls === before, 'a malformed counter spent no model call');
  }

  /* 5. "You have used your calls" and "the model is unavailable" are different answers. */
  {
    const { db } = makeDb();
    const env = envFor(db, 2);
    providerDown = true;
    const before = modelCalls;
    const r = await say(await think.onRequestPost({ request: thinkReq(), env }));
    providerDown = false;
    ok(r.body.error !== 'account_allowance', 'a provider failure is not reported as the account wall, got ' + JSON.stringify(r));
    ok(r.body.cap === 2 && r.body.shared_remaining_today === 1, 'a failed call still returns the reserved snapshot, got ' + JSON.stringify(r.body));
    ok(modelCalls === before, 'the fixture counts only real model calls');
    const second = await say(await think.onRequestPost({ request: thinkReq(), env }));
    ok(second.status === 200 && second.body.shared_remaining_today === 0, 'the failed turn was not refunded, so the next reply reports 0 left, got ' + JSON.stringify(second));
  }

  /* 6. Planted control: the shipped fail-open shape, against the same broken store, must come back 200.
        If this control ever fails, the fixture has stopped being able to see the defect and the rest proves nothing. */
  {
    async function failOpenShape(env) {
      const day = new Date().toISOString().slice(0, 10);
      try {
        const row = await env.DB.prepare('INSERT INTO brain_account_usage(day, calls) VALUES(?1, 1) ON CONFLICT(day) DO UPDATE SET calls = calls + 1 RETURNING calls').bind(day).first();
        if (row && Number(row.calls) > Number(env.BRAIN_ACCOUNT_CAP || 14)) return { status: 429 };
      } catch (e) { /* the old code swallowed this and carried on */ }
      return { status: 200 };
    }
    const { db } = makeDb({ broken: true });
    const control = await failOpenShape(envFor(db, 2));
    ok(control.status === 200, 'control: the old shape passes on a broken counter, which is the defect');
    const real = await say(await think.onRequestPost({ request: thinkReq(), env: envFor(db, 2) }));
    ok(real.status === 503, 'the same broken counter is refused by the shipped path');
  }

  console.log('brain quota regression: ' + checks + ' assertions passed across 6 blocks (N-1/N/N+1, shared counter on both routes, broken store, malformed row, provider-vs-wall, planted fail-open control)');
} finally { globalThis.fetch = originalFetch; }
