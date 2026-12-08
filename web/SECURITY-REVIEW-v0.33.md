# Security Review — v0.33

## Controls added
- Processing endpoint requires a server-side bearer secret and never accepts that secret in a request body.
- Event sender must still exist in the explicit trusted-key map at processing time.
- Remote public keys are taken from trusted configuration; an event cannot replace its own verification key.
- Profile updates are bound to the signed sender public ID.
- Connection requests can target only an active, locally owned, cryptographically verified federation profile.
- Event types are handled through a fixed allowlist; no arbitrary command execution is implemented.
- Processing batch is capped at 10 events per invocation.
- Owner-facing remote connection listing requires account authentication and ownership of the verified recipient profile.

## Remaining risks / limitations
- Configure a high-entropy `FEDERATION_PROCESS_SECRET`, rotate it if exposed, and invoke the processor only from trusted infrastructure.
- D1 processing currently relies on event status transitions and uniqueness constraints; operational concurrency/load testing is still required.
- Trust-key rotation/revocation needs coordinated operations across nodes.
- Inbox retention and nonce cleanup need a scheduled maintenance task.
- No production cross-node test has been performed; do not treat local regression tests as proof of deployment security.
- Remote connection approval and signed outbound response workflows are not included in this release.
