# AETHON EON v0.32 — Federation Delivery Engine

## Scope
Adds an authenticated outbound delivery queue for signed FED/0.3 events, explicit target-origin allowlisting, bounded retries, and delivery status reporting. It builds on v0.31's signed inbound inbox. It does not create trust automatically and does not process remote business events automatically.

## New endpoints
- `POST /api/federation/outbox` — enqueue a locally owned, verified sender's signed envelope for an allowlisted HTTPS node.
- `GET /api/federation/outbox?entity_id=...` — list delivery status for a locally owned federation identity.
- `POST /api/federation/delivery` — dispatch up to 10 due deliveries. Requires `Authorization: Bearer <FEDERATION_DELIVERY_SECRET>`.

## Required Cloudflare configuration
- `FEDERATION_ALLOWED_NODES`: JSON array of exact HTTPS origins, e.g. `["https://node-b.example"]`. Origins with paths, query strings, credentials, or non-HTTPS schemes are rejected.
- `FEDERATION_DELIVERY_SECRET`: long random secret used only by a trusted scheduler/operator to trigger dispatch.
- `FEDERATION_TRUSTED_KEYS`: still required on receiving nodes, as documented in v0.31.

## Delivery semantics
- The sender's event envelope is signed by its Ed25519 key and verified locally before enqueueing.
- Queue states: `QUEUED`, `SENDING`, `RETRY`, `DELIVERED`, `FAILED`.
- Retries use bounded exponential delays; up to 8 attempts. HTTP 4xx responses other than 429 are terminal.
- A stale `SENDING` lease can be reclaimed after two minutes.
- Receiver HTTP 2xx means accepted into the remote inbox, not that the remote event was processed.
- Receiver-side event ID and sender+nonce uniqueness remain the replay/idempotency controls.

## Deployment
Apply the new `federation_outbox` D1 table/index from `schema.sql`. Configure the two new environment variables. Schedule or securely invoke `POST /api/federation/delivery`; Cloudflare Pages does not run this endpoint automatically on a timer. Never expose the delivery secret to browser code.

## Limitations
No automatic scheduler, remote delivery receipt protocol, key rotation, cross-server trust enrollment, or end-to-end message encryption is included. Outbound target origins must be explicitly allowlisted. A successful HTTP 202 from a remote inbox confirms receipt/queueing only.
