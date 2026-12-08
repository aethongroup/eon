// Every published EON artifact must ship a checksum named after itself, and that
// checksum must match the artifact's bytes. A combined checksum covering several
// files cannot be the only one: the download route serves one platform at a time.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const TOOL = new URL('../../tools/release-checksums.mjs', import.meta.url).pathname;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eon-ck-'));
const run = (...args) => spawnSync(process.execPath, [TOOL, ...args], { encoding: 'utf8' });

fs.writeFileSync(path.join(dir, 'EON-1.2.3-arm64.dmg'), 'arm64-bytes');
fs.writeFileSync(path.join(dir, 'EON-1.2.3-x64.dmg'), 'x64-bytes');
fs.writeFileSync(path.join(dir, 'EON-Setup.exe'), 'exe-bytes');

// write: one checksum per artifact, sha256sum format, plus an optional combined file
let r = run('write', dir, '--combined', 'EON-macOS.sha256');
assert.equal(r.status, 0, r.stderr);
for (const f of ['EON-1.2.3-arm64.dmg', 'EON-1.2.3-x64.dmg', 'EON-Setup.exe']) {
  const ck = fs.readFileSync(path.join(dir, f + '.sha256'), 'utf8');
  const want = createHash('sha256').update(f).digest('hex'); // placeholder, replaced below
  const hex = createHash('sha256').update(fs.readFileSync(path.join(dir, f))).digest('hex');
  assert.equal(ck, `${hex}  ${f}\n`, `${f}.sha256 names and hashes its own file`);
  assert.ok(!ck.includes('EON-macOS'), 'a per-file checksum never names another file');
}
assert.ok(fs.existsSync(path.join(dir, 'EON-macOS.sha256')), 'the combined file is additional, not instead');

// verify-dir: passes on good input
r = run('verify-dir', dir);
assert.equal(r.status, 0, r.stderr);

// a combined-only release (the defect) fails
const combinedOnly = fs.mkdtempSync(path.join(os.tmpdir(), 'eon-ck2-'));
fs.writeFileSync(path.join(combinedOnly, 'EON-9.9.9-arm64.dmg'), 'a');
fs.writeFileSync(path.join(combinedOnly, 'EON-9.9.9-x64.dmg'), 'b');
const both = ['EON-9.9.9-arm64.dmg', 'EON-9.9.9-x64.dmg']
  .map(f => `${createHash('sha256').update(fs.readFileSync(path.join(combinedOnly, f))).digest('hex')}  ${f}\n`).join('');
fs.writeFileSync(path.join(combinedOnly, 'EON-macOS.sha256'), both);
r = run('verify-dir', combinedOnly);
assert.equal(r.status, 1, 'a combined checksum alone is not enough');
assert.match(r.stderr, /no EON-9\.9\.9-arm64\.dmg\.sha256/);

// a checksum that names a different file fails
const wrongName = fs.mkdtempSync(path.join(os.tmpdir(), 'eon-ck3-'));
fs.writeFileSync(path.join(wrongName, 'EON-1.0.0-x64.dmg'), 'x');
fs.writeFileSync(path.join(wrongName, 'EON-1.0.0-x64.dmg.sha256'), `${createHash('sha256').update('y').digest('hex')}  EON-1.0.0-arm64.dmg\n`);
r = run('verify-dir', wrongName);
assert.equal(r.status, 1);
assert.match(r.stderr, /does not name EON-1\.0\.0-x64\.dmg/);

// bytes that changed after the checksum was written fail
fs.writeFileSync(path.join(dir, 'EON-Setup.exe'), 'tampered');
r = run('verify-dir', dir);
assert.equal(r.status, 1, 'a digest that no longer matches the bytes fails');
assert.match(r.stderr, /EON-Setup\.exe: digest mismatch/);

for (const d of [dir, combinedOnly, wrongName]) fs.rmSync(d, { recursive: true, force: true });
console.log('release checksums regression: per-artifact checksums written and verified, combined-only and mismatched checksums rejected');
