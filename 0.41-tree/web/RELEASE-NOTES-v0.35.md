# AETHON EON v0.35 — Outbound Federation Connections

## Added
- Initiate cross-server connection requests from the Federation Center.
- Sign `connection.requested` envelopes with the local Ed25519 identity.
- Queue requests only when the destination HTTPS origin is exactly allowlisted.
- Persist outgoing requests and display remote public ID, target origin, and connection state.
- Process signed `connection.accepted` / `connection.rejected` responses against the matching outgoing request.

## Security and protocol
- The server verifies the local published identity, signed envelope, event type, timestamp, nonce, recipient ID, and allowlisted HTTPS target.
- Outgoing request records and outbox entries are written together using the D1 batch API.
- Same-node targets are rejected.
- Remote responses still require existing federation inbox signature verification and trusted sender configuration.

## Deployment
1. Apply `migrations/035-federation-outgoing-connections.sql` to an existing v0.34 database.
2. For fresh installations, `schema.sql` includes the v0.35 table.
3. Keep `FEDERATION_ALLOWED_NODES`, `FEDERATION_TRUSTED_KEYS`, `FEDERATION_PROCESS_SECRET`, and `FEDERATION_DELIVERY_SECRET` configured on each participating node.
4. Run the federation outbox delivery worker and inbox processor on both nodes.
5. Publish and verify the local Ed25519 identity before sending requests.

## Limitations
- This release completes the outbound connection-request workflow; it does not implement cross-server direct messaging or end-to-end message encryption.
- `QUEUED` means accepted into the local outbox, not confirmed delivered to the remote node.
- A real two-node deployment test and browser-driven UI test were not available in this build environment.
