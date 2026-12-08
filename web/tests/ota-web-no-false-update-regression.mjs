/* The browser has no product version, only its build counter. When the server's build equals the
   page's build, the web must never show an update card; a packaged app compares product versions. */
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../public/eon.js', import.meta.url), 'utf8');
const fails = [];
if (!/function otaProduct\(\)/.test(src)) fails.push('otaProduct() missing: nothing distinguishes a packaged app from the browser');
if (!/latest=otaProduct\(\)\?d\.version:\(d\.build\|\|d\.version\)/.test(src))
  fails.push('otaCheck does not compare build counters on web / product versions in a packaged app');
if (!/window\.__aethonOtaState=/.test(src)) fails.push('__aethonOtaState hook missing');
/* otaSync assigns OTA.current, so an accessor here throws inside the check and leaves checking:true forever */
if (/get current\(\)/.test(src)) fails.push('__aethonOtaState.current is an accessor; otaSync assigns it and the check dies');
if (!/OTA\.current=otaInstalled\(\)/.test(src)) fails.push('OTA.current does not hold the version actually compared');
if (fails.length) { fails.forEach(f => console.error(f)); process.exit(1); }
console.log('ota-web: web compares build counter, packaged app compares product version');
