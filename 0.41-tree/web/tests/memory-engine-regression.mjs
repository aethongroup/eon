import assert from 'node:assert/strict';
import { rankMemories } from '../functions/_memory.js';

const now = 1_800_000_000_000;
const memory = [
  { type: 'episodic', text: 'The owner prefers Python for automation projects', ts: now - 86400000 },
  { type: 'semantic', text: 'AETHON EON entities have persistent digital identity', ts: now - 10 * 86400000 },
  { type: 'procedural', text: 'When deploying automation, run tests before release', ts: now - 2 * 86400000 },
  { type: 'episodic', text: 'The owner likes football and Juventus', ts: now - 86400000 },
  { type: 'episodic', text: 'The owner prefers Python for automation projects', ts: now - 86400000 },
  null,
  { type: 'bad-type', text: 'Python automation', ts: now }
];

const result = rankMemories(memory, 'How should I build Python automation?', 4, now);
assert.equal(result.length, 4);
assert.match(result[0].text, /Python.*automation/i);
assert.equal(result.filter(x => /prefers Python/.test(x.text)).length, 1);
assert.ok(result.every(x => typeof x.text === 'string' && x.text.length <= 300));
assert.equal(result.find(x => x.text === 'Python automation').type, 'episodic');
assert.equal(rankMemories(memory, 'unrelated query', 2, now).length, 2);
assert.deepEqual(rankMemories('not-an-array', 'query', 5, now), []);
assert.deepEqual(rankMemories(memory, 'query', 0, now), []);
console.log('memory-engine-regression: 7 assertions passed');
