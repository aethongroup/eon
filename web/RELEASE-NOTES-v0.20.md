# AETHON EON v0.20 — Input Hardening Patch

Baseline: v0.19 reliability patch. This release keeps the existing project structure and focuses on API request validation and sync integrity.

## Changes

- Added `readJson(request, maxBytes)` in `functions/_lib.js`. It enforces a UTF-8 byte limit using the actual request body, including requests without a `Content-Length` header.
- Applied bounded JSON parsing to `/api/think`, `/api/sync`, `/api/keys`, and `/api/market` mutation endpoints.
- Added basic shape and collection-size checks to `/api/think` requests.
- Changed `/api/sync` to reject malformed records, invalid keys, duplicate keys, unsafe timestamps, non-string values, and oversized values instead of silently skipping them.
- Validates the complete sync batch before creating D1 statements, avoiding partial preparation for a batch that later fails validation.
- Added `tests/input-hardening-regression.mjs` with regression coverage for unbounded request bodies, malformed sync keys, duplicate keys, and invalid timestamps.

## Local validation

- JavaScript syntax checks: 116/116 files passed.
- Security regression tests: 7 assertions passed.
- Reliability regression tests: 3 assertions passed.
- Input-hardening regression tests: 4 assertions passed.
- Language test: passed (no output).
- Browser-driven tests were not run because `puppeteer-core` is not installed in this environment.
- Cloudflare Pages/D1 staging deployment and live integration tests have not been performed.

## Deployment notes

Deploy to a separate Cloudflare Pages preview/staging environment first. Run the browser suite with the project's expected `puppeteer-core` dependency, then validate sync, auth, AI calls, key creation/deletion, and marketplace install/publish flows against a non-production D1 database. Do not overwrite production before backup and staging verification.
