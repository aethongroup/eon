/* The publish gate must never gate an asset that already exists under the version it is about to publish.
   If it does, a re-run validates the old asset and the publish step uploads a new one over it: the bytes at
   the public URL were never tested. This test proves tools/release-checksums.mjs gate refuses that, and that
   it still passes the two states that are safe (nothing published yet, or byte-identical already published).
   It runs a local server, so it needs no network and no release. */
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const tool = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../tools/release-checksums.mjs');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eon-gate-'));
const OLD = 'the installer from the first attempt\n';
const NEW = 'the installer built by this run\n';
fs.writeFileSync(path.join(dir, 'old.bin'), OLD);
fs.writeFileSync(path.join(dir, 'new.bin'), NEW);

const state = { bytes: OLD, status: 200 };
const server = http.createServer((req, res) => {
  if (req.url === '/boom') { res.writeHead(500); return res.end('nope'); }
  if (state.status === 404) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200); res.end(state.bytes);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const run = (...args) => new Promise(res => {
  const p = spawn(process.execPath, [tool, ...args], { encoding: 'utf8' });
  let out = '', err = '';
  p.stdout.on('data', d => out += d); p.stderr.on('data', d => err += d);
  p.on('close', code => res({ code, out, err }));
});

const fails = [];
const check = (name, cond, detail) => { if (!cond) fails.push(name + (detail ? ': ' + detail : '')); else console.log('ok', name); };

const g = (file, url) => run('gate', '--file', file, '--url', url);

// 1. a different asset already published under this version -> refuse
let r = await g(path.join(dir, 'new.bin'), `${base}/eon-android-v1.0.0/EON.apk`);
check('refuses when different bytes already sit at the publish URL', r.code === 1 && /already exists/.test(r.err), `exit ${r.code}: ${(r.err || r.out).slice(0, 160)}`);

// 2. the same bytes are already published -> nothing to publish, and nothing to gate
r = await g(path.join(dir, 'old.bin'), `${base}/eon-android-v1.0.0/EON.apk`);
check('passes when the published bytes are identical', r.code === 0 && /nothing to publish/.test(r.out), `exit ${r.code}: ${(r.err || r.out).slice(0, 160)}`);

// 3. nothing published yet -> clear to publish exactly these bytes
state.status = 404;
r = await g(path.join(dir, 'new.bin'), `${base}/eon-android-v1.0.0/EON.apk`);
check('passes when the publish URL is empty', r.code === 0 && /clear to publish/.test(r.out), `exit ${r.code}: ${(r.err || r.out).slice(0, 160)}`);

// 4. cannot read the URL -> refuse, never assume it is empty
r = await g(path.join(dir, 'new.bin'), `${base}/boom`);
check('refuses when it cannot see what is published', r.code === 1 && /cannot see/.test(r.err), `exit ${r.code}: ${(r.err || r.out).slice(0, 160)}`);

// 5. no local artifact -> refuse
r = await g(path.join(dir, 'missing.bin'), `${base}/eon-android-v1.0.0/EON.apk`);
check('refuses when the build file is missing', r.code === 1, `exit ${r.code}: ${(r.err || r.out).slice(0, 160)}`);

// 6. the digest it prints is the digest of the file it will publish
r = await g(path.join(dir, 'old.bin'), `${base}/eon-android-v1.0.0/EON.apk`);
const printed = (r.out.match(/local\s+\S+\s+([0-9a-f]{64})/) || [])[1];
const real = (await import('node:crypto')).createHash('sha256').update(OLD).digest('hex');
check('prints the digest of the exact file being published', printed === real, `${printed} vs ${real}`);

// 7. after publishing, the bytes must be the build that was gated
state.status = 200;
const crypto = await import('node:crypto');
const sha = t => crypto.createHash('sha256').update(t).digest('hex');
let rv = await run('verify-url', '--url', `${base}/eon-android-v1.0.0/EON.apk`, '--expect-sha256', sha(OLD));
check('accepts published bytes that match the gated build', rv.code === 0, `exit ${rv.code}: ${(rv.err || rv.out).slice(0, 160)}`);
rv = await run('verify-url', '--url', `${base}/eon-android-v1.0.0/EON.apk`, '--expect-sha256', sha(NEW));
check('rejects published bytes that are not the gated build', rv.code === 1 && /not the build that was gated/.test(rv.err), `exit ${rv.code}: ${(rv.err || rv.out).slice(0, 160)}`);

server.close();
fs.rmSync(dir, { recursive: true, force: true });
if (fails.length) { fails.forEach(f => console.error('FAIL ' + f)); process.exit(1); }
console.log('publish gate: refuses a pre-existing asset, passes only an empty or identical URL');
