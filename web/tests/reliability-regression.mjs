import assert from 'node:assert/strict';
import { onRequestPut } from '../functions/api/sync.js';
import { onRequest as publicApi } from '../functions/api/v1/[[path]].js';

const originalFetch = globalThis.fetch;
globalThis.fetch = async () => new Response(JSON.stringify({ ok: true, email: 'tester@example.com' }), { status: 200, headers: { 'content-type': 'application/json' } });
const req = (url, method, body, extra = {}) => new Request(url, {
  method,
  headers: { origin: new URL(url).origin, authorization: 'Bearer test-session-token', ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...extra },
  body: body === undefined ? undefined : JSON.stringify(body),
});

try {
  // Sync rejects a malformed top-level payload before attempting a DB write.
  let r = await onRequestPut({ request: req('https://eon.test/api/sync', 'PUT', []), env: { DB: {} } });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error, 'bad_payload');

  // Sync converts D1 batch failure into a controlled 503.
  const db = { prepare: () => ({ bind: () => ({}) }), batch: async () => { throw new Error('simulated D1 outage'); } };
  r = await onRequestPut({ request: req('https://eon.test/api/sync', 'PUT', { items: [{ k: 'audit', upd: 1, v: 'test' }] }), env: { DB: db } });
  assert.equal(r.status, 503);
  assert.equal((await r.json()).error, 'sync_unavailable');

  // Public API does not continue if usage accounting cannot be confirmed.
  const key = 'eonk_' + 'a'.repeat(40);
  const hashBytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)));
  const hash = [...hashBytes].map(x => x.toString(16).padStart(2, '0')).join('');
  const entity = { id: 'eon_0123456789', name: 'Test', purpose: 'A test entity', traits: [], skills: [], goals: [], lifecycle: 'ACTIVE', genome: { version: '1' }, mem: [] };
  const apiDb = { prepare: (sql) => ({ bind: (...args) => ({ first: async () => sql.includes('SELECT owner') ? { owner: 'owner-hash' } : null, all: async () => ({ results: [{ k: 'e:eon_0123456789', v: JSON.stringify(entity) }] }), run: async () => ({}) }) }) };
  r = await publicApi({ request: new Request('https://eon.test/api/v1/entities/eon_0123456789/chat', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ message: 'hello' }) }), env: { DB: apiDb }, params: { path: ['entities', 'eon_0123456789', 'chat'] } });
  assert.equal(r.status, 503);
  assert.equal((await r.json()).error, 'usage_unavailable');

  console.log('RELIABILITY REGRESSION TESTS PASSED (3 assertions)');
} finally {
  globalThis.fetch = originalFetch;
}
