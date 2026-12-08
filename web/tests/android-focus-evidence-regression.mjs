/* An Android gate must be able to refuse to measure before it photographs anything.
 *
 * EON's gate took its portrait shot twelve seconds after start and the file showed the phone's home screen.
 * The wrapper can now answer what is in front in one fixed key=value line, and the page asks for it on every
 * resume, so the gate parses a line and fails instead of measuring the launcher.
 *
 * mCurrentFocus itself is not readable by an ordinary app on modern Android, so the wrapper reports the
 * honest equivalent: the window's own focus, whether this process is in the foreground, and whether the
 * screen is awake. cur=unknown or app=background is the failure the gate needs.
 */
import { readFileSync } from 'node:fs';
const java = readFileSync(new URL('../../android/android/app/src/main/java/com/aethon/eon/MainActivity.java', import.meta.url), 'utf8');
const js = readFileSync(new URL('../public/eon-open.js', import.meta.url), 'utf8');
const fails = [];
const need = (src, re, msg) => { if (!re.test(src)) fails.push(msg); };
need(java, /@JavascriptInterface\s+public String focus\(\)\s*\{\s*return focusLine\(\);/, 'the wrapper exposes no focus() to the page');
need(java, /@JavascriptInterface\s+public void markFocus\(\)/, 'the wrapper cannot log the focus line on its own');
need(java, /private String focusLine\(\)/, 'there is no single place that builds the focus line');
need(java, /"focus cur="/, 'the line does not start with a fixed "focus cur=" key, so a gate cannot parse it');
for (const k of ['app=', 'wake=', 'top=']) need(java, new RegExp(k + '"'), `the focus line has no ${k} field`);
need(java, /hasWindowFocus\(\)/, 'window focus is not read, so cur= would be a claim rather than a reading');
need(java, /getMyMemoryState/, 'process importance is not read, so app= would be a claim rather than a reading');
need(java, /isInteractive\(\)/, 'wakefulness is not read');
need(js, /window\.eonAndroid\.focus\(\)/, 'the page never asks the wrapper what is in front on resume');
need(js, /var f = window\.eonAndroid\.focus\(\);[\s\S]{0,120}?window\.eonAndroid\.mark\(f\)/, 'the page asks for the focus line but never sends it to the bridge');
if (fails.length) { fails.forEach(f => console.error('FAIL ' + f)); process.exit(1); }
console.log('android focus evidence: the wrapper answers focus cur=/app=/wake=/top= from what it reads, and the page sends it to the bridge on resume');
