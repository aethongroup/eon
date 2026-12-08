#!/usr/bin/env node
/* The Android tree's own Java, compiled before it is packaged.
   The APK build died on `variable dl might not have been initialized` - a listener naming itself
   inside its own initializer - and a suite of static checks could not see it, so the APK agent was
   acting as the compiler. This runs a real javac over android/android/app/src/main/java.

   There is no Android SDK here, so the platform classes are compiled from tools/javastubs: minimal
   declarations of exactly the Android, AndroidX, Capacitor and org.json members this app uses. That
   is enough for javac to do its real work - definite assignment, self-reference, missing returns,
   unreachable code, generics, overload resolution - on the code we write, which is where the fault was.

   A missing JDK is a failure, never a skip: a compile step that quietly passes without compiling is
   worse than no compile step. Get one with
     curl -sL -o /tmp/jdk.tgz https://api.adoptium.net/v3/binary/latest/17/ga/linux/x64/jdk/hotspot/normal/eclipse
     mkdir -p /tmp/jdk && tar xzf /tmp/jdk.tgz -C /tmp/jdk --strip-components=1
   or set JAVA_HOME. */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAIN = path.join(root, 'android/android/app/src/main/java');
const STUBS = path.join(root, 'tools/javastubs');

function findJavac() {
  const tries = [];
  if (process.env.JAVA_HOME) tries.push(path.join(process.env.JAVA_HOME, 'bin', 'javac'));
  tries.push('/tmp/jdk/bin/javac', '/usr/lib/jvm/default-java/bin/javac');
  const which = spawnSync('which', ['javac'], { encoding: 'utf8' });
  if (which.status === 0 && which.stdout.trim()) tries.push(which.stdout.trim());
  return tries.find(p => p && fs.existsSync(p)) || null;
}
const walk = (dir, out = []) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f, out); else if (f.endsWith('.java')) out.push(f);
  }
  return out;
};

const javac = findJavac();
if (!javac) {
  console.error('java: no javac found (set JAVA_HOME or install a JDK at /tmp/jdk). This check never passes without compiling.');
  process.exit(1);
}
if (!fs.existsSync(MAIN)) { console.error('java: no main sources at ' + MAIN); process.exit(1); }
const sources = walk(MAIN);
if (!sources.length) { console.error('java: no .java files under android/android/app/src/main/java'); process.exit(1); }

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'eon-java-'));
const stubOut = path.join(out, 'stubs');
const appOut = path.join(out, 'app');
fs.mkdirSync(stubOut); fs.mkdirSync(appOut);

const run = (args, label) => {
  const r = spawnSync(javac, args, { encoding: 'utf8' });
  if (r.status !== 0) {
    console.error(`java: ${label} failed\n` + (r.stderr || r.stdout || '').trim());
    process.exit(1);
  }
};
const stubs = walk(STUBS);
run(['-nowarn', '-d', stubOut, ...stubs], `platform stubs (${stubs.length} files)`);
run(['-nowarn', '-Xlint:-options', '-cp', stubOut, '-d', appOut, ...sources], `app sources (${sources.length} files)`);

const classes = walk(appOut).length + (fs.readdirSync(appOut, { recursive: true }).filter(f => String(f).endsWith('.class')).length);
console.log(`java: ${sources.length} source file(s) compiled by javac against ${stubs.length} platform stubs, 0 errors`);
fs.rmSync(out, { recursive: true, force: true });
