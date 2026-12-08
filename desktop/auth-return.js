'use strict';
// The sign-in code comes back through the app's own scheme. The desktop shell loads the app from
// file://, and the account backend refuses file:// returns outright (400 bad_return), so the custom
// scheme is the only route in. EON's scheme is aethoneon:; eon: is still accepted so a link or a
// window left over from an older build can finish.
const AUTH_SCHEMES = ['aethoneon', 'eon'];
const CODE_RE = /^[0-9a-f]{64}$/;

function codeFromAuthUrl(u) {
  if (typeof u !== 'string' || !u) return null;
  let parsed;
  try { parsed = new URL(u); } catch (e) { return null; }
  const scheme = String(parsed.protocol || '').replace(':', '').toLowerCase();
  if (!AUTH_SCHEMES.includes(scheme)) return null;
  const code = parsed.searchParams.get('code');
  return code && CODE_RE.test(code) ? code : null;
}

module.exports = { AUTH_SCHEMES, CODE_RE, codeFromAuthUrl };
