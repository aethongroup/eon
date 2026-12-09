import assert from 'node:assert/strict';
import { onRequestPost as relPost } from '../functions/api/relations.js';
import { onRequestPost as msgPost } from '../functions/api/messages.js';
const a = 'eon_0123456789', b = 'eon_abcdef0123';
const originalFetch = globalThis.fetch;
globalThis.fetch = async () => new Response(JSON.stringify({ ok: true, email: 'tester@example.com' }), { status: 200 });
const req = (url, body) => new Request(url, { method: 'POST', headers: { origin: 'https://eon.test', authorization: 'Bearer t', 'content-type': 'application/json' }, body: JSON.stringify(body) });
try {
  // A blocked pair cannot be reopened by requesting a different relation type.
  const mk = (blocked) => ({ prepare: (sql) => ({ bind: (...args) => ({
    first: async () => sql.includes('FROM kv') ? { k: args[1] } : sql.includes("status = 'BLOCKED'") ? (blocked ? { id: 'x' } : null) : { id: 'r', source_id: a, target_id: b, relation_type: 'peer', status: 'PENDING' },
    run: async () => ({ meta: { changes: 1 } }) }) }) });
  let r = await relPost({ request: req('https://eon.test/api/relations', { action: 'create', actor: a, peer: b, type: 'mentors' }), env: { DB: mk(true) } });
  assert.equal(r.status, 403); assert.equal((await r.json()).error, 'relation_blocked');
  r = await relPost({ request: req('https://eon.test/api/relations', { action: 'create', actor: a, peer: b, type: 'mentors' }), env: { DB: mk(false) } });
  assert.equal(r.status, 201);

  // Messages: daily ceiling per account.
  const msgDb = (n) => ({ prepare: (sql) => ({ bind: (...args) => ({
    first: async () => sql.includes('FROM kv') ? { k: args[1] } : sql.includes('entity_relations') ? { id: 'rel' } : { n },
    run: async () => ({}) }) }) });
  r = await msgPost({ request: req('https://eon.test/api/messages', { sender: a, recipient: b, body: 'hello' }), env: { DB: msgDb(1) } });
  assert.equal(r.status, 201);
  r = await msgPost({ request: req('https://eon.test/api/messages', { sender: a, recipient: b, body: 'hello' }), env: { DB: msgDb(301) } });
  assert.equal(r.status, 429); assert.equal((await r.json()).error, 'daily_message_limit');

  // Read receipts report what D1 really changed.
  const readDb = { prepare: (sql) => ({ bind: (...args) => ({ sql, first: async () => ({ k: 'e:' + args[1] }) }) }), batch: async (s) => s.map((_, i) => ({ meta: { changes: i === 0 ? 1 : 0 } })) };
  r = await msgPost({ request: req('https://eon.test/api/messages', { action: 'read', entity: b, message_ids: ['m1', 'm2'] }), env: { DB: readDb } });
  const d = await r.json(); assert.equal(d.marked, 1); assert.equal(d.requested, 2);
  console.log('relations/messages block + limit regression: 8 assertions passed');
} finally { globalThis.fetch = originalFetch; }
