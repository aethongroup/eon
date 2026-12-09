# AETHON EON v0.31 — Cross-Server Federation Inbox

## Scope
Adds a first cross-server transport boundary: node discovery metadata and an inbound signed-event inbox. It does not automatically execute remote events or trust arbitrary discovered nodes.

## Endpoints
- `GET /api/federation/node` — public node capability and protocol metadata.
- `POST /api/federation/inbox` — receive a signed FED/0.3 event.

## Trust configuration
Configure the Cloudflare Pages environment variable `FEDERATION_TRUSTED_KEYS` as a JSON object mapping trusted sender `public_id` values to Ed25519 raw 32-byte public keys encoded as unpadded base64url. Example shape:

```json
{"123e4567-e89b-42d3-a456-426614174000":"BASE64URL_RAW_ED25519_PUBLIC_KEY"}
```

This is an explicit static trust allowlist. Discovery does not automatically add a node or identity to the allowlist.

## Signed envelope
The sender signs this UTF-8 message using Ed25519:

`AETHON-FED/0.3\nPOST\n/api/federation/inbox\n{sender_public_id}\n{timestamp_ms}\n{nonce}\n{event_id}\n{event_type}\n{sha256(canonical_json(payload))}`

Canonical JSON sorts object keys recursively. Nonces must be base64url, 16–64 decoded bytes. Timestamps must be within five minutes. Supported event types: `connection.requested`, `connection.accepted`, `connection.rejected`, `profile.updated`.

## Safety properties
- Only explicitly allowlisted Ed25519 public keys are accepted.
- Signatures cover sender, method, path, timestamp, nonce, event ID, event type and payload digest.
- Five-minute clock-skew window and unique sender+nonce/event ID constraints mitigate replay and duplicate delivery.
- Valid events are queued as `PENDING`; receiving an event does not automatically create a connection, modify a profile, or trigger a sensitive action.

## Limitations
This is an inbound transport foundation, not complete bidirectional federation. Outbound delivery, retries, delivery receipts, key rotation/discovery, automated trust enrollment, event processing UI, and end-to-end federated messaging remain future work. Apply the appended D1 schema before deployment.
