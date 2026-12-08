'use strict';
// API paths the desktop app may forward to the EON server. Keep in sync with the routes eon.js calls:
// web/tests/desktop-api-paths-regression.mjs fails if the front-end uses a path this list rejects.
// Federation worker endpoints (process, delivery) are secret-protected server jobs and are never forwarded.
const TOP = ['think', 'sync', 'keys', 'market', 'v1', 'relations', 'messages', 'reputation', 'governance', 'health', 'version', 'session'];
const FED = ['connections', 'remote-connections', 'outgoing-connections', 'inbox', 'outbox', 'node', 'messages', 'send-message', 'encryption-keys', 'encryption-key-trust'];
const RE_TOP = new RegExp('^/api/(?:' + TOP.join('|') + ')(?:[/?]|$)');
const RE_FED = new RegExp('^/api/federation(?:[?]|$|/(?:' + FED.join('|') + ')(?:[/?]|$))');
function isAllowedApiPath(p) {
  return typeof p === 'string' && p.length <= 2048 && !p.includes('..') && !/[\u0000-\u001f\\]/.test(p) && (RE_TOP.test(p) || RE_FED.test(p));
}
module.exports = { isAllowedApiPath };
