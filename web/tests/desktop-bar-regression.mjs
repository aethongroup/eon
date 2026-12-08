// The desktop window bar must use its own names, scoped under #eonTb, never short class names the app stylesheet also uses.
import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url'; import path from 'node:path';
const dir = path.dirname(fileURLToPath(import.meta.url));
const pre = readFileSync(path.join(dir, '..', '..', 'desktop', 'preload.js'), 'utf8');
const bar = pre.slice(pre.indexOf('Custom title bar'));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
ok(!/class="(c|m|z|u)"|class="dots"/.test(bar), 'no short class names on the bar buttons');
for (const c of ['eon-dot-close', 'eon-dot-min', 'eon-dot-max']) ok(bar.includes(c), 'button class ' + c);
const rules = bar.match(/#eonTb[^{]*\{/g) || [];
ok(rules.length >= 5, 'bar css present');
ok((bar.match(/(^|\n|`)\s*\.[a-z]/g) || []).length === 0, 'every bar css rule is scoped under #eonTb');
ok(/darwin/.test(bar) && /mac \? brand : dots \+ brand/.test(bar), 'mac draws no dots');

// Apple does not mirror the traffic lights in RTL locales: red, yellow, green at the top left in
// every language. The bar is pinned to ltr so the page direction cannot flip the group.
ok(/tb\.setAttribute\('dir', 'ltr'\)/.test(pre), 'the title bar is pinned to ltr');
ok(/tb\.style\.direction = 'ltr'/.test(pre), 'and its direction is set explicitly');
const cssBar = readFileSync(path.join(dir, '..', 'public', 'eon.css'), 'utf8');
ok(/\.clk\{[^}]*white-space:nowrap/.test(cssBar), 'the header clock never breaks its AM/PM onto a second line');
const appJs = readFileSync(path.join(dir, '..', 'public', 'eon.js'), 'utf8');
ok(/textContent=isoV\(new Date\(\)\.toLocaleTimeString/.test(appJs), 'the clock is one isolated run');

console.log(`desktop bar regression: ${n} assertions passed`);
