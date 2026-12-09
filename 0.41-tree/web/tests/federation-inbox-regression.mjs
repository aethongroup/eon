import assert from 'node:assert/strict';
import { generateKeyPairSync, sign, createHash } from 'node:crypto';
import { onRequestPost } from '../functions/api/federation/inbox.js';
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const rawPublic = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
const b64 = b => Buffer.from(b).toString('base64url');
const sender = '123e4567-e89b-42d3-a456-426614174000';
const eventId = '123e4567-e89b-42d3-a456-426614174001';
const payload = { target: 'public-profile', detail: 'hello', nested: { z: 2, a: 1 } };
const canonical = v => v === null || typeof v !== 'object' ? JSON.stringify(v) : Array.isArray(v) ? '[' + v.map(canonical).join(',') + ']' : '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
const sha = s => createHash('sha256').update(s).digest('hex');
const now = Date.now(); const nonce = b64(Buffer.alloc(24, 7));
const payloadHash = sha(canonical(payload));
const message = `AETHON-FED/0.3\nPOST\n/api/federation/inbox\n${sender}\n${now}\n${nonce}\n${eventId}\nconnection.requested\n${payloadHash}`;
const signature = b64(sign(null, Buffer.from(message), privateKey));
const envelope = { sender_public_id: sender, event_id: eventId, event_type: 'connection.requested', timestamp: now, nonce, payload, signature };
const seenNonces = new Set(); const events = new Set();
const DB = { prepare(sql) { return { args: [], bind(...args) { this.args = args; return this; }, async run() {
  if (sql.includes('federation_inbox_nonces')) { const k = this.args[0] + ':' + this.args[1]; if (seenNonces.has(k)) throw new Error('UNIQUE constraint failed'); seenNonces.add(k); }
  if (sql.includes('federation_inbox_events')) { if (events.has(this.args[0])) throw new Error('UNIQUE constraint failed'); events.add(this.args[0]); }
  return { meta: { changes: 1 } };
} }; } };
const env = { DB, FEDERATION_TRUSTED_KEYS: JSON.stringify({ [sender]: b64(rawPublic) }) };
const request = body => new Request('https://node.example/api/federation/inbox', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
let r = await onRequestPost({ request: request(envelope), env }); assert.equal(r.status, 202);
r = await onRequestPost({ request: request(envelope), env }); assert.equal(r.status, 409);
const forged = { ...envelope, event_id: '123e4567-e89b-42d3-a456-426614174002', nonce: b64(Buffer.alloc(24, 8)), payload: { changed: true } };
r = await onRequestPost({ request: request(forged), env }); assert.equal(r.status, 401);
const unknown = { ...envelope, event_id: '123e4567-e89b-42d3-a456-426614174003', nonce: b64(Buffer.alloc(24, 9)) };
r = await onRequestPost({ request: request(unknown), env: { DB } }); assert.equal(r.status, 403);
const stale = { ...envelope, event_id: '123e4567-e89b-42d3-a456-426614174004', nonce: b64(Buffer.alloc(24, 10)), timestamp: now - 600000 };
r = await onRequestPost({ request: request(stale), env }); assert.equal(r.status, 401);
console.log('federation inbox regression: 5 assertions passed');
