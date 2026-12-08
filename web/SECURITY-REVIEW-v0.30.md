# Security Review — v0.30 Federation Connections

## Implemented controls
- Authenticated account required for listing and mutating connection requests.
- Same-origin enforcement for state-changing requests.
- Local identity must be owned by the authenticated account, published and verified.
- Remote identity must be published and verified before a request is created.
- Recipient ownership is required to accept or reject; initiator ownership is required to cancel.
- Both identities are rechecked for active/verified state before acceptance.
- State transition updates are conditional on `status = 'PENDING'` to reduce race-condition risk.
- Request body is parsed with the shared byte-limited JSON reader.
- Public account email and private entity data are never returned by this API.
- Public-key rotation now removes the old verification and outstanding challenges.

## Remaining risks / limitations
- The current federation directory and connection table assume identities share one D1 database. They do not provide remote-server HTTP federation.
- No rate limiting or abuse throttling has been added to connection requests.
- No end-to-end encrypted cross-account messaging exists in this release.
- Existing accepted connection records are not automatically revoked on key rotation; consumers must require current active + verified profiles before trusting them.
- Browser-level tests were not run because `puppeteer-core` is not installed in the environment.
- Production D1 migration and deployment have not been performed.
