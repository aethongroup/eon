# AETHON EON v0.34 — Federation Interaction Center

## Scope
Adds a user-facing federation inbox for signed remote connection requests, human accept/reject decisions, and signed response delivery through the existing outbox.

## User interface
- New route: `#/federation` and a home quick-command link.
- Select a local entity, publish its Ed25519 public identity, and complete proof-of-possession verification.
- Review incoming remote connection requests.
- Accept or reject a pending request. The browser signs the response using the entity's local private key; the signed envelope is queued to the remote node before the local request state is updated.

## API changes
- `GET /api/federation/remote-connections?entity_id=...` now includes the sender's recorded `remote_origin`.
- `POST /api/federation/remote-connections` updates a pending request to `ACCEPTED` or `REJECTED` only for the owner of the recipient entity's verified local identity.

## Remote origin binding
- A signed `connection.requested` or `profile.updated` event may include `payload.node_origin`.
- The processor stores this origin only when it is HTTPS and appears in `FEDERATION_ALLOWED_NODES`.
- The origin is used as the destination for signed responses. Events without a valid allowlisted origin can be processed, but cannot receive an automated response from this UI.

## Migration
Apply `migrations/034-federation-remote-origin.sql` to D1 before deploying. Fresh databases also include `node_origin` in `schema.sql`.

## Required configuration
- `FEDERATION_TRUSTED_KEYS`: trusted sender public IDs mapped to raw Ed25519 public keys.
- `FEDERATION_ALLOWED_NODES`: JSON array of exact HTTPS origins allowed for outbound delivery and remote-origin binding.
- `FEDERATION_PROCESS_SECRET` and `FEDERATION_DELIVERY_SECRET`: existing protected worker secrets.
- The local entity must use Ed25519, have a published profile, and pass proof-of-possession verification.

## Limitations
- This release handles incoming requests and signed decisions. It does not yet provide an outbound request composer or automated key discovery/rotation.
- Cross-server delivery still requires the scheduled/authorized delivery worker to run; queueing a response is not the same as confirmed delivery.
- Browser interaction and live two-node interoperability have not been tested in this environment.
