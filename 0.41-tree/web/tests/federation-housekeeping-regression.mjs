import assert from 'node:assert/strict';
import { generateKeyPairSync, sign, createHash } from 'node:crypto';
import { onRequestPost } from '../functions/api/federation/inbox.js';
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const rawPublic = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
const b64 = b => Buffer.from(b).toString('base64url');
const sender = '123e4567-e89b-42d3-a456-426614174000';
const canonical = v => v === null || typeof v !== 'object' ? JSON.stringify(v) : Array.isArray(v) ? '[' + v.map(canonical).join(',') + ']' : '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
const envelopeFor = (n) => {
  const now = Date.now(), nonce = b64(Buffer.alloc(24, n)), eventId = '123e4567-e89b-42d3-a456-4266141740' + String(10 + n), payload = { hello: n };
  const message = `AETHON-FED/0.3\nPOST\n/api/federation/inbox\n${sender}\n${now}\n${nonce}\n${eventId}\nconnection.requested\n${createHash('sha256').update(canonical(payload)).digest('hex')}`;
  return { sender_public_id: sender, event_id: eventId, event_type: 'connection.requested', timestamp: now, nonce, payload, signature: b64(sign(null, Buffer.from(message), privateKey)) };
};
const req = body => new Request('https://node.example/api/federation/inbox', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const make = (failPurge) => { const log = []; return { log, env: { FEDERATION_TRUSTED_KEYS: JSON.stringify({ [sender]: b64(rawPublic) }), DB: { prepare: (sql) => ({ bind: (...a) => ({ run: async () => { log.push({ sql, a }); if (failPurge && /^DELETE/.test(sql)) throw new Error('db hiccup'); return { meta: { changes: 1 } }; } }) }) } } }; };
let { log, env } = make(false);
let r = await onRequestPost({ request: req(envelopeFor(1)), env }); assert.equal(r.status, 202);
const purge = log.find(x => /DELETE FROM federation_inbox_nonces WHERE expires_at/.test(x.sql));
assert.ok(purge, 'expired nonces are purged'); assert.ok(Math.abs(purge.a[0] - Date.now()) < 5000);
assert.ok(log.findIndex(x => /^DELETE/.test(x.sql)) < log.findIndex(x => /INSERT INTO federation_inbox_nonces/.test(x.sql)), 'purge runs before the insert');
// A failing purge never blocks a valid event.
({ env } = make(true)); r = await onRequestPost({ request: req(envelopeFor(2)), env }); assert.equal(r.status, 202);
// Unsigned or untrusted traffic causes no database work at all.
({ log, env } = make(false)); const bad = envelopeFor(3); bad.signature = b64(Buffer.alloc(64)); r = await onRequestPost({ request: req(bad), env }); assert.equal(r.status, 401); assert.equal(log.length, 0);
console.log('federation housekeeping regression: 6 assertions passed');
