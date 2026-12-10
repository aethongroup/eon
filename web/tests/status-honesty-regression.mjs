/* The home used to claim states it could not measure: "SYSTEM STATUS / OPTIMAL", a green dot over an empty
   system, and LIVE pills on sections with nothing in them. They were removed, not gated - a state string that
   cannot answer what would make it change is a claim about a machine we do not measure, and gating OPTIMAL on
   "there is an active entity" still asserted something about how the system was doing.
   This test protects the removal: none of those words may come back, and the planted control proves the check
   can still see them when they do. Measured against the build that shipped before the removal (e23c399), six of
   the seven were present in the served source - the header, OPTIMAL, stV, stD, the LIVE pill and the LIVE label;
   the consciousness claim had already gone. That is what this test is stopping from coming back. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const js = readFileSync(new URL('../public/eon.js', import.meta.url), 'utf8');
const BANNED = [
  ['the SYSTEM STATUS header', /SYSTEM STATUS/],
  ['the OPTIMAL state word', /L\('OPTIMAL'\)/],
  ['the status value expression', /\bstV=/],
  ['the status dot expression', /\bstD=/],
  ['a LIVE pill', /class="live"/],
  ['the LIVE label', /L\('LIVE'\)/],
  ['the consciousness claim', /Active consciousness/],
];
const scan = (src) => BANNED.filter(([, re]) => re.test(src)).map(([what]) => what);

assert.deepEqual(scan(js), [], 'the home renders a state it cannot measure again: ' + scan(js).join(', '));

/* Planted control: put the old shapes back into a copy of the source and require the same check to catch every
   one of them. If this passes with the defect present, the check above is vacuous. */
const planted = js
  + "\nvar stV=es.length?(act?L('OPTIMAL'):L('PAUSED')):'NO ENTITIES';"
  + "\nvar stD=es.length?'ok':'mute';"
  + "\nvar p='<span class=\"live\"><i class=\"dot ok\"></i>'+L('LIVE')+'</span>';"
  + "\nvar h='SYSTEM STATUS';var c='Active consciousness';";
const caught = scan(planted);
assert.equal(caught.length, BANNED.length,
  'the control planted ' + BANNED.length + ' removed claims and the check caught ' + caught.length + ': ' + caught.join(', '));

/* What replaced the claims has to be there, or the removal left a blank where a fact should be. */
assert(/L\('Audit'\)/.test(js), 'the Audit card is gone');
assert(/\[L\('Lifecycle'\),L\('Permissions'\),L\('Memory'\)\]/.test(js), 'the Audit card no longer says what it covers');

console.log('status honesty: 7 removed claims stay removed (header, OPTIMAL, stV, stD, LIVE pill, LIVE label, consciousness), the planted control trips all 7, and the Audit card still names what it covers');
