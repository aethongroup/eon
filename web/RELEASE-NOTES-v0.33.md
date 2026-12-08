# AETHON EON v0.33 — Federation Event Processing Engine

## Scope
Processes signed, trusted events previously accepted into `federation_inbox_events`. Receipt alone still does not mutate federation state; the separate processing endpoint performs policy checks before materializing remote profiles and connection requests.

## Changes
- Added `POST /api/federation/process`, protected by `FEDERATION_PROCESS_SECRET`, processing at most 10 pending events per invocation.
- Added `profile.updated` processing. The sender ID must match the signed envelope sender; the public key is sourced from `FEDERATION_TRUSTED_KEYS`, not from event payload data.
- Added `connection.requested` processing. Requires a valid connection ID, a verified and active local recipient profile, a bounded display name, and a trusted sender.
- Added `connection.accepted` / `connection.rejected` processing for matching pending remote connection records.
- Invalid or no-longer-trusted events are marked `REJECTED` with a bounded machine-readable reason.
- Added `GET /api/federation/remote-connections?entity_id=...` for the owner to inspect requests addressed to their verified local identity.
- Added `federation_remote_profiles` and `federation_remote_connections` tables, plus migration `migrations/v0.33-federation-event-processing.sql`.
- Node discovery metadata now advertises event processing.

## Deployment configuration
- Apply `migrations/v0.33-federation-event-processing.sql` to D1.
- Configure `FEDERATION_PROCESS_SECRET` as a strong secret using Cloudflare secrets.
- Keep `FEDERATION_TRUSTED_KEYS` restricted to explicitly trusted sender public IDs and Ed25519 public keys.
- Invoke `/api/federation/process` from a trusted scheduler/worker using the bearer secret. Do not expose the secret in browser code.

## Limitations
- Processing is bounded to 10 events per invocation; schedule repeated invocations for backlog draining.
- The current processor supports signed profile updates and connection lifecycle events, not arbitrary remote commands or message execution.
- This release does not provide an approval UI or outbound signed response generation for remote connection requests.
- Multi-node end-to-end testing against independent live Cloudflare deployments remains required.
