// The home header used to say "SYSTEM STATUS / OPTIMAL" and "Active consciousness / LIVE" while the
// entity list underneath said "No entities yet". A confident status over an empty system is the defect:
// the status must be derived from what is actually stored, and the claim word "consciousness" has to go
// (the About page already says the product claims no consciousness).
import { readFileSync } from 'node:fs';

const js = readFileSync(new URL('../public/eon.js', import.meta.url), 'utf8');
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); };

// 1. The status value is computed from the entity list, and OPTIMAL is reachable only through "act".
const m = js.match(/var stV=([^;]+);/);
ok(m, 'the home status value is no longer a computed expression (var stV=...) - this check measures nothing');
const expr = m ? m[1] : '';
ok(/^es\.length\?/.test(expr), `the status value does not start from the entity count: ${expr.slice(0, 60)}`);
ok(/act\?L\('OPTIMAL'/.test(expr), 'OPTIMAL is not gated on there being an active entity');
ok((js.split("L('OPTIMAL'").length - 1) === 1, 'OPTIMAL is printed somewhere else as well, so this check cannot bound it');

// 2. Run the real expression through the four states it can be in, and through a planted control.
const L = (en) => en;
const state = new Function('es', 'quar', 'act', 'L', 'return ' + expr);
ok(state([], 0, 0, L) === 'NO ENTITIES', 'an empty system does not read NO ENTITIES');
ok(state([{}, {}], 0, 0, L) === 'PAUSED', 'entities with nothing active do not read PAUSED');
ok(state([{}, {}], 0, 2, L) === 'OPTIMAL', 'active entities do not read OPTIMAL');
ok(state([{}, {}], 1, 1, L) === 'ATTENTION', 'a quarantined entity does not read ATTENTION');
// The control: the old constant must fail the same assertion, or the check above proves nothing.
const old = new Function('es', 'quar', 'act', 'L', "return (quar?L('ATTENTION'):L('OPTIMAL'))");
ok(old([], 0, 0, L) !== 'NO ENTITIES', 'the planted control did not fail, so the empty-state check is vacuous');

// 3. The dot agrees with the words: no green light over an empty system.
ok(/var stD=es\.length\?/.test(js), 'the status dot is not derived from the entity count');

// 4. The two section pills: LIVE only when there is something to be live about.
ok(/\(act\?'<span class="live"><i class="dot ok"><\/i>'\+L\('LIVE'/.test(js), 'the active-entities pill still shows LIVE unconditionally');
ok(/\(DB\.audit\.length\?'<span class="live"><i class="dot ok"><\/i>'\+L\('LIVE'/.test(js), 'the feed pill still shows LIVE unconditionally');
ok(!js.includes("'Active consciousness'"), 'the home still calls the section "Active consciousness"');

if (fails.length) { fails.forEach(f => console.error(f)); process.exit(1); }
console.log('status: empty system reads NO ENTITIES with a muted dot, OPTIMAL needs an active entity, no consciousness claim');
