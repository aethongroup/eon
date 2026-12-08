# Security review — v0.40

- Private ECDH key generation uses `extractable: false`; private CryptoKey material is persisted only in IndexedDB and is never sent to the server.
- The server registry accepts only public P-256 JWK coordinates and rejects private `d` material.
- Remote key trust changes require an authenticated owner, an active local federation profile, an accepted federation connection, and an exact SHA-256 fingerprint match.
- Remote keys remain unverified by default. Pinning is an explicit trust decision and must be based on an out-of-band fingerprint comparison.
- IndexedDB is not a hardware-backed vault and same-origin JavaScript can request decryption operations. XSS prevention remains essential.
- E2E transport integration, encrypted-at-rest persistence, key backup/recovery, multi-device sync, rotation/revocation protocol propagation, and live interoperability tests remain incomplete.
