# AETHON EON v0.30 — Federation Connections

## Scope
Adds opt-in connection requests between independently owned, published and cryptographically verified public identities inside a shared federation directory backed by the same D1 database.

## API
- `GET /api/federation/connections?entity_id=<local-entity>` — list requests/connections for an owned entity.
- `POST /api/federation/connections` with `action=request`, `entity_id`, `target_public_id` — request a connection.
- `POST` with `action=accept|reject|cancel`, `entity_id`, `connection_id` — recipient accepts/rejects; initiator cancels.

## Security properties
- Requires authenticated account and same-origin writes.
- Both identities must be published and verified before a request is created.
- Only the recipient account can accept/reject; only the initiator can cancel.
- Accept rechecks that both identities remain active and verified.
- Does not expose account emails or private entity data.
- Requests are state-transition guarded (`WHERE status = 'PENDING'`).

## Limitations
This is cross-account federation within a shared D1 directory. It is not yet cross-server federation: separately deployed EON servers need signed remote discovery, outbound HTTP transport, replay protection, rate limits and trust policy. Messages remain same-account only.

## Deployment
Apply the appended `schema.sql` migration to D1 before deploying the Pages Functions.
