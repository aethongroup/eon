/* A suite of static checks cannot see a Java compile error, and for four builds the APK agent was the
   only compiler this tree had. This runs the real one. It fails - loudly - when no JDK is present,
   because a compile step that passes without compiling is the fault it exists to prevent. */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const r = spawnSync(process.execPath, [path.join(root, 'tools/java-check.mjs')], { encoding: 'utf8' });
if (r.status !== 0) { process.stderr.write((r.stderr || '') + (r.stdout || '')); process.exit(1); }
process.stdout.write((r.stdout || '').trim() + '\n');
