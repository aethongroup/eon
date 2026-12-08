# Security review — v0.36

- `message.created` is accepted only after the existing federation inbox verifies the sender's Ed25519 signature and replay controls.
- The processor requires an active, verified local recipient identity and an ACCEPTED federation connection.
- Sender origin is normalized against `FEDERATION_ALLOWED_NODES`; untrusted origins are rejected.
- Message IDs are UUID-validated; body length is bounded to 2,000 characters; empty bodies are rejected.
- Messages are stored under the authenticated local account owner and target entity. The source event ID is unique to prevent duplicate persistence.
- Read marking is owner/entity scoped and only affects inbound messages.
- The API returns no-store responses through the shared JSON helper and requires same-origin writes plus authenticated account identity.
- Message bodies are **not end-to-end encrypted** in this release. HTTPS protects transport; receiving servers and authorized database operators can access stored plaintext. Do not use for sensitive content.
- Outbound message composition, encryption-key exchange, remote read receipts, and real two-node delivery validation remain future work.
