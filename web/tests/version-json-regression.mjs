/* /version.json has to be a file that answers with JSON and agrees with the stamp the page carries.
   The failure this guards against is not a missing file: it is a site that answers 200 with its fallback
   HTML for a path that does not exist, so a drift check sees a hit and reads nothing at all. Both
   directions are planted here - a version.json with the wrong build must fail the build check, and a
   deploy whose /version.json answers with HTML must fail the deploy check. */
import fs from 'node:fs';
import http from 'node:http';
import { spawnSync, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { packFingerprint } from '../../tools/sync-builds.mjs';
const execFileAsync = promisify(execFile);

const root = new URL('../../', import.meta.url).pathname;
const pub = root + 'web/public/';
let fails = 0;
const ok = (cond, msg) => { if (!cond) { console.error('FAIL ' + msg); fails++; } else console.log('ok   ' + msg); };

const version = JSON.parse(fs.readFileSync(root + 'VERSION.json', 'utf8'));
const html = fs.readFileSync(pub + 'index.html', 'utf8');
const metaBuild = (html.match(/<meta name="build" content="([^"]*)">/) || [])[1];
const metaFp = (html.match(/<meta name="fingerprint" content="([^"]*)">/) || [])[1];
const sw = fs.readFileSync(pub + 'sw.js', 'utf8');
const cache = (sw.match(/var CACHE = '([^']*)';/) || [])[1];

let v = null;
try { v = JSON.parse(fs.readFileSync(pub + 'version.json', 'utf8')); }
catch (e) { console.error('FAIL web/public/version.json is not readable JSON: ' + e.message); fails++; }
ok(!!v, 'web/public/version.json exists and parses as JSON');
if (v) {
  ok(v.build === version.build, `version.json build ${v.build} equals VERSION.json build ${version.build}`);
  ok(v.build === metaBuild, `version.json build equals the page stamp ${metaBuild}`);
  ok(v.fingerprint === metaFp, `version.json fingerprint ${v.fingerprint} equals the page fingerprint ${metaFp}`);
  ok(v.packs === packFingerprint(pub), `version.json packs ${v.packs} equals the hash of the packs on disk ${packFingerprint(pub)}`);
  ok(v.cache === cache, `version.json cache ${v.cache} equals the service worker's ${cache}`);
  ok(v.product === 'eon', `version.json product is the product name (${v.product}), not a version`);
  ok(v.version === version.product, `version.json version ${v.version} equals VERSION.json product ${version.product}`);
  ok(Object.keys(v).sort().join(',') === 'build,cache,fingerprint,packs,product,version',
    `version.json carries exactly the shared keys (${Object.keys(v).sort().join(',')})`);
  ok(!('name' in v) && !('source' in v), 'version.json has no name/source keys left over from the first shape');
}

/* planted control: a stale file has to break the build check, at the level the check sets */
const file = pub + 'version.json';
const keep = fs.readFileSync(file);
try {
  const broken = JSON.parse(keep.toString('utf8'));
  broken.build = '0.00';
  fs.writeFileSync(file, JSON.stringify(broken, null, 2) + '\n');
  const r = spawnSync('node', [root + 'tools/sync-builds.mjs', '--check'], { encoding: 'utf8' });
  ok(r.status === 1 && /version\.json disagrees/.test(String(r.stderr || '')),
    'a version.json carrying the wrong build fails "sync-builds --check"');
} finally { fs.writeFileSync(file, keep); }
const restored = spawnSync('node', [root + 'tools/sync-builds.mjs', '--check'], { encoding: 'utf8' });
ok(restored.status === 0, 'the restored version.json passes the build check');

/* planted control: the deploy check must fail on a 200 that carries HTML, which is what the live site did */
const goodJson = fs.readFileSync(file, 'utf8');
const staleJson = JSON.stringify({ ...JSON.parse(goodJson), build: '0.00' }, null, 2);
function serve(mode) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = req.url.split('?')[0];
      if (url === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(html); }
      if (url === '/api/health' || url === '/api/version') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ build: version.build, version: version.product })); }
      if (url === '/sw.js') { res.writeHead(200, { 'content-type': 'application/javascript' }); return res.end(sw); }
      if (url === '/version.json') {
        if (mode === 'html') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(html); }
        if (mode === 'stale') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(staleJson); }
        res.writeHead(200, { 'content-type': 'application/json' }); return res.end(goodJson);
      }
      /* anything else comes off disk: the deploy check reads more than the four surfaces above, and a fixture
         that answers 404 for a file the real site serves fails for the fixture, not for the deploy */
      const onDisk = pub + url.replace(/^\//, '');
      if (fs.existsSync(onDisk) && fs.statSync(onDisk).isFile()) {
        const ext = (onDisk.match(/\.[a-z]+$/) || [''])[0];
        const type = { '.js': 'application/javascript', '.json': 'application/json', '.css': 'text/css', '.html': 'text/html' }[ext] || 'application/octet-stream';
        res.writeHead(200, { 'content-type': type }); return res.end(fs.readFileSync(onDisk));
      }
      res.writeHead(404); res.end('not found');
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}
/* the check is spawned asynchronously on purpose: a synchronous spawn would block this process's event
   loop, and the little server above could never answer the child's requests */
async function deployCheck(mode) {
  const { server, port } = await serve(mode);
  try {
    return await execFileAsync('node', [root + 'tools/check-deploy-eon.mjs', `http://127.0.0.1:${port}`, '--wait', '1'], { encoding: 'utf8' })
      .then((out) => ({ status: 0, ...out }))
      .catch((e) => ({ status: typeof e.code === 'number' ? e.code : 1, stdout: String(e.stdout || ''), stderr: String(e.stderr || '') }));
  } finally { server.close(); }
}

const asJson = await deployCheck('json');
ok(asJson.status === 0, 'the deploy check passes when /version.json answers with matching JSON' + (asJson.status === 0 ? '' : ' - ' + String(asJson.stdout || asJson.stderr || '').trim().split('\n').slice(-3).join(' | ')));
const asHtml = await deployCheck('html');
ok(asHtml.status === 1 && /not JSON/.test(String(asHtml.stdout || '')),
  'the deploy check fails when /version.json answers 200 with HTML instead of JSON');
const asStale = await deployCheck('stale');
ok(asStale.status === 1 && /version\.json/.test(String(asStale.stdout || '')),
  'the deploy check fails when /version.json carries a build the page does not');

if (fails) { console.error(`version.json: ${fails} check(s) failed`); process.exit(1); }
console.log('version.json: JSON, agrees with the page stamp and the cache name, and both failures are caught');
