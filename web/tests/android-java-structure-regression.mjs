/* The Android source has to at least parse, and an annotation has to be attached to something that can
   carry it. A misplaced @Override shipped a MainActivity that did not compile, and nothing in this
   program ever looked at the Java. This runs tools/java-check.py, which parses every .java file with
   javalang; it is not javac and does not resolve types, so it cannot catch an API that does not exist
   at this compileSdk - only the shape of the code. */
import { execFileSync } from 'node:child_process';

const root = new URL('../../', import.meta.url).pathname;
let out;
try {
  out = execFileSync('python3', [root + 'tools/java-check.py'], {
    encoding: 'utf8', env: { ...process.env, PYTHONPATH: '/tmp/pylib' }, stdio: ['ignore', 'pipe', 'pipe']
  });
} catch (e) {
  const msg = String(e.stdout || '') + String(e.stderr || '');
  if (msg.includes('javalang not installed')) {
    console.error('android java: javalang missing, so the Java source was NOT checked');
    process.exit(1);
  }
  console.error(msg.trim());
  process.exit(1);
}
console.log('android java: ' + out.trim().split('\n').pop());
