import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const libSource = await readFile(resolve(here, '../functions/_lib.js'), 'utf8');
const libUrl = `data:text/javascript;base64,${Buffer.from(libSource).toString('base64')}`;
const { sameOrigin } = await import(libUrl);
const target = 'https://aethon-eon.pages.dev/api/think';
const req = (origin) => new Request(target, { method: 'POST', headers: origin === undefined ? {} : { origin } });

assert.equal(sameOrigin(req('https://aethon-eon.pages.dev'), true), true, 'same origin is accepted');
assert.equal(sameOrigin(req(undefined), true), false, 'missing Origin is rejected for mutations');
assert.equal(sameOrigin(req('https://attacker.example'), true), false, 'foreign host is rejected');
assert.equal(sameOrigin(req('http://aethon-eon.pages.dev'), true), false, 'foreign scheme is rejected');
assert.equal(sameOrigin(req('https://aethon-eon.pages.dev:8443'), true), false, 'foreign port is rejected');
assert.equal(sameOrigin(req(undefined)), true, 'read-only requests may omit Origin');
assert.equal(sameOrigin(req('https://attacker.example')), false, 'read-only requests still reject an explicit foreign Origin');

console.log('SECURITY REGRESSION TESTS PASSED (7 assertions)');
