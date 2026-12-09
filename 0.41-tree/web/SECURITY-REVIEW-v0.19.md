# AETHON EON — v0.19 reliability and API hardening

Baseline: v0.18 security patch. This release is a narrow follow-up; it does not change product behavior or claim deployment.

## Changes
1. Authentication cache keys are now SHA-256 digests rather than raw bearer tokens; positive cache lifetime reduced from five minutes to 30 seconds; upstream auth request has a 4.5-second timeout and returned email is validated.
2. Sync rejects malformed payload shapes, caps declared request size, item count, per-item data, and aggregate data; D1 batch failures return a controlled 503 instead of an unhandled exception.
3. Public developer API chat rejects malformed/oversized bodies and fails closed when usage accounting is unavailable.
4. Marketplace install quota now fails closed when D1 accounting cannot be confirmed; publish requests validate JSON shape and size.
5. Developer key creation validates JSON shape and size.

## Verification performed in this environment
- JavaScript syntax check passed for the updated Cloudflare Functions files.
- Existing same-origin security regression test passed: 7 assertions.
- New reliability regression test passed: 3 assertions covering malformed sync payloads, D1 batch failure handling, and fail-closed developer API quota accounting.
- Cloudflare D1, authentication provider, deployment, and browser integration still require staging verification.

## Known limits
- A Content-Length check alone is not a complete streaming-body limit if a client omits the header. Cloudflare platform request limits remain an additional boundary; consider streaming byte-count enforcement in a later patch.
- 30-second auth cache means revocation may take up to 30 seconds to be observed by an isolate with a warm cache.
- Sync remains last-write-wins by client timestamp; conflict resolution and tombstone semantics need dedicated tests.
