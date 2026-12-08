#!/usr/bin/env node
// Per-artifact checksums for EON release artifacts.
//
// One checksum file per artifact, named after the artifact (<file>.sha256), in
// sha256sum format. A combined file is allowed but can never be the only one:
// the download route serves one platform at a time, and a checksum naming a
// different file verifies nothing while looking authoritative.
//
//   node tools/release-checksums.mjs write <dir> [--combined <name>]
//   node tools/release-checksums.mjs verify-dir <dir>
//   node tools/release-checksums.mjs verify --repo <owner/repo> --tag <tag> [--only <substr>]
//   node tools/release-checksums.mjs routes [--origin https://aethon-dl.aethongroup.workers.dev]
//
// verify and routes hash the real bytes they fetch. They never report success
// because a checksum file exists.
//
// gate is the pre-publish check: it refuses when a different asset already sits
// at the exact URL this build would publish to, so a re-run can never validate
// one build and ship another. Pass --expect-sha256 to verify to require that the
// published bytes are the digest of the build that was gated.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ARTIFACT = /\.(dmg|exe|AppImage|deb|apk|msi|zip|tar\.gz)$/i;
const isArtifact = n => ARTIFACT.test(n) && !/\.sha256$/i.test(n);
const fmt = (hex, name) => `${hex}  ${name}\n`;

async function hashFile(p) {
  const h = createHash('sha256');
  await new Promise((res, rej) => {
    const s = fs.createReadStream(p);
    s.on('data', c => h.update(c));
    s.on('end', res);
    s.on('error', rej);
  });
  return h.digest('hex');
}

async function hashUrl(url) {
  const r = await fetch(url, { redirect: 'follow' });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
  const h = createHash('sha256');
  for await (const chunk of r.body) h.update(chunk);
  return h.digest('hex');
}

// "<digest>  <name>" (sha256sum) or a bare digest is accepted.
function parseChecksum(text, name) {
  const lines = String(text).split('\n').map(l => l.trim()).filter(Boolean);
  for (const l of lines) {
    const m = l.match(/^([0-9a-f]{64})\s+\*?(.+)$/i);
    if (m && m[2].trim() === name) return m[1].toLowerCase();
  }
  const bare = lines.find(l => /^[0-9a-f]{64}$/i.test(l));
  if (bare && lines.length === 1) return bare.toLowerCase();
  return null;
}

function writeCmd(dir, opts) {
  const files = fs.readdirSync(dir).filter(isArtifact).sort();
  if (!files.length) throw new Error(`no artifacts in ${dir}`);
  const all = [];
  for (const f of files) {
    const digest = fs.readFileSync(path.join(dir, f));
    const hex = createHash('sha256').update(digest).digest('hex');
    fs.writeFileSync(path.join(dir, f + '.sha256'), fmt(hex, f));
    all.push(fmt(hex, f));
    console.log('wrote', f + '.sha256');
  }
  if (opts.combined) {
    fs.writeFileSync(path.join(dir, opts.combined), all.join(''));
    console.log('wrote', opts.combined, '(combined, additional to the per-file ones)');
  }
}

function verifyDir(dir) {
  const files = fs.readdirSync(dir).filter(isArtifact).sort();
  const problems = [];
  for (const f of files) {
    const ck = path.join(dir, f + '.sha256');
    if (!fs.existsSync(ck)) { problems.push(`${f}: no ${f}.sha256`); continue; }
    const want = parseChecksum(fs.readFileSync(ck, 'utf8'), f);
    if (!want) { problems.push(`${f}: ${f}.sha256 does not name ${f}`); continue; }
    const got = createHash('sha256').update(fs.readFileSync(path.join(dir, f))).digest('hex');
    if (got !== want) problems.push(`${f}: digest mismatch (file ${got.slice(0, 12)}…, checksum ${want.slice(0, 12)}…)`);
    else console.log('ok', f, got.slice(0, 16) + '…');
  }
  for (const f of fs.readdirSync(dir).filter(n => n.endsWith('.sha256') && isArtifact(n.slice(0, -7)))) {
    const target = f.slice(0, -7);
    if (!fs.existsSync(path.join(dir, target))) problems.push(`${f}: names a file that is not in this directory`);
  }
  return problems;
}

async function verifyRemote(repo, tag, only, expect) {
  const api = `https://api.github.com/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`;
  const r = await fetch(api, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'eon-release-checksums' } });
  if (!r.ok) throw new Error(`release ${tag} not found (HTTP ${r.status})`);
  const rel = await r.json();
  const assets = (rel.assets || []).map(a => ({ name: a.name, url: a.browser_download_url, size: a.size }));
  const sums = assets.filter(a => /\.sha256$/i.test(a.name));
  const arts = assets.filter(a => isArtifact(a.name));
  const problems = [];
  if (!arts.length) throw new Error(`release ${tag} has no artifacts`);
  for (const a of arts) {
    if (only && !a.name.includes(only)) continue;
    const ck = assets.find(x => x.name === a.name + '.sha256');
    if (!ck) {
      problems.push(`${a.name}: no ${a.name}.sha256 (checksums present: ${sums.map(s => s.name).join(', ') || 'none'})`);
      continue;
    }
    const want = parseChecksum(await (await fetch(ck.url)).text(), a.name);
    if (!want) { problems.push(`${a.name}: ${ck.name} does not name ${a.name}`); continue; }
    const got = await hashUrl(a.url);
    if (got !== want) problems.push(`${a.name}: digest mismatch (bytes ${got.slice(0, 12)}…, checksum ${want.slice(0, 12)}…)`);
    else if (expect && got !== expect.toLowerCase()) problems.push(`${a.name}: published bytes are not the build that was gated (published ${got.slice(0, 12)}…, gated ${expect.slice(0, 12)}…)`);
    else console.log('ok', a.name, `${(a.size / 1048576).toFixed(1)} MB`, got.slice(0, 16) + '…');
  }
  return problems;
}

// A publish gate must never gate an asset that already exists under the version it is about to publish.
// That is how one build gets validated and a different one ships: the gate downloads the old draft asset,
// the publish step uploads the new one over it, and the bytes at the public URL were never tested.
// gate takes the exact local file and the exact final URL and hashes both. It passes only when the URL is
// empty (nothing published yet) or already holds byte-identical bytes (nothing to publish). Anything else,
// including a URL it cannot read, is a refusal.
async function gate(file, url) {
  if (!file || !url) throw new Error('gate needs --file <path> and --url <final url>');
  if (!fs.existsSync(file)) return [`${file} does not exist: there is nothing to gate`];
  const digest = await hashFile(file);
  const name = path.basename(file);
  console.log(`local   ${name}  ${digest}`);
  const r = await fetch(url, { redirect: 'follow' });
  if (r.status === 404) {
    await r.arrayBuffer().catch(() => {});
    console.log(`remote  nothing at ${url} (HTTP 404): clear to publish exactly these bytes`);
    return [];
  }
  if (!r.ok) {
    await r.arrayBuffer().catch(() => {});
    return [`${url} answered HTTP ${r.status}: the gate cannot see what is published there, so it refuses`];
  }
  const h = createHash('sha256');
  for await (const c of r.body) h.update(c);
  const live = h.digest('hex');
  console.log(`remote  ${live}`);
  if (live === digest) {
    console.log('remote already holds these exact bytes: nothing to publish, and nothing left to gate');
    return [];
  }
  return [`a different asset already exists at ${url} (published bytes ${live.slice(0, 12)}…, this build ${digest.slice(0, 12)}…). Publishing would replace bytes the gate never tested. Delete the existing asset or bump the version, then re-run.`];
}

// One URL, hashed for real, optionally required to equal the digest of the build that was gated.
// This is the post-publish half of the gate: --expect-sha256 is the digest of the file you uploaded.
async function verifyUrl(url, expect) {
  if (!url) throw new Error('verify-url needs --url <url>');
  const got = await hashUrl(url);
  console.log('ok', url.split('/').pop(), got);
  if (expect && got !== expect.toLowerCase()) {
    return [`${url}: published bytes are not the build that was gated (published ${got.slice(0, 12)}…, gated ${expect.slice(0, 12)}…)`];
  }
  return [];
}

async function routes(origin) {
  const W = { android: 'android', windows: 'windows', mac: 'mac', 'mac-intel': 'mac-intel', linux: 'linux', deb: 'deb' };
  const problems = [];
  for (const os of Object.keys(W)) {
    const res = await fetch(`${origin}/latest/eon/${W[os]}`, { redirect: 'manual' });
    const loc = res.headers.get('location');
    if (!loc) { problems.push(`${os}: route did not redirect (HTTP ${res.status})`); continue; }
    const url = new URL(loc, origin).toString();
    const name = decodeURIComponent(url.split('/').pop());
    const ckUrl = url + '.sha256';
    const ck = await fetch(ckUrl, { redirect: 'follow' });
    if (!ck.ok) {
      problems.push(`${os}: ${name} has no ${name}.sha256 (HTTP ${ck.status})`);
      continue;
    }
    const want = parseChecksum(await ck.text(), name);
    if (!want) { problems.push(`${os}: ${name}.sha256 does not name ${name}`); continue; }
    const got = await hashUrl(url);
    if (got !== want) problems.push(`${os}: ${name} digest mismatch (bytes ${got.slice(0, 12)}…, checksum ${want.slice(0, 12)}…)`);
    else console.log('ok', os, name, got.slice(0, 16) + '…');
  }
  return problems;
}

const [cmd, ...rest] = process.argv.slice(2);
const flag = (n, d) => { const i = rest.indexOf('--' + n); return i >= 0 ? rest[i + 1] : d; };
const pos = rest.filter((a, i) => !a.startsWith('--') && !(i > 0 && rest[i - 1].startsWith('--')));

let problems = [];
try {
  if (cmd === 'write') writeCmd(pos[0] || 'dist', { combined: flag('combined', '') });
  else if (cmd === 'verify-dir') problems = verifyDir(pos[0] || 'dist');
  else if (cmd === 'verify') problems = await verifyRemote(flag('repo', 'aethongroup/aethon-desktop'), flag('tag', ''), flag('only', ''), flag('expect-sha256', ''));
  else if (cmd === 'gate') problems = await gate(flag('file', ''), flag('url', ''));
  else if (cmd === 'verify-url') problems = await verifyUrl(flag('url', ''), flag('expect-sha256', ''));
  else if (cmd === 'routes') problems = await routes(flag('origin', 'https://aethon-dl.aethongroup.workers.dev'));
  else {
    console.log('usage: release-checksums.mjs write <dir> | verify-dir <dir> | verify --tag <tag> [--repo o/r] [--only s] [--expect-sha256 hex] | routes [--origin url] | gate --file <path> --url <final url> | verify-url --url <url> [--expect-sha256 hex]');
    process.exit(2);
  }
} catch (e) {
  console.error('error:', e.message);
  process.exit(1);
}
if (problems.length) {
  console.error(`\n${problems.length} problem(s):`);
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
console.log('\nall artifacts have a per-artifact checksum that matches their bytes');
