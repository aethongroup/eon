# Security Review — v0.31

## Added controls
- Ed25519 signature verification against a server-configured allowlist.
- Signed canonical payload digest binds event contents to the signature.
- Timestamp freshness check (±5 minutes).
- Unique sender/nonce and event ID constraints for replay/idempotency.
- Strict envelope schema, 8 KiB request cap, 4 KiB canonical payload cap, and event-type allowlist.
- Inbox events are queued only; no remote event is automatically applied.

## Operational requirements
- Keep `FEDERATION_TRUSTED_KEYS` restricted to trusted identities and manage it as a secret/configuration change.
- Synchronize server clocks.
- Periodically delete expired rows from `federation_inbox_nonces`.
- Add outbound rate limiting and delivery retry policy before enabling broad federation.

## Remaining risks / limitations
- Static allowlist changes require operator configuration; no automated trust negotiation is implemented.
- Inbox storage needs operational quotas/retention and monitoring.
- The event processor is intentionally absent; pending events require a separately reviewed processor.
- No cross-server end-to-end messaging is implemented.
