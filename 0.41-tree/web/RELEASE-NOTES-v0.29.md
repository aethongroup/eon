# AETHON EON v0.29 — Federation Trust Protocol

## Scope
Adds Ed25519 proof-of-possession verification for explicitly published federation profiles. This is a trust primitive, not full cross-account federation or cross-account messaging.

## Changes
- Adds `PUT /api/federation` public proof flow with `action: "challenge"` and `action: "verify"`.
- Challenge issuance requires an active published profile with an Ed25519 raw public key (32 bytes, base64/base64url encoded).
- Challenges use 32 random bytes, expire after five minutes, and are deleted after successful verification.
- Verification checks an Ed25519 signature over the exact UTF-8 message returned as `signing_message`.
- Successful proof records `verified_at` and a SHA-256-derived key fingerprint in `entity_federation_verifications`.
- Public profile lookup now reports `verified`, `verified_at`, and `key_fingerprint` without exposing owner/account data.
- New profiles advertise `AETHON-FED/0.2`. Existing v0.28 profiles remain readable and unverified until they complete proof.
- Unsupported legacy public-key encodings remain listed but cannot be verified until republished with a 32-byte Ed25519 raw public key.

## Security boundaries
- Verification proves possession of the private key corresponding to the published public key; it does not prove a real-world identity or independently validate account ownership at another service.
- Challenge lifetime is five minutes and successful challenges are deleted. Public challenge issuance still needs production rate limiting and periodic expiry cleanup.
- Cross-account messaging, remote relationship acceptance, key rotation/revocation workflows, and browser CORS federation policy are not implemented.

## Deployment
Apply the appended `schema.sql` migration to Cloudflare D1 before deploying. The archive has not been deployed to the live site.

## Tests
- `tests/federation-proof-regression.mjs`: 8 assertions (challenge, valid proof, invalid proof, expiry).
- `tests/federation-regression.mjs`: 6 assertions.
- Full regression suite and SQLite schema execution passed locally.
