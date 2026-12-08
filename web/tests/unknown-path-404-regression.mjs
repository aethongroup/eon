/* The asset server answers the app shell for any path it does not have. That makes a wrong host or a
   misspelt route look like a 200 to a caller that only reads the status, which is how a feed probe on
   the wrong host "passed" today. The document is the only HTML this host serves: every other unknown
   path answers 404 in JSON, and the real routes keep their own status and type.
   Runs against a deployed copy: pass the base URL, default is the production host. */
const BASE = process.argv[2] || 'https://aethon-eon.pages.dev';
let fails = 0;
const ok = (c, m) => { if (!c) { console.error('FAIL ' + m); fails++; } else console.log('ok   ' + m); };

const get = async (p) => {
  const r = await fetch(BASE + p, { redirect: 'manual' });
  const body = await r.text();
  return { status: r.status, type: (r.headers.get('content-type') || '').toLowerCase(), body };
};

/* the real routes on this host keep working */
const home = await get('/');
ok(home.status === 200 && /text\/html/.test(home.type), '/ answers 200 as HTML');
ok(home.body.includes('id="app"'), '/ serves the app document');

const vjson = await get('/version.json');
let vbody = null;
try { vbody = JSON.parse(vjson.body); } catch (e) { vbody = null; }
ok(vjson.status === 200 && /application\/json/.test(vjson.type) && vbody && vbody.product === 'eon', '/version.json answers 200 as JSON');

const api = await get('/api/version');
ok(api.status === 200 && /application\/json/.test(api.type), '/api/version answers 200 as JSON');

const js = await get('/eon.js');
ok(js.status === 200 && /javascript/.test(js.type), '/eon.js answers 200 as JavaScript');

/* paths this host does not serve: the feed lives on the download worker, so these are unknown here */
for (const os of ['windows', 'linux', 'linux-deb', 'mac', 'mac-intel']) {
  const r = await get('/version/eon/' + os);
  ok(r.status === 404 && /application\/json/.test(r.type) && !r.body.includes('id="app"'),
    `/version/eon/${os} answers 404 in JSON, not the app shell (status ${r.status}, ${r.type || 'no type'})`);
}

const nonsense = await get('/this-path-does-not-exist-' + Date.now());
ok(nonsense.status === 404 && /application\/json/.test(nonsense.type), 'a nonsense path answers 404 in JSON');
ok(!nonsense.body.includes('id="app"'), 'the 404 body is not the app document');

if (fails) { console.error(`unknown path: ${fails} check(s) failed`); process.exit(1); }
console.log('unknown path: the document is the only HTML here, and every unknown path answers 404 in JSON');
