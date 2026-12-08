# AETHON EON v0.28 — Federation Directory Foundation

## Scope
This release adds an opt-in public identity directory as the first federation building block. It does **not** implement cross-account messaging, remote relationship acceptance, ownership transfer, or cryptographic message verification.

## Changes
- Added `entity_federation_profiles` D1 table with owner-scoped management and unique public IDs.
- Added `GET /api/federation` for an authenticated account to list its published/unpublished profiles.
- Added `POST /api/federation` actions:
  - `publish`: explicitly publishes an entity display name and public key.
  - `unpublish`: disables public lookup without deleting the profile.
- Added unauthenticated `GET /api/federation?public_id=<uuid>` returning only explicitly published public fields.
- Added strict JSON byte limits, entity ownership checks, same-origin checks for writes, bounded public fields, and no-store JSON responses.
- Updated frontend version marker to `0.28`.

## Privacy and security boundaries
- Nothing is published until the account owner explicitly calls `publish`.
- Public lookup returns only public ID, display name, public key, protocol label, and timestamps; it never returns owner identifiers, private entity data, memory, messages, or account email.
- `unpublish` immediately removes the profile from public lookup while retaining the owner's record for later republishing.
- Public-key format is bounded and character-filtered, but this release does not yet verify signatures against it.
- Public endpoint rate limiting and key-rotation workflow remain future work.

## Deployment
Apply the appended `schema.sql` migration to Cloudflare D1 before deploying the Pages Functions. This archive has not been deployed to the live site.

## Tests
`tests/federation-regression.mjs` covers publish, public lookup, malformed key rejection, unpublish visibility, and origin enforcement. Run it with Node.js.
