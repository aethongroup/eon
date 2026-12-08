import assert from 'node:assert/strict';
import { onRequestPut } from '../functions/api/federation.js';
const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const pub = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
const b64 = b => Buffer.from(b).toString('base64url');
const publicId = '123e4567-e89b-42d3-a456-426614174000';
const challengeId = '123e4567-e89b-42d3-a456-426614174001';
let challenge = null, verified = null, deleted = false;
const db = { prepare(sql) { return { args: [], bind(...a) { this.args = a; return this; },
  async first() {
    if (sql.includes('SELECT public_id, public_key, active')) return { public_id: publicId, public_key: b64(pub), active: 1 };
    if (sql.includes('SELECT challenge_id, public_id')) return challenge;
    return null;
  }, async run() {
    if (sql.includes('INSERT INTO entity_federation_challenges')) challenge = { challenge_id: this.args[0], public_id: this.args[1], nonce: this.args[2], expires_at: this.args[3] };
    if (sql.includes('INSERT INTO entity_federation_verifications')) verified = this.args;
    if (sql.includes('DELETE FROM entity_federation_challenges')) deleted = true;
    return { success: true };
  } }; } };
const req = body => new Request('https://eon.test/api/federation', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
let r = await onRequestPut({ request: req({ action: 'challenge', public_id: publicId }), env: { DB: db } });
assert.equal(r.status, 200); const c = await r.json(); assert.ok(c.nonce && c.challenge_id);
const signature = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, pair.privateKey, new TextEncoder().encode(c.signing_message)));
r = await onRequestPut({ request: req({ action: 'verify', public_id: publicId, challenge_id: c.challenge_id, signature: b64(signature) }), env: { DB: db } });
assert.equal(r.status, 200); assert.equal((await r.json()).verified, true); assert.ok(verified); assert.equal(deleted, true);
challenge = { challenge_id: challengeId, public_id: publicId, nonce: 'wrong', expires_at: Date.now() + 60000 };
r = await onRequestPut({ request: req({ action: 'verify', public_id: publicId, challenge_id: challengeId, signature: b64(signature) }), env: { DB: db } });
assert.equal(r.status, 401);
challenge = { challenge_id: challengeId, public_id: publicId, nonce: 'x', expires_at: Date.now() - 1 };
r = await onRequestPut({ request: req({ action: 'verify', public_id: publicId, challenge_id: challengeId, signature: b64(signature) }), env: { DB: db } });
assert.equal(r.status, 410);
console.log('federation proof regression: 8 assertions passed');
