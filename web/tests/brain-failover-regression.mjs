/* A failover nobody has tested is the part of a chain that fails when it is needed.
 *
 * The chain is Groq, then Workers AI (two models), then Gemini. This test stubs the network and the binding, so it can
 * make the first link fail on purpose and require the next one's answer, make a link answer 429 and require
 * a retry after its window rather than an immediate failover, and require that no provider name reaches the
 * caller. Every case is a real call to brain(); nothing here reads the source.
 */
import { brain } from '../functions/_brain.js';

const fails = [];
const calls = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));

function setNet(handler) { globalThis.fetch = async (url, init) => handler(String(url), init); }
const jsonRes = (status, body, headers = {}) => ({ ok: status >= 200 && status < 300, status, headers: { get: k => headers[k.toLowerCase()] || null }, json: async () => body });
const groqOk = text => jsonRes(200, { choices: [{ message: { content: JSON.stringify({ reply: text, learn: [] }) } }] });
const gemOk = text => jsonRes(200, { candidates: [{ content: { parts: [{ text: JSON.stringify({ reply: text, learn: [] }) }] } }] });

// 1. The first link is down and the Workers AI binding answers: the second link carries the call.
{
  calls.length = 0;
  const env = { GROQ_KEY: 'k1', AI: { run: async () => { calls.push('ai'); return { response: JSON.stringify({ reply: 'answered by the binding', learn: [] }) }; } } };
  setNet(async url => { calls.push(/groq/.test(url) ? 'groq' : 'gemini'); return jsonRes(500, {}); });
  const r = await brain(env, 'prompt');
  if (!r.out || r.out.reply !== 'answered by the binding') fails.push('a dead first link did not fall through to the binding: ' + JSON.stringify(r));
  if (calls.join(',') !== 'groq,ai') fails.push('the chain did not try Groq then the binding: ' + calls.join(','));
}

// 2. The binding is present but the account allocation is spent: the third link must answer.
{
  calls.length = 0;
  const env = {
    GROQ_KEY: 'k1',
    AI: { run: async () => { calls.push('ai'); throw new Error('4006: you have used up your daily free allocation of 10,000 neurons'); } },
    GEMINI_KEY: 'k2',
  };
  setNet(async url => { calls.push(/groq/.test(url) ? 'groq' : 'gemini'); return /groq/.test(url) ? jsonRes(429, {}, { 'retry-after': '0' }) : gemOk('answered by the third link'); });
  const r = await brain(env, 'prompt');
  if (!r.out || r.out.reply !== 'answered by the third link') fails.push('a spent allocation did not fall through to the third link: ' + JSON.stringify(r));
  if (!calls.includes('ai')) fails.push('the binding was never tried');
}

// 2. A rate-limited link is retried after its window instead of being abandoned.
{
  calls.length = 0;
  let n = 0;
  const env = { GROQ_KEY: 'k1', GEMINI_KEY: 'k2' };
  setNet(async url => {
    calls.push(/groq/.test(url) ? 'groq' : 'gemini');
    if (/groq/.test(url)) { n++; return n === 1 ? jsonRes(429, { error: 'rate' }, { 'retry-after': '1' }) : groqOk('answered on the retry'); }
    return gemOk('gemini should not have been reached');
  });
  const t0 = Date.now();
  const r = await brain(env, 'prompt');
  const waited = Date.now() - t0;
  if (!r.out || r.out.reply !== 'answered on the retry') fails.push('a 429 did not get a retry: ' + JSON.stringify(r));
  if (calls.filter(c => c === 'groq').length !== 2) fails.push('the rate-limited link was called ' + calls.filter(c => c === 'groq').length + ' time(s), expected 2');
  if (calls.includes('gemini')) fails.push('the chain failed over before retrying the rate-limited link');
  if (waited < 900) fails.push('the retry did not wait for the window (' + waited + 'ms)');
}

// 4. A window longer than two seconds is honoured. A 2s cap made a 4s throttle look like a dead link, and with
//    the account allocation spent that reached the person as the daily-limit wall (8 Dec, 02:01 UTC).
{
  calls.length = 0;
  let n = 0;
  const env = { GROQ_KEY: 'k1', AI: { run: async () => { calls.push('ai'); throw new Error('4006: you have used up your daily free allocation'); } } };
  setNet(async url => {
    calls.push(/groq/.test(url) ? 'groq' : 'gemini');
    if (/groq/.test(url)) { n++; return n === 1 ? jsonRes(429, { error: 'rate' }, { 'retry-after': '4' }) : groqOk('answered after a long window'); }
    return jsonRes(500, {});
  });
  const t0 = Date.now();
  const r = await brain(env, 'prompt');
  const waited = Date.now() - t0;
  if (!r.out || r.out.reply !== 'answered after a long window') fails.push('a 4s window was not waited out: ' + JSON.stringify(r));
  if (calls.includes('ai')) fails.push('the chain moved on to the spent binding instead of waiting out the window: ' + calls.join(','));
  if (waited < 3900) fails.push('a retry-after of 4 was cut short at ' + waited + 'ms');
}

// 3. Two 429s on the first link, and the third link answers.
{
  calls.length = 0;
  const env = { GROQ_KEY: 'k1', GEMINI_KEY: 'k2' };
  setNet(async url => { calls.push(/groq/.test(url) ? 'groq' : 'gemini'); return /groq/.test(url) ? jsonRes(429, {}, { 'retry-after': '0' }) : gemOk('answered by the third link'); });
  const r = await brain(env, 'prompt');
  if (!r.out || r.out.reply !== 'answered by the third link') fails.push('a doubly rate-limited link did not fail over: ' + JSON.stringify(r));
}

// 4. Every link down: an error code, no text, and no provider name anywhere in the result.
{
  calls.length = 0;
  const env = { AI: { run: async () => { throw new Error('boom'); } }, GROQ_KEY: 'k1', GEMINI_KEY: 'k2' };
  setNet(async () => jsonRes(500, {}));
  const r = await brain(env, 'prompt');
  if (r.out) fails.push('a dead chain returned text');
  if (!r.error) fails.push('a dead chain returned no error code');
  const blob = JSON.stringify(r).toLowerCase();
  for (const name of ['groq', 'gemini', 'openai', 'google', 'cloudflare', 'workers ai']) if (blob.includes(name)) fails.push('the result carries a provider name: ' + name);
  if (Object.keys(r).some(k => !['out', 'error'].includes(k))) fails.push('the result carries fields beyond out/error: ' + Object.keys(r).join(','));
}

// 5. Nothing configured at all is its own state, not a crash.
{
  const r = await brain({}, 'prompt');
  if (r.error !== 'brain_not_configured') fails.push('an unconfigured chain did not report brain_not_configured: ' + JSON.stringify(r));
}

if (fails.length) { console.log('FAIL'); for (const f of fails) console.log('  - ' + f); process.exit(1); }
console.log('brain chain: Groq first, the binding second, a 429 retried after its window, failover proven link by link, no provider name in the result');
