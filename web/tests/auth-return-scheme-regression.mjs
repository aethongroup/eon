// The sign-in code comes back through the app's own scheme. The desktop shell loads the app from
// file://, and the account backend refuses file:// returns outright (measured 2026-12-07:
// /api/auth/handoff?return=file:///... -> 400 bad_return), so the custom scheme is the only route in.
// Measured allowlist: aethonlucid:, aethonomniverse:, aethonprism:, aethonforge: -> 401 (accepted);
// eon://auth -> 400. EON sends aethoneon://auth and still accepts eon://auth.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(dir, '..', '..');
const require = createRequire(import.meta.url);
const { AUTH_SCHEMES, codeFromAuthUrl } = require(path.join(root, 'desktop', 'auth-return.js'));
const main = readFileSync(path.join(root, 'desktop', 'main.js'), 'utf8');
const preload = readFileSync(path.join(root, 'desktop', 'preload.js'), 'utf8');
const pkg = JSON.parse(readFileSync(path.join(root, 'desktop', 'package.json'), 'utf8'));
const auth = readFileSync(path.join(root, 'web', 'public', 'aethon-auth.js'), 'utf8');
const shim = readFileSync(path.join(root, 'android', 'www', 'native-shim.js'), 'utf8');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

const code = 'a'.repeat(64);
ok(AUTH_SCHEMES.includes('aethoneon'), 'aethoneon is a registered scheme');
ok(AUTH_SCHEMES.includes('eon'), 'the old eon scheme is still accepted');
ok(codeFromAuthUrl('aethoneon://auth?code=' + code) === code, 'reads the code from the product scheme');
ok(codeFromAuthUrl('eon://auth?code=' + code) === code, 'reads the code from the old scheme');
ok(codeFromAuthUrl('aethoneon://auth?code=' + code.toUpperCase()) === null, 'rejects a code that is not 64 lowercase hex');
ok(codeFromAuthUrl('aethoneon://auth?code=short') === null, 'rejects a short code');
ok(codeFromAuthUrl('file:///auth?code=' + code) === null, 'refuses file:// returns');
ok(codeFromAuthUrl('https://localhost/?code=' + code) === null, 'refuses an https return in the desktop shell');
ok(codeFromAuthUrl('aethonprism://auth?code=' + code) === null, 'refuses another product scheme');
ok(codeFromAuthUrl('') === null && codeFromAuthUrl(null) === null, 'empty input is not a code');

ok(/const ret = 'aethoneon:\/\/auth'/.test(main), 'the shell asks for the product scheme');
ok(/if \(app\.isPackaged\) \{ for \(const s of AUTH_SCHEMES\)/.test(main), 'the shell registers its schemes');
ok(/app\.on\('open-url'/.test(main), 'the shell handles open-url (macOS)');
ok(/app\.on\('second-instance', \(ev, argv\) => \{ deliverAuthCode\(urlIn\(argv\)\)/.test(main), 'the shell reads the url from a second launch');
ok(/webContents\.send\('auth:code', code\)/.test(main), 'the code reaches the renderer');
ok(/onCode: cb =>/.test(preload), 'the renderer can subscribe to the code');
ok(/desk\.onCode\(function \(c\) \{ A\.finish\(c\); \}\)/.test(auth), 'the auth script finishes the exchange with the delivered code');

const schemes = (pkg.build && pkg.build.protocols) || [];
ok(schemes.some(p => (p.schemes || []).includes('aethoneon')), 'the installer registers aethoneon://');
ok(schemes.some(p => (p.schemes || []).includes('eon')), 'the installer keeps eon://');

// Android: the sign-in page is opened in an external browser, so the code has to come back through
// the app's scheme (appUrlOpen); a ?code= landing on the app's own origin is finished on boot too.
ok(/aethoneon:\/\/auth/.test(shim), 'android asks for the product scheme');
ok(/addListener\('appUrlOpen'/.test(shim), 'android catches the scheme return');
ok(/bootCode/.test(shim), 'android finishes a code that lands on its own origin');
const manifest = readFileSync(path.join(root, 'android', 'android', 'app', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
ok(/android:scheme="aethoneon"/.test(manifest), 'the manifest declares the product scheme');


// Every local module the shell requires must ship inside the package. A require of a file that is not
// in the electron-builder "files" list crashes the packaged app at startup (measured: app.asar/main.js:5
// could not find ./auth-return, and the window never opened).
{
  const localReqs = [...main.matchAll(/require\('\.\/([A-Za-z0-9_.-]+)'\)/g)].map(m => m[1]);
  const listed = new Set(pkg.build.files.flatMap(f => f.split('/').pop() === '**' ? [] : [f.replace(/^\.\//, '')]));
  const missing = localReqs.filter(r => !listed.has(r) && !listed.has(r + '.js'));
  ok(localReqs.length >= 2, 'the shell requires its local helpers: ' + localReqs.join(', '));
  ok(missing.length === 0, 'every local module the shell requires ships in the package: missing ' + missing.join(', '));
}

console.log(`${n} assertions passed`);
