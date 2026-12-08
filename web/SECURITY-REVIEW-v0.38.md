# Security review — v0.38

- Signing and encryption key types are distinct: existing Ed25519 signing identity is not reused for ECDH.
- Encryption uses a fresh ephemeral P-256 key pair and fresh 32-byte salt / 12-byte AES-GCM IV per message.
- HKDF-SHA-256 derives a 256-bit AES-GCM key from ECDH shared secret.
- AES-GCM additional authenticated data binds protocol and message identities; context substitution is rejected.
- Private key material remains in caller memory; this module has no storage or network access.
- Residual risks: browser XSS can access keys held by the calling app; key authenticity/distribution and rotation are not implemented; legacy transport remains plaintext; algorithmic correctness is not a substitute for independent cryptographic audit.
