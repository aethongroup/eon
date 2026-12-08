/* The first frame a person sees must not depend on a compositor decision about a promoted element.
   SENTRIX, REDLINE and EON all shipped the same fault: the mark inside the opening layer was given
   will-change:transform, so while the main thread was busy the compositor painted the cover's fill
   WITHOUT the mark - a blank dark screen for seconds over an app that had already painted.
   The rule: the cover carries the mark in its own paint, as a static background image, and the
   film's motion lives in an element that is never the reason the mark is visible. */
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const jsRaw = readFileSync(new URL('../public/eon-open.js', import.meta.url), 'utf8');
/* comments are allowed to describe the fault, so the check looks at code only */
const js = jsRaw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const fails = [];
const at = html.indexOf('#eonopen{');
if (at < 0) fails.push('#eonopen is not styled inline in index.html');
const rule = html.slice(at, html.indexOf('}', at));
if (!/background-image:url\(data:image\//.test(rule)) fails.push('the cover does not carry the mark as a data-URI background image');
if (!/background-position:center center/.test(rule)) fails.push('the mark is not centred in the cover');
if (!/background-size:\d+px \d+px/.test(rule)) fails.push('the mark has no explicit size in the cover');
if (/will-change:\s*transform/.test(rule)) fails.push('the cover itself is promoted for transform');
if (/transform:/.test(rule)) fails.push('the cover carries a transform, which can drop its content off the composited paint');
/* the film's mark may move, but it must never be promoted, and never be the only place the mark exists */
if (/will-change:\s*transform/.test(js)) fails.push('eon-open.js promotes an element for transform: that is the fault that blanked the cover');
const mkAt = js.indexOf("var mk = document.createElement('div');");
if (mkAt < 0) fails.push('the film mark is gone');
else {
  const mkBlock = js.slice(mkAt, mkAt + 400);
  if (/will-change/.test(mkBlock)) fails.push('the film mark sets will-change');
}
/* the layer must still be removable without the film script: the inline animation is that backstop */
if (!/animation:eonopen-out/.test(rule)) fails.push('the cover lost its inline backstop animation, so it would never leave without the script');
if (html.indexOf('id="eonopen"') > html.indexOf('<div id="app">')) fails.push('the cover is not in the parsed HTML before the app');
if (fails.length) { fails.forEach(f => console.error(f)); process.exit(1); }
console.log('opening layer: mark is static in the cover\'s own paint, no element promoted for transform, backstop animation intact');
