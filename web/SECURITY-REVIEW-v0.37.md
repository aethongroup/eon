# Security review — v0.37

- The send endpoint derives the owner from the authenticated account and verifies an active, proof-verified local federation profile.
- Target origins must be exact HTTPS origins in `FEDERATION_ALLOWED_NODES`; URL credentials, paths, query strings and fragments are rejected.
- The remote profile origin must match the selected target, and a matching accepted federation connection is mandatory.
- The endpoint reconstructs the expected message payload and verifies the Ed25519 signature against the local published public key before queueing.
- Message length is bounded to 2,000 characters; JSON request size is bounded by the shared parser.
- Duplicate event/message IDs are rejected by database uniqueness constraints.
- Residual risk: message body is plaintext to the sending/receiving servers and transit confidentiality relies on HTTPS. There is no E2E key agreement, forward secrecy, key rotation protocol, read receipt, or proof of recipient read state.
