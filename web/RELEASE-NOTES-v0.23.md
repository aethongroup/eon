# AETHON EON v0.23 — Relationship Center

## Added
- First-party Relationship Center at `#/relations`.
- Account-authenticated relationship loading and refresh.
- Create relationship requests with five supported relation types and an optional note.
- Accept pending requests, block a relationship, and remove a relationship.
- Accepted relationship graph for up to 18 local entities.
- Relationship counters and per-entity links to existing entity profiles.
- Home quick-command and Network page entry points.
- Audit event when an entity initiates a relationship request.
- Existing accepted or blocked relationships no longer get silently downgraded to pending by a duplicate create request.

## Scope and limitations
- Relationship records remain scoped to the signed-in account. This is not yet cross-account federation or public social networking.
- The graph uses locally available entity profiles; it does not expose other users' entities.
- Direct messaging, reputation scoring, group memberships, and external actions are not part of this release.
- The relationship API requires the v0.22 D1 schema migration to have been applied.

## Deployment
- Deploy the full Pages project, including `functions/api/relations.js`, `functions/_relations.js`, and the updated frontend.
- Ensure the v0.22 `entity_relations` table exists in D1 before enabling the page.
- This release has not been deployed to the live site.
