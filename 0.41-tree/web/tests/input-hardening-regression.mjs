import assert from 'node:assert/strict';
import { readJson } from '../functions/_lib.js';
import { onRequestPut } from '../functions/api/sync.js';

const originalFetch = globalThis.fetch;
globalThis.fetch = async () => new Response(JSON.stringify({ ok: true, email: 'tester@example.com' }), {
  status: 200, headers: { 'content-type': 'application/json' },
});
const makeReq = (body, headers = {}) => new Request('https://eon.test/api/sync', {
  method: 'PUT',
  headers: { origin: 'https://eon.test', authorization: 'Bearer test-session-token', 'content-type': 'application/json', ...headers },
  body,
});

try {
  // A body without Content-Length is still bounded by its actual UTF-8 byte size.
  let parsed = await readJson(new Request('https://eon.test/x', { method: 'POST', body: JSON.stringify({ x: '1234567890' }) }), 8);
  assert.equal(parsed.error, 'payload_too_large');

  // Invalid sync records are rejected instead of silently skipped.
  const env = { DB: { prepare: () => { throw new Error('DB should not be reached'); } } };
  let r = await onRequestPut({ request: makeReq(JSON.stringify({ items: [{ k: 'not-a-valid-key', upd: 1, v: 'x' }] })), env });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error, 'bad_key');

  // Duplicate keys in one sync batch are rejected to avoid ambiguous last-write behavior.
  r = await onRequestPut({ request: makeReq(JSON.stringify({ items: [
    { k: 'audit', upd: 1, v: 'first' }, { k: 'audit', upd: 2, v: 'second' },
  ] })), env });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error, 'duplicate_key');

  // Timestamps must be safe non-negative integers.
  r = await onRequestPut({ request: makeReq(JSON.stringify({ items: [{ k: 'audit', upd: 'NaN', v: 'x' }] })), env });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error, 'bad_timestamp');

  console.log('INPUT HARDENING REGRESSION TESTS PASSED (4 assertions)');
} finally {
  globalThis.fetch = originalFetch;
}
