import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/api/federation/process.js';
const sender = '123e4567-e89b-42d3-a456-426614174000';
const key = Buffer.alloc(32, 1).toString('base64url');
const rows = [
  { event_id: 'e-bad', sender_public_id: sender, event_type: 'profile.updated', payload: JSON.stringify({ public_id: sender, display_name: 'Peer' }) },
  { event_id: 'e-ok', sender_public_id: sender, event_type: 'profile.updated', payload: 'not json' },
];
const writes = [];
let failBatch = true;
const DB = {
  prepare: (sql) => ({ bind: (...a) => ({ sql, a, all: async () => ({ results: rows }), run: async () => { writes.push({ sql, a }); return { meta: { changes: 1 } }; } }) }),
  batch: async () => { if (failBatch) throw new Error('transient db error'); return []; },
};
const env = { DB, FEDERATION_PROCESS_SECRET: 'p', FEDERATION_TRUSTED_KEYS: JSON.stringify({ [sender]: key }) };
const call = (auth) => onRequestPost({ request: new Request('https://eon.test/api/federation/process', { method: 'POST', headers: { authorization: auth } }), env });
let r = await call('Bearer wrong'); assert.equal(r.status, 401);
r = await call('Bearer p'); const d = await r.json();
assert.equal(d.results.find(x => x.event_id === 'e-bad').status, 'PROCESSING_ERROR');
assert.equal(d.results.find(x => x.event_id === 'e-ok').status, 'REJECTED', 'later events are still processed');
const requeue = writes.find(w => /SET received_at=/.test(w.sql) && w.a[1] === 'e-bad');
assert.ok(requeue, 'a failing event is moved to the back of the queue'); assert.ok(Math.abs(requeue.a[0] - Date.now()) < 5000);
assert.ok(!writes.some(w => /status='REJECTED'/.test(w.sql) && w.a.includes('e-bad')), 'a transient failure never rejects a valid event');
console.log('federation queue regression: 6 assertions passed');
