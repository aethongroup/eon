# AETHON EON v0.36 — Federated Messaging Foundation

## Included
- Added the signed `message.created` federation event type.
- Added inbound message processing for active, verified local recipient identities.
- Requires an accepted federation connection between sender and recipient.
- Validates message UUID, HTTPS allowlisted sender origin, non-empty body and 2,000-character limit.
- Persists inbound messages with owner/entity scoping, source-event deduplication and read timestamps.
- Added authenticated API: `GET /api/federation/messages?entity_id=...`.
- Added authenticated read-marking API: `POST /api/federation/messages` with `entity_id` and `message_ids`.
- Federation screen now displays received cross-node messages.
- Added migration `036-federated-messaging.sql`, including a safe inbox-event table rebuild to extend its CHECK constraint while preserving existing events.

## Security and protocol boundary
- Message events are authenticated using the existing AETHON-FED/0.3 Ed25519 envelope.
- Transport is expected to use HTTPS.
- **This release does not provide end-to-end encryption.** Message bodies are readable by the receiving server and stored as application data. Do not describe this as E2E encrypted messaging.
- Outbound message composition and key exchange are not included yet.

## Deployment
1. Back up the D1 database.
2. Apply `migrations/036-federated-messaging.sql` once.
3. Deploy the Worker/Pages Functions and static assets together.
4. Ensure sender public IDs remain configured in `FEDERATION_TRUSTED_KEYS` and node origins in `FEDERATION_ALLOWED_NODES`.
5. Trigger the federation inbox processor using `FEDERATION_PROCESS_SECRET`.

A live deployment and two-node integration test have not been performed in this build environment.
