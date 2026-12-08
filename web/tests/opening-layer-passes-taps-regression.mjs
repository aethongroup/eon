/* The opening layer must never eat the first click. It is decoration over a live app: pointer-events is
   none for its whole life, and it carries no click or touch listener. A tap during the opening must reach
   the app and change it, which is the only way this fault shows up - a screenshot of a window looks fine. */
import { readFileSync } from 'node:fs';
const open = readFileSync(new URL('../public/eon-open.js', import.meta.url), 'utf8');
const fails = [];
const created = open.match(/root\.style\.cssText =[\s\S]*?\n\n/);
if (!created || !/pointer-events:none/.test(created[0])) fails.push('the overlay is created without pointer-events:none');
if (/root\.addEventListener\('(click|touchstart)'/.test(open)) fails.push('the overlay listens for taps, so it can swallow the first click');
if (/finish\('tap'\)/.test(open)) fails.push('a tap still dismisses the opening layer');
if (fails.length) { fails.forEach(f => console.error(f)); process.exit(1); }
console.log('opening layer: pointer-events none, no tap handling, clicks reach the app');
