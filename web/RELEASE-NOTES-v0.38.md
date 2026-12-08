# AETHON EON v0.38 — E2E Cryptography Primitives

## Added
- Browser-side P-256 ECDH key-pair generation for encryption identities, separate from Ed25519 federation signing identities.
- Per-message ephemeral P-256 ECDH, HKDF-SHA-256 key derivation, and AES-256-GCM authenticated encryption.
- Authenticated context binds protocol, message ID, sender public ID, and recipient public ID.
- Strict envelope/version/length checks and UTF-8 decoding.
- Crypto module does not persist, upload, log, or synchronize private keys.

## Important limitations
- This is a cryptographic primitive foundation, not a completed end-to-end messaging deployment.
- Encryption keys are not yet advertised, exchanged, pinned, rotated, or revoked through federation profiles.
- Existing message transport and database still carry plaintext message bodies. Do not send sensitive content expecting E2E protection in this release.
- No live two-node interoperability test or production security audit has been performed.

## Integration
`public/federation-crypto.js` exposes `window.AETHONE2E` with `generateKeyPair()`, `encryptFor(publicKey, plaintext, context)`, and `decrypt(envelope, privateKey, expectedContext)`.

## Upgrade
No database migration is required for this release. Deploy the updated `public/` assets together.
