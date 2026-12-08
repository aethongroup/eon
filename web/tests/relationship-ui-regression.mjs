import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const js = await readFile(new URL('../public/eon.js', import.meta.url), 'utf8');
for (const token of [
  "function vRelations()", "function bindRelations()", "'/api/relations'",
  "data-rel-accept", "data-rel-block", "data-rel-delete",
  "Relationship Center", "#/relations", "relState.loaded", "RELATIONSHIPS"
]) assert.ok(js.includes(token), `missing UI feature: ${token}`);
assert.ok(js.includes("Manage entity relationships"), 'home entry point missing');
const api = await readFile(new URL('../functions/api/relations.js', import.meta.url), 'utf8');
assert.ok(api.includes("IN ('BLOCKED','ACCEPTED')"), 'duplicate create must preserve terminal relation states');
console.log('relationship UI regression: 11 assertions passed');
