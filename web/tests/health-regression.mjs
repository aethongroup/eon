import assert from 'node:assert/strict';
import { onRequestGet, VERSION } from '../functions/api/health.js';
let r = await onRequestGet({ env: { DB: { prepare: () => ({ first: async () => ({ up: 1 }) }) }, GEMINI_KEY: 'secret-value' } });
let d = await r.json(); assert.equal(r.status, 200); assert.equal(d.ok, true); assert.equal(d.build, VERSION); assert.match(d.version, /^\d+\.\d+\.\d+$/); assert.equal(d.checks.database, 'ok');
assert.ok(!JSON.stringify(d).includes('secret-value'), 'never leaks secrets');
r = await onRequestGet({ env: { DB: { prepare: () => ({ first: async () => { throw new Error('down'); } }) } } });
assert.equal(r.status, 503); assert.equal((await r.json()).checks.database, 'error');
r = await onRequestGet({ env: {} }); assert.equal(r.status, 503);
console.log('health regression: 8 assertions passed');
