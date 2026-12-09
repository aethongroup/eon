# AETHON EON — v0.18 security hardening notes

Baseline: v0.17 source supplied by the project owner. This patch is deliberately narrow and preserves the existing application architecture.

## Changes in this build

1. **Strict Origin validation for state-changing browser endpoints**
   - `sameOrigin(request, true)` now requires an `Origin` header.
   - The comparison uses the full origin (scheme, host, and port), not just `host`.
   - Applied to `/api/think` POST, `/api/sync` PUT, developer-key POST/DELETE, and marketplace POST/DELETE.
   - Read-only endpoints retain compatibility with requests that legitimately omit `Origin`.

2. **Fail-closed usage accounting for the AI brain**
   - `/api/think` now returns `503 usage_unavailable` if D1 is not configured, the usage write fails, or the usage counter cannot be confirmed.
   - The previous fail-open behavior could allow unlimited model calls during a database outage.

3. **Request-shape validation**
   - `/api/think` rejects null, array, or non-object JSON bodies with `400 bad_json` rather than throwing while reading fields.

## Verification performed

- JavaScript syntax check passed for all 7 Cloudflare Functions JavaScript files.
- `tests/security-regression.mjs` exercises same-origin, missing-Origin, cross-host, cross-scheme, and cross-port cases (7 assertions).

## Not yet verified

- Cloudflare Pages deployment and D1 integration have not been exercised from this environment.
- Existing browser/Puppeteer test suites have not been run against the live site.
- Authentication cache revocation behavior, D1 concurrency/rate-limit behavior, and full sync conflict semantics remain separate audit items.

## Deployment caution

Deploy this build to a staging project first. Verify sign-in, entity chat/genesis/evolution, sync, key creation/deletion, and marketplace publish/install before promoting it to production.
