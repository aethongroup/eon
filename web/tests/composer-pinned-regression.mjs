/* The message composer stays at the bottom edge of the window above the tab bar; the conversation
   scrolls behind it. A composer in plain flow travels up the page as the conversation grows. */
import { readFileSync } from 'node:fs';
const js = readFileSync(new URL('../public/eon.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/eon.css', import.meta.url), 'utf8');
const fails = [];
if (!/<div class="composer">/.test(js)) fails.push('the chat composer is not wrapped in .composer');
const wrap = js.slice(js.indexOf('<div class="composer">'), js.indexOf('<div class="composer">') + 700);
if (!/id="cm"/.test(wrap)) fails.push('#cm is outside the pinned composer');
if (!/id="cs"/.test(wrap)) fails.push('#cs is outside the pinned composer');
const cntAt = wrap.indexOf('callsLine(');
if (cntAt < 0) fails.push('the calls line left the composer');
if (cntAt > wrap.indexOf('id="cm"')) fails.push('the calls line sits below the message box: the composer must be the last thing before the tab bar');
if (!/\.composer\{[^}]*position:fixed/.test(css)) fails.push('.composer is not fixed to the edge');
if (!/\.composer\{[^}]*bottom:calc\(/.test(css)) fails.push('.composer does not sit above the tab bar');
if (fails.length) { fails.forEach(f => console.error(f)); process.exit(1); }
console.log('composer: pinned with position:fixed above the tab bar, send button and counter inside it');
