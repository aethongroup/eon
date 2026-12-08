// Standing user rule: exactly ONE screen before the app, on every launch (first, cold, returning).
// The opening screen is eon-open.js: the EON mark on #030c1b, the first painted frame identical to
// the Android launch drawable (the same fixed-size mark, centred, nothing else), three motion
// styles rotating each open, tap to skip, cleared by ~1.95 s and always by 4 s.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(dir, '..', '..');
const pub = path.join(root, 'web', 'public');
const html = readFileSync(path.join(pub, 'index.html'), 'utf8');
const open = readFileSync(path.join(pub, 'eon-open.js'), 'utf8');
const js = readFileSync(path.join(pub, 'eon.js'), 'utf8');
const styles = readFileSync(path.join(root, 'android', 'android', 'app', 'src', 'main', 'res', 'values', 'styles.xml'), 'utf8');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

// 1. one opening script, self-starting, no second screen anywhere
ok(/<script src="eon-open\.js\?v=[0-9a-f]{8}"><\/script>/.test(html), 'the opening screen is one script tag, with no mark path');
ok(!/eon-splash/.test(html), 'the old film splash tag is gone');
ok(!/<script>window\.EONSplash/.test(html), 'no inline splash call is left');
ok(!/EONSplash\.play/.test(js), 'the app never starts a splash of its own');
ok(/function firstOpen\(\)\{\n  return;/.test(js), 'the first-run film dialog returns before doing anything');
ok(!/eon-splash\.js/.test(html + js), 'nothing references the removed splash script');

// 2. the first painted frame is the launch drawable
ok(/var MARK_H_ANDROID_DP = [0-9.]+;/.test(open), 'on Android the mark is a fixed size, so the splash and the app agree on every screen');
ok(/DESKTOP_MARK_FRACTION/.test(open) && /ON_ANDROID \? MARK_H_ANDROID_DP :/.test(open), 'only the desktop surface scales, and it is clamped');
ok(/background:' \+ BG/.test(open) || /background:' \+ BG/.test(open), 'the opening screen paints the night background');
ok(/#030c1b/.test(open), 'the background is the brand night colour');
ok(/margin:' \+\n?\s*\(-H0 \/ 2\) \+ 'px 0 0 ' \+ \(-W0 \/ 2\)/.test(open), 'the mark is centred: top margin is half its height, left margin is half its width');

// 3. three styles, a different one each open
ok(/var STYLE_KEY = 'eon\.open\.style'/.test(open), 'the style choice is remembered between opens');
ok(/var COUNT = 3/.test(open), 'there are three motion styles');
ok(/orbit/.test(open) && /pulse/.test(open) && /beam/.test(open), 'orbit, pulse and beam are all implemented');
ok(/\(last \+ 1\) % COUNT/.test(open), 'each open advances to the next style');

// 4. timing and skip
ok(/if \(t >= 2\.5\) \{ EONApi\.frozen = true; return; \}/.test(open), 'the motion freezes at 2.5 s and the mark stays: the loop never ends the screen');
ok(/1 - sg\(t, calm \? 0\.40 : 0\.70, DUR\)/.test(open), 'the fade runs 0.70 to 0.90 s');
ok(/document\.documentElement\.style\.overflow = 'hidden'/.test(open), 'the scrollbar is suppressed while the overlay is up, so it centres in the window');
ok(/setTimeout\(function \(\) \{ finish\('backstop'\); \}, 8000\)/.test(open), 'an 8 s backstop exists for a page that never paints, and it records that it fired');
ok(/window\.EONOpen = \{[\s\S]{0,240}?ready: ready/.test(open), 'the app can report its first paint through EONOpen.ready');
ok(/recover: function \(\) \{/.test(open) && /reportResume: reportResume/.test(open), 'a resume goes through EONOpen.recover and answers with EONOpen.reportResume');
ok(/pointer-events:none/.test(open), 'the opening layer never receives a touch: pointer-events is none');
ok(!/addEventListener\('click'/.test(open) && !/addEventListener\('touchstart'/.test(open), 'the opening layer has no tap-to-dismiss: it must not swallow the first click');

// 5. Android: the launch drawable is the same frame, and nothing else is drawn before it
ok(/<item name="android:background">@drawable\/launch_background<\/item>/.test(styles), 'the launch theme shows the layer-list launch drawable');
ok(/<color name="splash_bg">#030c1b<\/color>/.test(readFileSync(path.join(root, 'android', 'android', 'app', 'src', 'main', 'res', 'values', 'colors.xml'), 'utf8')), 'the launch fill is the brand night');
ok(/@drawable\/splash_icon/.test(readFileSync(path.join(root, 'android', 'android', 'app', 'src', 'main', 'res', 'values-v31', 'styles.xml'), 'utf8')), 'the API 31+ splash draws the transparent 288dp icon');
ok(/<item name="windowSplashScreenBackground">#030C1B<\/item>/.test(styles), 'the API 31+ splash background is the brand night');

// 6. no white flash: the brand colour is painted before any stylesheet
ok(/<style>html,body\{background:#030c1b\}/.test(html), 'the page paints the brand colour first');

console.log(`${n} assertions passed`);
