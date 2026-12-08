import assert from 'node:assert/strict';
import { onRequestGet, onRequestPost } from '../functions/api/federation.js';
const originalFetch = globalThis.fetch;
globalThis.fetch = async () => new Response(JSON.stringify({ ok: true, email: 'federation@example.com' }), { status: 200 });
const entity = 'eon_0123456789'; const calls = []; let published = null; let active = false;
const db = { prepare(sql) { return { sql, args: [], bind(...args) { this.args = args; return this; },
  async first() { calls.push({ sql: this.sql, args: this.args });
    if (this.sql.includes('SELECT k FROM kv')) return { k: this.args[1] };
    if (this.sql.includes('SELECT public_id FROM entity_federation_profiles')) return published ? { public_id: published } : null;
    if (this.sql.includes('SELECT p.public_id, p.display_name')) return active ? { public_id: this.args[0], display_name: 'Public Entity', public_key: 'YWJjZA==', protocol: 'AETHON-FED/0.1' } : null;
    return null; },
  async all() { return { results: [] }; },
  async run() { calls.push({ sql: this.sql, args: this.args }); if (this.sql.includes('INSERT INTO entity_federation_profiles')) { published = this.args[2]; active = true; } if (this.sql.includes('active = 0')) active = false; return { success: true, meta: { changes: 1 } }; }
}; } };
const req = (url, method, body, origin = 'https://eon.test') => new Request(url, { method, headers: { origin, authorization: 'Bearer federation-token', 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
let r = await onRequestPost({ request: req('https://eon.test/api/federation', 'POST', { action: 'publish', entity_id: entity, display_name: 'Public Entity', public_key: 'YWJjZA==' }), env: { DB: db } });
assert.equal(r.status, 201); const id = (await r.json()).public_id; assert.ok(id);
r = await onRequestGet({ request: req('https://eon.test/api/federation?public_id=' + id, 'GET'), env: { DB: db } }); assert.equal(r.status, 200); assert.equal((await r.json()).profile.display_name, 'Public Entity');
r = await onRequestPost({ request: req('https://eon.test/api/federation', 'POST', { action: 'publish', entity_id: entity, display_name: 'x', public_key: 'bad key' }), env: { DB: db } }); assert.equal(r.status, 400);
r = await onRequestPost({ request: req('https://eon.test/api/federation', 'POST', { action: 'unpublish', entity_id: entity }), env: { DB: db } }); assert.equal(r.status, 200);
r = await onRequestGet({ request: req('https://eon.test/api/federation?public_id=' + id, 'GET'), env: { DB: db } }); assert.equal(r.status, 404);
r = await onRequestPost({ request: req('https://eon.test/api/federation', 'POST', { action: 'publish', entity_id: entity, display_name: 'x', public_key: 'YWJjZA==' }, 'https://evil.test'), env: { DB: db } }); assert.equal(r.status, 403);
assert.ok(calls.some(x => x.sql.includes('active = 0')));
globalThis.fetch = originalFetch;
console.log('federation regression: 6 assertions passed');
