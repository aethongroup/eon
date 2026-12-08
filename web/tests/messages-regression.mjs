import assert from 'node:assert/strict';
import { normalizeMessageInput } from '../functions/_messages.js';
const a = 'eon_0123456789', b = 'eon_abcdef0123';
assert.equal(normalizeMessageInput(null).error, 'bad_payload');
assert.equal(normalizeMessageInput([]).error, 'bad_payload');
assert.equal(normalizeMessageInput({sender:a,recipient:a,body:'hi'}).error, 'bad_payload');
assert.equal(normalizeMessageInput({sender:'bad',recipient:b,body:'hi'}).error, 'bad_payload');
assert.equal(normalizeMessageInput({sender:a,recipient:b,body:'   '}).error, 'bad_message');
assert.equal(normalizeMessageInput({sender:a,recipient:b,body:'x'.repeat(2001)}).error, 'bad_message');
assert.deepEqual(normalizeMessageInput({sender:a,recipient:b,body:'  hello  '}).value,
  {sender:a,recipient:b,body:'hello'});
console.log('messages regression: 7 assertions passed');
