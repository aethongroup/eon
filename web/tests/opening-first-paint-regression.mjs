/* The opening screen must be in the first HTML the browser paints, before the app mounts. If it is
   created by a script after the app shell, a cold or throttled load paints the interface first and the
   opening screen arrives as a second screen. Three things have to hold: the element is in the parsed
   HTML before #app, the stylesheet that paints it is render-blocking in <head>, and the mark is
   embedded rather than fetched. */
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const open = readFileSync(new URL('../public/eon-open.js', import.meta.url), 'utf8');
const fails = [];
const splashAt = html.indexOf('<div id="eonopen"');
const appAt = html.indexOf('<div id="app">');
if (splashAt < 0) fails.push('index.html has no #eonopen element');
if (appAt < 0) fails.push('index.html has no #app element');
if (splashAt >= 0 && appAt >= 0 && splashAt > appAt) fails.push('#eonopen comes after #app, so the app can paint first');
/* The rules are inline in the document: a linked sheet is one more round trip before the first paint,
   and the mark would arrive after the surface it belongs on. */
const head = html.slice(0, html.indexOf('<body'));
if (/href="splash\.css/.test(html)) fails.push('the opening rules are a linked stylesheet again, so they wait on a request');
if (!/#eonopen\{/.test(head)) fails.push('the #eonopen rule is not in <head>');
if (!/#eonopen\{[^}]*background-image:url\(data:image\//.test(head)) fails.push('the opening mark is not embedded in the document, so a cold load fetches it');
if (!/visibility:hidden/.test(head)) fails.push('the opening screen has no hide state of its own');
if (/@keyframes[^}]*scale\(0\.9/.test(head)) fails.push('the mark has an entrance scale animation, which reads as hesitation');
if (!/getElementById\('eonopen'\)/.test(open)) fails.push('eon-open.js creates its own overlay instead of adopting the painted one');
if (fails.length) { fails.forEach(f => console.error(f)); process.exit(1); }
console.log('opening screen: element is in the parsed HTML before #app, painted by a render-blocking stylesheet with the mark embedded');
