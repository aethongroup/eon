// In-app update card: one documented hook, a real version endpoint, same behaviour on web, Android and desktop.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { onRequestGet, VERSION as SERVER_VERSION } from '../functions/api/version.js';
import { VERSION as HEALTH_VERSION } from '../functions/api/health.js';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { isAllowedApiPath } = require('../../desktop/api-paths.js');

const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(dir, '..', '..');
const js = readFileSync(path.join(dir, '..', 'public', 'eon.js'), 'utf8');
const preload = readFileSync(path.join(root, 'desktop', 'preload.js'), 'utf8');
const mainjs = readFileSync(path.join(root, 'desktop', 'main.js'), 'utf8');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

// 1. the endpoint is real and carries the release version
const r = await onRequestGet();
const d = await r.json();
ok(r.status === 200 && d.ok === true, 'version endpoint answers');
ok(typeof d.version === 'string' && /^\d+\.\d+(\.\d+)?$/.test(d.version), 'version is a real version string');
for (const p of ['web', 'android', 'windows', 'mac', 'linux']) ok(typeof d.platforms[p] === 'string' && d.platforms[p].length > 0, 'platform link: ' + p);
ok(Object.values(d.platforms).every(u => !/aethon-dl|github|workers\.dev/.test(u)), 'links stay on our own routes');
ok(!/gemini|openai|anthropic|claude|gpt|google/i.test(JSON.stringify(d)), 'no provider names in the response');

// 2. one version everywhere
const ver = (js.match(/var VER='([\d.]+)'/) || [])[1];
ok(ver === SERVER_VERSION, 'eon.js VER equals the endpoint version (' + ver + ' vs ' + SERVER_VERSION + ')');
ok(ver === HEALTH_VERSION, 'health reports the same version');

// 3. the documented hook, with the fixed shape
ok(js.includes('window.__aethonOtaState='), 'hook is exposed on window');
for (const f of ['current:', 'latest:', 'available:', 'visible:', 'dismissed:', 'check:', 'show:', 'dismiss:', 'snapshot:']) ok(js.includes(f), 'hook field/method: ' + f);
ok(/check:function\(o\)\{return otaCheck/.test(js), 'check() drives a real check');
ok(/show:function\(l,u\)\{return otaShow/.test(js), 'show() forces the card');
ok(/dismiss:function\(\)\{return otaDismiss/.test(js), 'dismiss() hides and remembers');

// 4. the comparison is numeric, not string equality
const src = (js.match(/function otaNewer\([^)]*\)\{[\s\S]*?\n/) || [''])[0];
ok(src.length > 0, 'comparison function found');
const otaNewer = new Function(src + '; return otaNewer;')();
ok(otaNewer('0.45', '0.46') === true, '0.45 -> 0.46 is newer');
ok(otaNewer('0.46', '0.45') === false, '0.46 -> 0.45 is not newer');
ok(otaNewer('0.45', '0.45') === false, 'same version is not an update');
ok(otaNewer('0.9', '0.10') === true, '0.10 is newer than 0.9 (numeric, not string order)');
ok(otaNewer('0.9', '1.0') === true, 'major bump is newer');

// 5. dismissal is remembered per version, so a later check brings the card back
ok(js.includes("localStorage.setItem(OTAK,OTA.latest||'1')"), 'dismissal is stored with the version');
ok(js.includes('seen===OTA.latest'), 'a dismissed version stays hidden only for that version');
ok(js.includes("if(OTA.available&&!OTA.dismissed)return otaShow"), 'card shows again when a newer version appears');

// 6. same behaviour on all three surfaces
ok(js.includes("if(window.eonAndroid)return 'android'"), 'android is detected');
ok(js.includes('if(isDesk())return dlOS()'), 'desktop is detected');
ok(js.includes("if(OTA.platform==='web'){location.reload()"), 'web action reloads into the new version');
ok(js.includes('window.aethonDesktop.openExternal'), 'desktop opens the download externally');
ok(js.includes("Capacitor.Plugins.Browser"), 'android opens the download in the system browser');
ok(preload.includes("openExternal: u => ipcRenderer.invoke('app:open', u)"), 'desktop bridge exposed');
ok(/ipcMain\.handle\('app:open',[\s\S]{0,140}shell\.openExternal/.test(mainjs), 'desktop opens only https links');
ok(isAllowedApiPath('/api/version'), 'desktop may call /api/version');
ok(!isAllowedApiPath('/api/version/../../etc'), 'allowlist still rejects traversal');

// 7. it checks on its own, without a click
ok(/setTimeout\(function\(\)\{try\{otaCheck\(\)\}/.test(js), 'checks after first render');
ok(/setInterval\(function\(\)\{try\{otaCheck\(\)\}/.test(js), 'checks again later');

// 8. desktop update path: a feed per OS, a compare that only offers a genuinely newer build,
// and card copy that follows the chosen language instead of being pinned to English.
const vcmpSrc = mainjs.slice(mainjs.indexOf('function vcmp'), mainjs.indexOf('let updateState'));
const vcmp = new Function(vcmpSrc + '; return vcmp;')();
ok(vcmp('1.11.8', '9.9.9') === -1, 'a newer feed version compares as newer');
ok(vcmp('9.9.9', '1.11.8') === 1, 'an older feed version compares as older');
ok(vcmp('1.11.8', '1.11.8') === 0, 'the same version compares equal');
ok(vcmp('1.11.8', '1.11.10') === -1, 'two-digit patch numbers compare numerically, not as strings');
ok(vcmp('1.12.0', '1.11.9') === 1, 'a higher minor beats a higher patch');
ok(/available: vcmp\(current, latest\) < 0/.test(mainjs), 'only a newer feed version is offered');
/* the feed was named once in main.js (df89c28) instead of being built at the call site, so this asserts the
   constant and its use rather than an inline concatenation that no longer exists. Same fact, current shape. */
ok(mainjs.includes("const EON_FEED = 'https://datum-dl.pages.dev/version/eon/'"), 'the feed lives on the static datum-dl under /version/eon/');
ok(/EON_FEED \+ osKey\(\)/.test(mainjs), 'each OS asks for its own feed key under /version/eon/<os>');
ok(!mainjs.includes('aethon-dl.aethongroup.workers.dev'), 'the updater no longer asks the Worker host, which dies with the account allowance');
ok(!mainjs.includes('datum-dl.aethongroup.workers.dev'), 'the dead datum-dl host is gone from the desktop updater');
ok(/process\.env\.EON_UPDATE_FEED \|\|/.test(mainjs), 'the feed can be pointed elsewhere for a test');
ok(/win32' \? 'windows' : process\.platform === 'darwin' \? \(process\.arch === 'x64' \? 'mac-intel' : 'mac'\) : 'linux'/.test(mainjs), 'windows, mac, mac-intel and linux each get their own feed key, so an Intel Mac is not offered the arm64 dmg');
ok(/const current = app\.getVersion\(\)/.test(mainjs), 'the installed version comes from the app, not a constant');
ok(/ipcMain\.handle\('update:download'/.test(mainjs) && /shell\.openPath\(updateState\.downloaded\)/.test(mainjs), 'the installer is downloaded and handed to the OS');
ok(/setTimeout\(\(\) => \{ checkUpdate\(\)\.catch/.test(mainjs), 'checks on its own after launch, without a click');
ok(preload.includes("check: () => ipcRenderer.invoke('update:check')") && preload.includes("install: () => ipcRenderer.invoke('update:install')"), 'desktop update bridge exposed');
ok(/if \(!st \|\| !st\.available\) \{ if \(card\)/.test(preload), 'no card when nothing newer is published');
ok(/const p = window\.EONTR && window\.EONTR\[document\.documentElement\.lang/.test(preload), 'card copy reads the app dictionary');
for (const k of ['Update available', 'Download', 'Install and restart', 'Later', 'Downloading...']) {
  ok(preload.includes("tr('" + k + "')"), `card string goes through the dictionary: ${k}`);
}
ok(!/>(Update available|Download|Install and restart|Later)</.test(preload), 'no card string is hardcoded past the dictionary');
ok(/card\.setAttribute\('dir', document\.documentElement\.dir/.test(preload), 'card follows the page direction');
ok(/addEventListener\('eon-lang'/.test(preload), 'card repaints when the language changes');

console.log(`update card regression: ${n} assertions passed`);
