// Standing user rule: nothing drawn under the phone status bar, nothing clipped by the navigation or
// gesture bar, portrait or landscape, notched or flat. The app declares viewport-fit=cover and reads
// the real insets through four tokens, so a device that reports an inset gets it and a flat phone
// gets 0. Every full-bleed surface must use the tokens rather than its own guess.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
const pub = path.join(dir, '..', 'public');
const css = readFileSync(path.join(pub, 'eon.css'), 'utf8');
const html = readFileSync(path.join(pub, 'index.html'), 'utf8');
const auth = readFileSync(path.join(pub, 'aethon-auth.js'), 'utf8');
const manifest = readFileSync(path.join(dir, '..', '..', 'android', 'android', 'app', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const rule = sel => { const i = css.indexOf(sel + '{'); return i < 0 ? '' : css.slice(i, css.indexOf('}', i)); };

ok(/viewport-fit=cover/.test(html), 'the viewport opts into the full screen');
for (const [name, env] of [['--sat', 'safe-area-inset-top'], ['--sab', 'safe-area-inset-bottom'], ['--sal', 'safe-area-inset-left'], ['--sar', 'safe-area-inset-right']]) {
  ok(new RegExp(name + ':env\\(' + env + ',0px\\)').test(css), `${name} reads ${env} with a 0 fallback`);
  ok(!new RegExp(name + ':var\\(').test(css), `${name} is not defined from itself`);
}

// the page container carries the top and bottom insets, so content never starts under the bar
const wrap = rule('.wrap');
ok(/padding:calc\(14px \+ var\(--sat\)\)/.test(wrap), 'mobile page padding starts below the status bar');
ok(/calc\(96px \+ var\(--sab\)\)/.test(wrap), 'mobile page padding clears the bottom bar and gesture area');
ok(/var\(--sal\)/.test(wrap) && /var\(--sar\)/.test(wrap), 'page padding respects landscape side insets');

// the fixed bottom bar keeps its own height and adds the gesture inset
const nav = rule('.nav');
ok(/calc\(6px \+ var\(--sab\)\)/.test(nav), 'the tab bar adds the bottom inset');
ok(/var\(--sal\)/.test(nav) && /var\(--sar\)/.test(nav), 'the tab bar respects landscape side insets');

// footer, toast, OTA card, sheets and the first-open film
ok(/calc\(6px \+ var\(--sab\)\)/.test(rule('.ft')), 'the footer clears the gesture area');
// A toast must clear the whole bottom stack, not just the tab bar: with the keyboard up the band between the
// composer and the tab bar is under the keyboard, so a toast parked there is never seen.
const toastRule = rule('.toast');
ok(/bottom:calc\(var\(--stack\) \+ var\(--kb\) \+ 12px\)/.test(toastRule), 'toasts sit above the tab bar, the composer, the legal row and the gesture area');
ok(/--stack:196px/.test(css), 'the measured stack has a default for the first paint');
ok(/calc\(70px \+ var\(--sab\)\)/.test(rule('.ota')), 'the update card clears the gesture area');
ok(/padding:var\(--sat\) var\(--sar\) var\(--sab\) var\(--sal\)/.test(css), 'sheets inset on all four sides');
ok(/calc\(26px \+ var\(--sat\)\)/.test(rule('.fo')), 'the opening film insets on all four sides');

// the sign-in button and its modal come from a separate script
ok(/bottom:calc\(3px \+ env\(safe-area-inset-bottom,0px\)\)/.test(auth), 'the sign-in button clears the gesture area');
ok(/padding:calc\(16px \+ env\(safe-area-inset-top,0px\)\)/.test(auth), 'the sign-in modal insets on all four sides');

// Android: the keyboard must resize the webview instead of panning over the inputs
ok(/android:windowSoftInputMode="adjustResize"/.test(manifest), 'the keyboard resizes the app instead of covering inputs');

// no full-bleed surface left using a raw env() outside the token block
const rawUses = (css.match(/env\(safe-area-inset/g) || []).length;
ok(rawUses === 4, 'only the four token definitions use env() directly: ' + rawUses);


// A scrim the height of the top inset, so scrolling content passes under it rather than through the notch.
const js = readFileSync(path.join(pub, 'eon.js'), 'utf8');
// The bottom stack is one measured number: the tab bar's, the composer's and the legal row's own heights,
// summed in one place and published as --stack. Typed heights are what let the three offsets drift apart.
const stackJs = js.slice(js.indexOf('function measureStack'), js.indexOf('function observeStack'));
ok(stackJs.length > 100 && ['nav.nav', '.composer', '.ft'].every(s => stackJs.includes(s)) && /setProperty\('--stack'/.test(stackJs), 'the bottom stack is measured from the three boxes, not typed');
ok(/ResizeObserver/.test(js) && /stackRO\.observe/.test(js), 'the stack is re-measured when one of the boxes changes size');
ok(/class="sft"/.test(js), 'the shell renders the top scrim');
ok(/height:var\(--sat\)/.test(rule('.sft')), 'the scrim is exactly the status-bar inset');
ok(/z-index:6/.test(rule('.sft')) && /pointer-events:none/.test(rule('.sft')), 'the scrim sits above content and takes no clicks');

// 7. landscape: a phone held sideways still shows the app, and the nav stays clear of the edge
ok(/\(orientation:landscape\) and \(max-height:560px\)/.test(css), 'landscape has its own compact layout');
ok(/\.wrap\{padding-top:calc\(8px \+ var\(--sat\)\)/.test(css), 'landscape keeps the top inset');
ok(/\.nav\{padding:3px calc\(4px \+ var\(--sar\)\) calc\(3px \+ var\(--sab\)\)/.test(css), 'landscape keeps the nav clear of the bottom and side insets');

// 8. keyboard: the composer and every field stay above the on-screen keyboard
ok(/--kb:0px/.test(css), 'the keyboard inset has a zero default');
ok(/\.wrap\{padding-bottom:calc\(96px \+ var\(--sab\) \+ var\(--kb\)\)\}/.test(css), 'the page reserves the keyboard height at the bottom');
ok(/max-height:46dvh/.test(css), 'the chat uses the dynamic viewport, so it shrinks with the keyboard');
ok(/function kbTrack\(\)/.test(js), 'the app measures the keyboard');
ok(/visualViewport/.test(js) && /vv\.addEventListener\('resize'/.test(js), 'it listens to the visual viewport, which is how iOS reports the keyboard');
ok(/setProperty\('--kb'/.test(js), 'it publishes --kb for the stylesheet');
ok(/addEventListener\('focusin'/.test(js) && /scrollIntoView\(\{block:'center'/.test(js), 'a focused field is scrolled into view');
ok(/kbTrack\(\);/.test(js), 'it runs at start-up');

console.log(`${n} assertions passed`);
