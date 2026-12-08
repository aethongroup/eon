import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/api/federation/process.js';
const sender = '123e4567-e89b-42d3-a456-426614174000';
const recipient = '123e4567-e89b-42d3-a456-426614174001';
const eventId = '123e4567-e89b-42d3-a456-426614174002';
const publicKey = Buffer.alloc(32, 3).toString('base64url');
let events = [{ event_id: eventId, sender_public_id: sender, event_type: 'profile.updated', payload: JSON.stringify({ public_id: sender, display_name: 'Remote Entity', protocol: 'AETHON-FED/0.3' }) }];
const writes = [];
const DB = {
  prepare(sql) { return { sql, args: [], bind(...args) { this.args = args; return this; },
    async all() { return { results: events }; },
    async first() { if (sql.includes('entity_federation_profiles')) return { public_id: recipient }; return null; },
    async run() { writes.push({ sql, args: this.args }); return { meta: { changes: 1 } }; }
  }; },
  async batch(stmts) { for (const stmt of stmts) { writes.push({ sql: stmt.sql, args: stmt.args }); } return stmts.map(() => ({ meta: { changes: 1 } })); }
};
const env = { DB, FEDERATION_PROCESS_SECRET: 'test-secret', FEDERATION_TRUSTED_KEYS: JSON.stringify({ [sender]: publicKey }), FEDERATION_ALLOWED_NODES: JSON.stringify(['https://remote.example']) };
const request = (authorization = 'Bearer test-secret') => new Request('https://node.example/api/federation/process', { method: 'POST', headers: { authorization } });
let response = await onRequestPost({ request: request('Bearer wrong'), env });
assert.equal(response.status, 401);
response = await onRequestPost({ request: request(), env });
assert.equal(response.status, 200);
let body = await response.json();
assert.equal(body.processed, 1);
assert.equal(body.results[0].status, 'PROCESSED');
assert.ok(writes.some(x => x.sql.includes('federation_remote_profiles')));
assert.ok(writes.some(x => x.sql.includes("status='PROCESSED'")));
// A trusted sender may request a connection only to an active verified local profile.
events = [{ event_id: '123e4567-e89b-42d3-a456-426614174004', sender_public_id: sender, event_type: 'connection.requested', payload: JSON.stringify({ connection_id: '123e4567-e89b-42d3-a456-426614174005', recipient_public_id: recipient, initiator_display_name: 'Remote Entity', node_origin: 'https://remote.example' }) }];
response = await onRequestPost({ request: request(), env });
body = await response.json();
assert.equal(body.results[0].status, 'PROCESSED');
assert.ok(writes.some(x => x.sql.includes('INSERT INTO federation_remote_connections')));
assert.ok(writes.some(x => x.sql.includes('node_origin') && x.args.includes('https://remote.example')));
// A malformed event is explicitly rejected rather than silently applied.
events = [{ event_id: '123e4567-e89b-42d3-a456-426614174003', sender_public_id: sender, event_type: 'profile.updated', payload: JSON.stringify({ public_id: recipient, display_name: '' }) }];
response = await onRequestPost({ request: request(), env });
body = await response.json();
assert.equal(body.results[0].status, 'REJECTED');
assert.ok(writes.some(x => x.sql.includes("status='REJECTED'")));
console.log('federation processing regression: 10 assertions passed');
