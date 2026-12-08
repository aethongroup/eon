# Security review — v0.35

## Controls added
- Outbound requests require an authenticated account and same-origin write request.
- The sender must own an active, verified federation profile.
- The request envelope is verified against the sender's registered Ed25519 public key before queueing.
- Signed payload fields are cross-checked against the API request fields to prevent mismatched metadata.
- Timestamp freshness, nonce format, event type, UUIDs, and payload size are checked.
- Destination must be an exact allowlisted HTTPS origin; same-node targets are rejected.
- Outgoing connection state and outbox delivery are committed in one D1 batch.
- Incoming accept/reject events update only the matching pending outgoing connection.

## Remaining risks / limits
- Delivery is asynchronous; queue acceptance is not remote delivery confirmation.
- The federation allowlist and trusted-key configuration remain operator-managed.
- No live two-node integration test or browser automation test was run in this environment.
- Cross-server direct messaging and end-to-end encryption are not part of this release.
