# AETHON EON v0.37 — Outbound Federated Messaging

## Included
- Added a dedicated authenticated `/api/federation/send-message` endpoint.
- Added a federation message composer to the Federation screen.
- Outbound messages are signed locally with the sender's Ed25519 identity key.
- Sending is restricted to verified local identities, allowlisted HTTPS node origins, known remote profiles, and accepted federation connections.
- Added persistent outbound message records with QUEUED, DELIVERED, and FAILED states.
- Outbound records are updated by the existing delivery worker as retries complete.
- Unified the federation message list to show inbound and outbound messages.
- Added migration `037-federation-outbound-messages.sql`.

## Security and limitations
- Message content is still plaintext at the application layer and is readable by the receiving server. HTTPS protects transport; this is **not end-to-end encryption**.
- Delivery status DELIVERED means the remote inbox endpoint accepted the event (2xx); it does not prove the recipient opened or read the message.
- Cross-node live integration and browser UI automation were not available in this build environment.

## Deployment
1. Back up D1.
2. Apply `migrations/037-federation-outbound-messages.sql` once, after v0.36 migration.
3. Deploy Worker/Pages Functions and static assets together.
4. Keep `FEDERATION_ALLOWED_NODES`, `FEDERATION_TRUSTED_KEYS`, and delivery/process secrets correctly configured.
5. Schedule or invoke the existing delivery worker using `FEDERATION_DELIVERY_SECRET`.
