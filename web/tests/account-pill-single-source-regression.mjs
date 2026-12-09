/* One fact, one reader: who is signed in.
 *
 * The defect it guards: eon.js relabels the shared account control after that control has painted, so that a
 * label the control set to the signed-in address does not stay in the control's own English or Arabic word. The
 * guard it used asked the auth module on its own (AethonAuth.user()), which can still be empty for a moment
 * after a sign-in. The result was a button painted signed-in - class `on`, initials filled - whose label was
 * rewritten to "Sign in" about 130ms later: a control disagreeing with itself, which reads as a broken account
 * system rather than a translation fix.
 *
 * The rule: the pill's decision comes from the state the control painted (`on`, written by the same paint() that
 * sets the label), and the email EON displays comes from the control's account state (DatumAccount.user()).
 * Neither may read the auth module behind the control's back. Two readers for one fact is the same defect as a
 * version typed in four places.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(dir, '..', 'public', 'eon.js'), 'utf8');

/* Pull one function's body out of the file by brace matching, so an assertion is about that function and not
   about the file as a whole (AethonAuth appears elsewhere in eon.js and legitimately so: it opens the panel). */
function body(text, name) {
  const at = text.indexOf('function ' + name + '(');
  assert.ok(at > 0, 'eon.js still has ' + name + '()');
  let i = text.indexOf('{', at), depth = 0;
  for (let j = i; j < text.length; j++) {
    if (text[j] === '{') depth++;
    else if (text[j] === '}') { depth--; if (!depth) return text.slice(i, j + 1); }
  }
  throw new Error('unbalanced braces after ' + name);
}

/* The rule, applied to a source string. Kept separate so the planted controls below run the same code. */
function violations(text) {
  const pill = body(text, 'ownPillLabel'), mail = body(text, 'meEmail');
  const out = [];
  if (/AethonAuth/.test(pill)) out.push('ownPillLabel reads AethonAuth instead of the state the control painted');
  if (!/classList\.contains\('on'\)/.test(pill)) out.push("ownPillLabel does not check the control's painted `on` class");
  if (/AethonAuth/.test(mail)) out.push('meEmail reads AethonAuth, the auth module behind the control');
  if (!/DatumAccount/.test(mail)) out.push("meEmail does not read the shared control's account state");
  return out;
}

const found = violations(src);
assert.deepEqual(found, [], 'the pill and the email have one source: ' + found.join('; '));

/* Planted controls. Each is the defect the rule exists to catch, written back into the source; the same check
   must reject it, or the check is decoration. */
const plants = {
  'the old guard, back in ownPillLabel': src.replace(
    /if\(b\.classList\.contains\('on'\)\|\|\(meEmail\(\)\|\|''\)\.trim\(\)\)return;/,
    "if((meEmail()||'').trim())return;"),
  'the auth module, back in meEmail': src.replace(
    /function meEmail\(\)\{try\{var d=window\.DatumAccount;var u=d&&d\.user&&d\.user\(\);return \(u&&u\.email\)\|\|''\}/,
    "function meEmail(){try{var u=window.AethonAuth&&window.AethonAuth.user&&window.AethonAuth.user();return u&&u.email||''}")
};
let caught = 0;
for (const [what, text] of Object.entries(plants)) {
  assert.notEqual(text, src, 'the planted control actually changed the source: ' + what);
  if (violations(text).length) caught++;
  else throw new Error('the check did not catch the planted control: ' + what);
}

const pill = body(src, 'ownPillLabel'), mail = body(src, 'meEmail');
console.log('account pill: one reader of who is signed in (' + pill.length + ' + ' + mail.length +
  ' chars checked, ' + caught + ' of ' + Object.keys(plants).length + ' planted defects caught)');
