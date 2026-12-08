/* He asked for the whole screen in every app: no status bar and no navigation bar taking a strip off it.
   The bar-hiding is the Android shell's job, and this checks the shape that makes it correct rather than
   merely present:
     - the bars are HIDDEN (hide(systemBars()) on API 30+, the immersive-sticky flags below), not made
       transparent and drawn under, which is what he complained about before;
     - a swipe from the edge still brings them back (BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
     - it is re-applied on resume and on window focus, because a dialog or the shade brings the bars back;
     - the page keeps its safe-area padding, so fullscreen does not push content under the cutout, the
       rounded corners or the gesture area.
   What this cannot check is how it looks on his phone: no APK is built or run in this environment. */
import { readFileSync } from 'node:fs';

const java = readFileSync(new URL('../../android/android/app/src/main/java/com/aethon/eon/MainActivity.java', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/eon.css', import.meta.url), 'utf8');
const fails = [];

if (!/private void goFullscreen\(\)/.test(java)) fails.push('no goFullscreen(): nothing hides the system bars');
if (!/c\.hide\(android\.view\.WindowInsets\.Type\.systemBars\(\)\)/.test(java)) fails.push('the system bars are never hidden on API 30+');
if (!/BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE/.test(java)) fails.push('the bars cannot be brought back by a swipe, so fullscreen traps the person');
if (!/SYSTEM_UI_FLAG_IMMERSIVE_STICKY/.test(java)) fails.push('no immersive-sticky flags for API below 30');
if (!/setDecorFitsSystemWindows\(false\)/.test(java)) fails.push('the window still fits the system bars, so hiding them would not give the space back');
if (!/goFullscreen\(\);\s*\n\s*mark\("onCreate-done"\);/.test(java)) fails.push('fullscreen is not applied on launch');
if (!/public void onResume\(\)[\s\S]{0,200}?goFullscreen\(\);/.test(java)) fails.push('fullscreen is not re-applied on resume');
if (!/onWindowFocusChanged\(boolean hasFocus\)[\s\S]{0,200}?if \(hasFocus\) goFullscreen\(\);/.test(java)) fails.push('the bars come back after a dialog or the shade and are never re-hidden');

/* Fullscreen must not mean content runs off the edge: the page pads by the real insets. */
for (const k of ['top', 'bottom', 'left', 'right']) {
  if (!new RegExp('env\\(safe-area-inset-' + k).test(css)) fails.push(`the page does not pad by safe-area-inset-${k}, so fullscreen clips content there`);
}
if (!/--sab:env\(safe-area-inset-bottom/.test(css)) fails.push('no bottom safe-area variable for the composer to clear the gesture area');

if (fails.length) { fails.forEach(f => console.error(f)); process.exit(1); }
console.log('android fullscreen: bars hidden on 30+ and below, swipe restores them, re-applied on resume and focus, page pads by all four safe areas');
