import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/api/federation/delivery.js';
const original = globalThis.fetch;
const envelope = { sender_public_id: '11111111-1111-4111-8111-111111111111', event_id: '22222222-2222-4222-8222-222222222222', event_type: 'connection.requested', timestamp: 1, nonce: 'n'.repeat(24), payload: { a: 1 }, signature: 's' };
let sent = null;
const run = async (envelopeColumn, remote) => {
  sent = null; globalThis.fetch = async (url, opts) => { sent = { url, opts }; return remote; };
  const db = { prepare: (sql) => ({ bind: () => ({ all: async () => ({ results: [{ delivery_id: 'd1', target_origin: 'https://peer.example', event_id: 'e', envelope: envelopeColumn, attempts: 0 }] }), run: async () => ({ meta: { changes: 1 } }) }) }) };
  const r = await onRequestPost({ request: new Request('https://eon.test/api/federation/delivery', { method: 'POST', headers: { authorization: 'Bearer s3cret' } }), env: { DB: db, FEDERATION_DELIVERY_SECRET: 's3cret' } });
  return r.json();
};
try {
  // The outbox stores JSON text; the peer's inbox needs the envelope OBJECT as the request body.
  let d = await run(JSON.stringify(envelope), new Response('{}', { status: 202 }));
  assert.equal(d.results[0].status, 'DELIVERED');
  assert.equal(sent.url, 'https://peer.example/api/federation/inbox');
  const body = JSON.parse(sent.opts.body);
  assert.equal(typeof body, 'object'); assert.equal(body.event_id, envelope.event_id); assert.equal(body.signature, 's');
  assert.equal(sent.opts.redirect, 'manual', 'redirects are not followed');
  // An object column (other drivers) is also sent correctly.
  await run(envelope, new Response('{}', { status: 202 })); assert.equal(JSON.parse(sent.opts.body).event_id, envelope.event_id);
  // A redirect from the peer is a failure, not something to follow.
  d = await run(JSON.stringify(envelope), new Response(null, { status: 302 })); assert.notEqual(d.results[0].status, 'DELIVERED');
  // 5xx retries, 4xx (not 429) is terminal.
  d = await run(JSON.stringify(envelope), new Response('x', { status: 503 })); assert.equal(d.results[0].status, 'RETRY');
  d = await run(JSON.stringify(envelope), new Response('x', { status: 400 })); assert.equal(d.results[0].status, 'FAILED');
  // Wrong secret is refused.
  const r = await onRequestPost({ request: new Request('https://eon.test/x', { method: 'POST', headers: { authorization: 'Bearer nope' } }), env: { DB: {}, FEDERATION_DELIVERY_SECRET: 's3cret' } });
  assert.equal(r.status, 401);
  console.log('federation delivery regression: 11 assertions passed');
} finally { globalThis.fetch = original; }
