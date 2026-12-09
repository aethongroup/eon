import assert from 'node:assert/strict';
import { rateHeaders, J } from '../functions/_lib.js';
import * as think from '../functions/api/think.js';
import { onRequest as publicApi } from '../functions/api/v1/[[path]].js';
const original = globalThis.fetch;
try {
  // Helper: window resets at the next 00:00 UTC; Retry-After only when over the limit.
  const noon = Date.UTC(2026, 11, 5, 12, 0, 0);
  let h = rateHeaders(100, 40, noon);
  assert.equal(h['x-ratelimit-limit'], '100'); assert.equal(h['x-ratelimit-remaining'], '60');
  assert.equal(h['x-ratelimit-reset'], String(Date.UTC(2026, 11, 6) / 1000)); assert.ok(!('retry-after' in h));
  h = rateHeaders(100, 101, noon); assert.equal(h['x-ratelimit-remaining'], '0'); assert.equal(h['retry-after'], String(12 * 3600));
  assert.equal(J({ a: 1 }, 200, { 'x-test': '1' }).headers.get('x-test'), '1');
  assert.equal(J({ a: 1 }).headers.get('x-content-type-options'), 'nosniff');

  // /api/think reports the quota, and sends Retry-After once it is exceeded.
  globalThis.fetch = async (url) => String(url).includes('aethongroup') ? new Response('{}', { status: 401 }) : new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"reply":"ok"}' }] } }] }), { status: 200 });
  const dbN = (n) => ({ prepare: () => ({ bind: () => ({ first: async () => ({ n }), run: async () => ({}) }) }) });
  const post = (n) => think.onRequestPost({ request: new Request('https://eon.test/api/think', { method: 'POST', headers: { origin: 'https://eon.test', 'content-type': 'application/json' }, body: JSON.stringify({ message: 'hi' }) }), env: { GEMINI_KEY: 'k', DB: dbN(n) } });
  let r = await post(5); assert.equal(r.status, 200); assert.equal(r.headers.get('x-ratelimit-limit'), '25'); assert.equal(r.headers.get('x-ratelimit-remaining'), '20');
  r = await post(26); assert.equal(r.status, 429); assert.ok(Number(r.headers.get('retry-after')) > 0 && Number(r.headers.get('retry-after')) <= 86400);

  // Public API: same headers, exposed to browsers through CORS.
  globalThis.fetch = async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"reply":"hello"}' }] } }] }), { status: 200 });
  const key = 'eonk_' + 'c'.repeat(40);
  const ent = { id: 'eon_0123456789', name: 'T', purpose: 'A test entity', traits: [], skills: [], goals: [], lifecycle: 'ACTIVE', genome: { version: '1' }, mem: [] };
  const api = (n) => ({ prepare: (sql) => ({ bind: () => ({ first: async () => sql.includes('SELECT owner') ? { owner: 'o' } : { n }, all: async () => ({ results: [{ k: 'e:' + ent.id, v: JSON.stringify(ent) }] }), run: async () => ({}) }) }) });
  const chat = (n) => publicApi({ request: new Request('https://eon.test/api/v1/entities/eon_0123456789/chat', { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ message: 'hi' }) }), env: { DB: api(n), GEMINI_KEY: 'k' }, params: { path: ['entities', 'eon_0123456789', 'chat'] } });
  r = await chat(10); assert.equal(r.status, 200); assert.equal(r.headers.get('x-ratelimit-limit'), '100'); assert.equal(r.headers.get('x-ratelimit-remaining'), '90');
  assert.match(r.headers.get('access-control-expose-headers'), /x-ratelimit-remaining/);
  r = await chat(101); assert.equal(r.status, 429); assert.ok(r.headers.get('retry-after'));
  console.log('rate limit regression: 17 assertions passed');
} finally { globalThis.fetch = original; }
