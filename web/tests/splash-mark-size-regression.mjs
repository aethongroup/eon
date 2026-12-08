/* The hand-over from the platform splash to the app's own opening screen must not change the mark's size.
   The mark is a fixed size, not a fraction of the window: the Android 12 splash draws a fixed 288 dp canvas,
   so a fraction matched it at one screen width and drifted 12-15 dp at the others. This test holds the one
   number and the bitmaps to it.
   - MARK_H in the opening screen is the only place the size is written, and no fraction survives anywhere
   - every splash bitmap's ink must be exactly that size in dp, in every density
   - the splash mark canvas must be cropped to the ink, since a margin is what caused the 2 dp step */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = p => readFileSync(path.join(root, p), 'utf8');
const fails = [];

const open = read('web/public/eon-open.js');
const m = open.match(/var MARK_H_ANDROID_DP = ([0-9.]+);/);
if (!m) fails.push('eon-open.js: MARK_H_ANDROID_DP is not there, so the Android mark has no single home');
if (!/DESKTOP_MARK_FRACTION = [0-9.]+, DESKTOP_MARK_MIN_PX = [0-9]+, DESKTOP_MARK_MAX_PX = [0-9]+/.test(open))
  fails.push('eon-open.js: the desktop mark is not a named fraction with a floor and a ceiling');
const clamp = open.match(/DESKTOP_MARK_MIN_PX = (\d+), DESKTOP_MARK_MAX_PX = (\d+)/);
if (clamp && !(+clamp[1] < +clamp[2])) fails.push('eon-open.js: the desktop clamp has no room between its floor and its ceiling');
if (!/ON_ANDROID = \/Android\/i\.test\(navigator\.userAgent/.test(open)) fails.push('eon-open.js: nothing tells the Android surface apart from the desktop one');
if (/0\.296/.test(open)) fails.push('eon-open.js still carries the 0.296 fraction next to MARK_H');
if (!/ON_ANDROID \? MARK_H_ANDROID_DP :/.test(open)) fails.push('eon-open.js: the fixed Android size and the scaling desktop size are not selected by platform');

// the fraction must not survive as a second source of truth anywhere the splash is built
const walk = (dir, out = []) => {
  for (const f of readdirSync(dir)) {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
};
for (const f of walk(path.join(root, 'android'))) {
  if (!/\.(java|xml|gradle|kts|json|properties)$/.test(f)) continue;
  const t = readFileSync(f, 'utf8');
  if (/0\.296|fraction="/.test(t)) fails.push(`${path.relative(root, f)}: still sizes the mark as a fraction of the screen`);
}

// the shipped copies are the ones on the device: they must carry the same number, not the old fraction
for (const copy of ['desktop/renderer/eon-open.js', 'android/www/eon-open.js', 'android/android/app/src/main/assets/public/eon-open.js']) {
  const t = read(copy);
  if (!new RegExp('var MARK_H_ANDROID_DP = ' + m[1] + ';').test(t)) fails.push(`${copy}: not synced to MARK_H_ANDROID_DP = ${m[1]}`);
  if (/0\.296/.test(t)) fails.push(`${copy}: still carries the 0.296 fraction`);
}

const r = spawnSync('python3', [path.join(root, 'tools/make-splash-marks.py'), '--check'], { cwd: root, encoding: 'utf8' });
if (r.status !== 0) fails.push('splash bitmaps do not match the app\'s mark size:\n' + (r.stderr || r.stdout || '').trim());

if (fails.length) { fails.forEach(f => console.error('FAIL ' + f)); process.exit(1); }
console.log(`splash mark: ${m[1]} dp on Android (one number, read by the bitmap generator), window-scaled and clamped on desktop`);
