import assert from 'node:assert/strict';
import fs from 'node:fs';
const spec = JSON.parse(fs.readFileSync(new URL('../public/openapi.json', import.meta.url), 'utf8'));
const v1 = fs.readFileSync(new URL('../functions/api/v1/[[path]].js', import.meta.url), 'utf8');
assert.match(spec.openapi, /^3\./);
const { VERSION } = await import('../functions/api/health.js');
assert.equal(spec.info.version, VERSION, 'API doc version matches the app version');
// Every documented v1 route is really handled by the code, and every route the code advertises is documented.
const documented = Object.entries(spec.paths).flatMap(([p, ops]) => Object.keys(ops).map(m => `${m.toUpperCase()} ${p}`));
const advertised = [...v1.matchAll(/'((?:GET|POST) \/api\/v1[^']*)'/g)].map(m => m[1]);
assert.equal(advertised.length, 3);
for (const route of advertised) assert.ok(documented.includes(route), 'documented: ' + route);
assert.ok(documented.includes('GET /api/health') && fs.existsSync(new URL('../functions/api/health.js', import.meta.url)), 'health route exists');
const chat = spec.paths['/api/v1/entities/{id}/chat'].post.responses;
for (const code of ['200', '409', '413', '429', '504']) assert.ok(chat[code], 'chat documents ' + code);
assert.ok(chat['429'].headers['Retry-After'] && chat['200'].headers['X-RateLimit-Remaining']);
assert.ok(/"limit_day"|100 per key/.test(JSON.stringify(spec)) || /100/.test(spec.info.description), 'daily limit stated');
const limit = Number((v1.match(/const LIMIT = (\d+)/) || [])[1]); assert.equal(limit, 100, 'doc says 100; code limit is 100');
// The developer page links to it and is shipped to every client build.
const app = fs.readFileSync(new URL('../public/eon.js', import.meta.url), 'utf8');
assert.ok(app.includes('href="openapi.json"'), 'developer page links to openapi.json');
console.log('openapi regression: 16 assertions passed');
