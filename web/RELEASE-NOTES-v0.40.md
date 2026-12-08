# AETHON EON v0.40 — Local Key Vault

## Added
- Browser-side P-256 ECDH key generation with a non-extractable private `CryptoKey`.
- IndexedDB vault storing the private `CryptoKey`; only the public JWK is returned to application code for registration.
- Vault-backed encrypt/decrypt entry points using the existing ECDH + HKDF-SHA-256 + AES-256-GCM envelope format.
- Federation UI action to create or reuse a local vault key, register its public half, and announce it to accepted peers using signed `encryption.key.published` events.
- Remote key trust API that lists keys for accepted peers and pins/revokes a key only when the caller supplies the exact current SHA-256 fingerprint.
- Cache-busting updates for the crypto module and application bundle.

## Migration
No database migration is required; this release uses the v0.39 key registry tables.

## Security boundaries
- The private key is non-extractable through Web Crypto and is stored in browser IndexedDB. This does not protect against same-origin script compromise, malicious extensions, browser-profile compromise, or device compromise.
- Browser storage may be cleared or unavailable; losing the local private key makes messages encrypted to it unrecoverable.
- Public-key announcements are signed by the existing Ed25519 federation identity. A remote key remains `UNVERIFIED` until its fingerprint is independently checked and explicitly pinned through the trust API.
- This release does not yet switch the federated message transport to encrypted envelopes. Existing message records and message UI remain plaintext. Do not describe the deployed messaging system as E2E encrypted.
- No live two-node federation test or production deployment was performed in this build environment.
