import assert from 'node:assert/strict';
import { onRequestGet, onRequestPost } from '../functions/api/federation/connections.js';
import { sha } from '../functions/_lib.js';
const originalFetch = globalThis.fetch;
let email = 'alice@example.test';
globalThis.fetch = async () => new Response(JSON.stringify({ ok: true, email }), { status: 200 });
const A = '123e4567-e89b-42d3-a456-426614174000';
const B = '123e4567-e89b-42d3-a456-426614174001';
const CID = '123e4567-e89b-42d3-a456-426614174002';
const ownerA = await sha('alice@example.test'); const ownerB = await sha('bob@example.test');
const profiles = new Map([
  [A, { public_id: A, entity_id: 'eon_aaaaaaaaaa', owner: ownerA, active: 1, verified: 1, display_name: 'Alpha' }],
  [B, { public_id: B, entity_id: 'eon_bbbbbbbbbb', owner: ownerB, active: 1, verified: 1, display_name: 'Beta' }],
]);
let connection = null;
const db = { prepare(sql) { return { sql, args: [], bind(...args) { this.args = args; return this; },
  async first() {
    if (sql.includes('FROM entity_federation_profiles p LEFT JOIN')) {
      const [owner, entity] = this.args;
      for (const p of profiles.values()) if (p.owner === owner && p.entity_id === entity) return p;
      const id = this.args[0]; return profiles.get(id) || null;
    }
    if (sql.includes('SELECT connection_id, status FROM entity_federation_connections')) return connection ? { connection_id: connection.connection_id, status: connection.status } : null;
    if (sql.includes('SELECT connection_id, initiator_public_id')) return connection?.connection_id === this.args[0] ? connection : null;
    return null;
  },
  async all() { return { results: connection ? [{ ...connection, initiator_name: 'Alpha', recipient_name: 'Beta' }] : [] }; },
  async run() {
    if (sql.includes('INSERT INTO entity_federation_connections')) connection = { connection_id: this.args[0], initiator_public_id: this.args[1], recipient_public_id: this.args[2], status: 'PENDING' };
    if (sql.includes('UPDATE entity_federation_connections')) { if (connection?.connection_id === this.args[2] && connection.status === 'PENDING') { connection.status = this.args[0]; return { meta: { changes: 1 } }; } return { meta: { changes: 0 } }; }
    return { meta: { changes: 1 } };
  }
}; } };
const req = (url, method, body, origin = 'https://eon.test') => new Request(url, { method, headers: { origin, authorization: 'Bearer test-token-' + email, 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const env = { DB: db };
let r = await onRequestPost({ request: req('https://eon.test/api/federation/connections', 'POST', { action: 'request', entity_id: 'eon_aaaaaaaaaa', target_public_id: B }), env });
assert.equal(r.status, 201); const created = await r.json(); assert.equal(created.status, 'PENDING');
r = await onRequestPost({ request: req('https://eon.test/api/federation/connections', 'POST', { action: 'request', entity_id: 'eon_aaaaaaaaaa', target_public_id: B }), env }); assert.equal(r.status, 409);
r = await onRequestPost({ request: req('https://eon.test/api/federation/connections', 'POST', { action: 'accept', entity_id: 'eon_aaaaaaaaaa', connection_id: created.connection_id }), env }); assert.equal(r.status, 403);
email = 'bob@example.test';
r = await onRequestPost({ request: req('https://eon.test/api/federation/connections', 'POST', { action: 'accept', entity_id: 'eon_bbbbbbbbbb', connection_id: created.connection_id }), env }); assert.equal(r.status, 200); assert.equal((await r.json()).status, 'ACCEPTED');
r = await onRequestGet({ request: req('https://eon.test/api/federation/connections?entity_id=eon_bbbbbbbbbb', 'GET'), env }); assert.equal(r.status, 200); assert.equal((await r.json()).connections.length, 1);
r = await onRequestPost({ request: req('https://eon.test/api/federation/connections', 'POST', { action: 'accept', entity_id: 'eon_bbbbbbbbbb', connection_id: created.connection_id }, 'https://evil.test'), env }); assert.equal(r.status, 403);
profiles.get(B).verified = 0;
email = 'alice@example.test';
r = await onRequestPost({ request: req('https://eon.test/api/federation/connections', 'POST', { action: 'request', entity_id: 'eon_aaaaaaaaaa', target_public_id: B }), env }); assert.equal(r.status, 403);
globalThis.fetch = originalFetch;
console.log('federation connections regression: 7 assertions passed');
