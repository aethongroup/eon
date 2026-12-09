import assert from 'node:assert/strict';
import fs from 'node:fs'; import { createRequire } from 'node:module';
const { isAllowedApiPath } = createRequire(import.meta.url)('../../desktop/api-paths.js');
const src = fs.readFileSync(new URL('../public/eon.js', import.meta.url), 'utf8');
// Every API route the front-end calls must be forwardable by the desktop bridge (it silently returned bad_path before).
const used = [...new Set([...src.matchAll(/['"`](\/api\/[a-z0-9\-/]+)/g)].map(m => m[1].replace(/\/$/, '')))];
assert.ok(used.length >= 10, 'found the API routes used by the app');
for (const p of used) assert.equal(isAllowedApiPath(p), true, 'desktop must allow ' + p);
for (const p of ['/api/federation/process', '/api/federation/delivery', '/api/../x', '/api/thinkx', '/other', '/api/federationx']) assert.equal(isAllowedApiPath(p), false, 'desktop must deny ' + p);
const pkg = JSON.parse(fs.readFileSync(new URL('../../desktop/package.json', import.meta.url), 'utf8'));
assert.ok(pkg.build.files.includes('api-paths.js'), 'api-paths.js ships in the packaged app');
assert.ok(!(pkg.dependencies || {})['puppeteer-core'], 'test-only puppeteer-core is not a runtime dependency');
console.log('desktop api paths regression: ' + (used.length + 9) + ' assertions passed');
