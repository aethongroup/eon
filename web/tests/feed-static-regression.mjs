/* The desktop update feed and the download redirects used to be served by a Worker. A Worker stops
   answering when the account's daily request allowance runs out, and then every installed copy stops
   hearing about releases - which is what happened on 8 Dec. The feed is static now: datum-dl.pages.dev
   serves the same JSON per OS from a page that has no allowance to exhaust.
   This checks the live static feed for all five OS keys and all six download redirects, then checks
   that the client paths in this tree point at it and not at the Worker. */
import fs from 'node:fs';

const FEED = 'https://datum-dl.pages.dev';
const OS = ['windows', 'linux', 'linux-deb', 'mac', 'mac-intel'];
const DL = { android: 'android', windows: 'windows', linux: 'linux', 'linux-deb': 'linux-deb', mac: 'mac', 'mac-intel': 'mac-intel' };
let fails = 0;
const ok = (c, m) => { if (!c) { console.error('FAIL ' + m); fails++; } else console.log('ok   ' + m); };

for (const os of OS) {
  try {
    const r = await fetch(`${FEED}/version/eon/${os}`, { headers: { accept: 'application/json' } });
    const body = await r.text();
    ok(r.status === 200 && /application\/json/.test(r.headers.get('content-type') || ''), `${os}: the feed answers JSON (${r.status} ${r.headers.get('content-type')})`);
    let j = {};
    try { j = JSON.parse(body); } catch (e) {}
    ok(j.product === 'eon' && j.os === os, `${os}: the feed names eon/${os}`);
    ok(/^\d+\.\d+\.\d+$/.test(String(j.version || '')), `${os}: the feed carries a version (${j.version})`);
    ok(/^[0-9a-f]{64}$/.test(String(j.sha256 || '')), `${os}: the feed carries a sha256 for the file`);
    ok(/^https:\/\/github\.com\/aethongroup\/aethon-desktop\/releases\/download\//.test(String(j.url || '')), `${os}: the url is a release asset`);
    ok(/access-control-allow-origin/.test([...r.headers.keys()].join(',')), `${os}: the feed is readable from a page (CORS)`);
  } catch (e) { ok(false, `${os}: feed request failed (${e.message})`); }
}

for (const k of Object.keys(DL)) {
  try {
    const r = await fetch(`${FEED}/latest/eon/${DL[k]}`, { redirect: 'manual' });
    const loc = r.headers.get('location') || '';
    ok(r.status === 302 && /^https:\/\/github\.com\//.test(loc), `${k}: /latest/eon/${DL[k]} redirects to the asset (${r.status})`);
  } catch (e) { ok(false, `${k}: redirect failed (${e.message})`); }
}

/* the client paths in this tree */
const mainjs = fs.readFileSync(new URL('../../desktop/main.js', import.meta.url), 'utf8');
const getjs = fs.readFileSync(new URL('../functions/get.js', import.meta.url), 'utf8');
ok(mainjs.includes("'https://datum-dl.pages.dev/version/eon/'") && /EON_FEED\s*\+\s*osKey\(\)/.test(mainjs), 'the desktop updater asks the static feed');
ok(getjs.includes("'https://datum-dl.pages.dev/latest/eon/'"), 'the download redirect points at the static feed');
for (const [name, src] of [['desktop/main.js', mainjs], ['web/functions/get.js', getjs]]) {
  ok(!src.includes('aethon-dl.aethongroup.workers.dev'), `${name} keeps the Worker host out of the client path`);
}

if (fails) { console.error(`static feed: ${fails} check(s) failed`); process.exit(1); }
console.log('static feed: every OS key and every redirect answers, and the client asks the static host');
