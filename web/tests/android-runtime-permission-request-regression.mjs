/* He opens the app and gets a screen that lists the permissions instead of Android's own dialogs. The fix
   has two halves and this checks both, statically, because no APK is built in this environment:
     - every permission the manifest declares that has a runtime dialog is actually asked for, and asked
       for with ActivityCompat.requestPermissions (the real dialog), not only described on a screen;
     - nothing is requested that the manifest does not declare, which returns denied instantly and is
       exactly how POST_NOTIFICATIONS went unasked while three undeclared ones sat in runtimeFor().
   It also requires the shape that makes the asking work on ColorOS: one dialog at a time, a first-open
   run, a moment-of-use entry point, and a permanent-denial branch that points at App info. */
import { readFileSync } from 'node:fs';

const manifest = readFileSync(new URL('../../android/android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8');
const java = readFileSync(new URL('../../android/android/app/src/main/java/com/aethon/eon/MainActivity.java', import.meta.url), 'utf8');
const fails = [];

const declared = [...manifest.matchAll(/<uses-permission android:name="android\.permission\.([A-Z_]+)"/g)].map(m => m[1]);
/* Normal permissions have no dialog at all; INTERNET is the only one of the six. */
const NORMAL = ['INTERNET'];
const RUNTIME = declared.filter(p => !NORMAL.includes(p));

/* Each runtime permission must appear in the Java as a string Android knows, and be reachable through a
   request call. POST_NOTIFICATIONS is written as a literal so the file compiles below API 33. */
const LITERAL = { POST_NOTIFICATIONS: 'android.permission.POST_NOTIFICATIONS' };
for (const p of RUNTIME) {
  const needle = LITERAL[p] || 'Manifest.permission.' + p;
  if (!java.includes(needle)) fails.push(`${p} is declared in the manifest but the app never names it, so its dialog can never be raised`);
}

/* The other direction: anything the Java asks for must be declared, or Android answers denied at once. */
const named = [...java.matchAll(/Manifest\.permission\.([A-Z_]+)/g)].map(m => m[1])
  .concat([...java.matchAll(/"android\.permission\.([A-Z_]+)"/g)].map(m => m[1]));
for (const p of [...new Set(named)]) {
  if (!declared.includes(p)) fails.push(`the app asks for ${p}, which the manifest does not declare: that request is denied without a dialog`);
}

/* The real dialog, from the system, one at a time. */
if (!/ActivityCompat\.requestPermissions\(this,\s*p,\s*ASK_CODE\)/.test(java)) fails.push('no ActivityCompat.requestPermissions call: the app is not raising the system dialog');
if (!/public void onRequestPermissionsResult\(/.test(java)) fails.push('no onRequestPermissionsResult: the next dialog can never be raised after the first answer');
if (!/onRequestPermissionsResult[\s\S]{0,900}?askNext\(\);/.test(java)) fails.push('onRequestPermissionsResult does not continue the queue, so the person gets one dialog and silence');
if (!/private void askNext\(\)[\s\S]{0,700}?while \(!askQueue\.isEmpty\(\)\)/.test(java)) fails.push('no sequential queue: a bulk request is what ColorOS denies by reflex');

/* First open, and the moment of use. */
if (!/firstOpenDone/.test(java) || !/postDelayed\([\s\S]{0,200}?askAll\(\)/.test(java)) fails.push('the first open does not raise the dialogs');
if (!/public void request\(final String id\)[\s\S]{0,300}?ask\(id\)/.test(java)) fails.push('request(id) no longer raises a dialog, so the action that needs a permission cannot ask for it');
if (!/@JavascriptInterface[\s\S]{0,120}?public void requestAll\(\)/.test(java)) fails.push('requestAll is not exposed to the page');

/* The only case where a line pointing at App info is correct. */
if (!/shouldShowRequestPermissionRationale/.test(java)) fails.push('no permanent-denial branch: the app cannot tell "not asked yet" from "blocked for good"');

/* No screen listing permissions on open: the page must ask, not describe. */
const js = readFileSync(new URL('../public/eon.js', import.meta.url), 'utf8');
if (/window\.eonAndroid\.requestAll/.test(js) === false && /eonAndroid\.request\(/.test(js) === false) fails.push('the page never calls the native request path');

if (fails.length) { fails.forEach(f => console.error(f)); process.exit(1); }
console.log(`android permissions: ${RUNTIME.length} runtime permissions, each declared and asked with the system dialog, one at a time, on first open and at use`);
