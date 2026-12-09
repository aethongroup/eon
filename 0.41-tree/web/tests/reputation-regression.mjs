import assert from 'node:assert/strict';
import { onRequestPost, onRequestGet } from '../functions/api/reputation.js';
const originalFetch = globalThis.fetch;
globalThis.fetch = async () => new Response(JSON.stringify({ ok: true, email: 'tester@example.com' }), { status: 200 });
const owner = 'eon_0123456789', peer = 'eon_abcdef0123';
const statements = [];
const db = {
  prepare(sql) { return { sql, args: [], bind(...args) { this.args = args; return this; },
    async first() {
      statements.push({ sql: this.sql, args: this.args });
      if (this.sql.includes('SELECT k FROM kv')) return { k: this.args[1] };
      if (this.sql.includes('SELECT id FROM entity_relations')) return { id: 'rel-1' };
      if (this.sql.includes('COUNT(*)')) return { ratings: 2, score: 4.5, positive: 2, negative: 0 };
      return null;
    },
    async run() { statements.push({ sql: this.sql, args: this.args }); return { success: true }; }
  }; }
};
const req = (url, method, body) => new Request(url, { method, headers: {
  origin: 'https://eon.test', authorization: 'Bearer regression-token', 'content-type': 'application/json'
}, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
let response = await onRequestPost({ request: req('https://eon.test/api/reputation', 'POST', { rater: owner, subject: peer, rating: 5 }), env: { DB: db } });
assert.equal(response.status, 200);
assert.equal((await response.json()).reputation.score, 4.5);
assert.ok(statements.some(x => x.sql.includes('ON CONFLICT(owner, rater_id, subject_id)')));
response = await onRequestPost({ request: req('https://eon.test/api/reputation', 'POST', { rater: owner, subject: peer, rating: 6 }), env: { DB: db } });
assert.equal(response.status, 400);
response = await onRequestPost({ request: req('https://eon.test/api/reputation', 'POST', { rater: owner, subject: owner, rating: 4 }), env: { DB: db } });
assert.equal(response.status, 400);
response = await onRequestGet({ request: req('https://eon.test/api/reputation?entity=' + peer, 'GET'), env: { DB: db } });
assert.equal(response.status, 200);
assert.equal((await response.json()).reputation.ratings, 2);
globalThis.fetch = originalFetch;
console.log('reputation regression: 8 assertions passed');
