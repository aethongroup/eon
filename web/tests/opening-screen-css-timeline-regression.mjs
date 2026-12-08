/* The opening screen's fade and hide must be a CSS animation ending in visibility:hidden, so it holds
   when the main thread is blocked while the app shell loads. A timeline that only runs in JS is a
   screen that stays up for as long as the block lasts. */
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../public/eon-open.js', import.meta.url), 'utf8');
const fails = [];
if (!/@keyframes eonopen-out\{0%,97%\{opacity:1;visibility:visible\}100%\{opacity:0;visibility:hidden;pointer-events:none\}/.test(src))
  fails.push('the fade/hide keyframes are missing or do not end in visibility:hidden and pointer-events:none');
if (!/animation:eonopen-out 8s linear forwards/.test(src)) fails.push('the overlay does not carry the 8 s CSS backstop');
if (/root\.style\.opacity\s*=\s*fade/.test(src)) fails.push('the overlay opacity is still driven by the JS loop');
if (fails.length) { fails.forEach(f => console.error(f)); process.exit(1); }
console.log('opening screen: fade and hide are a compositor CSS animation ending in visibility:hidden');
