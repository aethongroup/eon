# AETHON EON v0.22 — Entity Relationship Engine

## Added
- Owner-scoped entity relationship graph stored in Cloudflare D1.
- Relationship types: collaborates, mentors, peer, depends_on, communicates.
- Pending relationship creation, target-side acceptance, bilateral blocking, and owner-scoped deletion.
- Authenticated read endpoint with a bounded result set.
- Entity ownership checks before relationship mutations.
- D1 uniqueness and status constraints plus indexes for owner and target lookups.
- Strict request validation and bounded JSON bodies.

## API
- `GET /api/relations` — list up to 200 relationships for the signed-in owner.
- `POST /api/relations` with `{action:"create", actor, peer, type, note?}` — create pending edge.
- `POST /api/relations` with `{action:"accept", actor: targetEntityId, peer: sourceEntityId}` — accept a pending edge.
- `POST /api/relations` with `{action:"block", actor, peer}` — block edges in either direction.
- `DELETE /api/relations` with `{id}` — remove an edge owned by the signed-in account.

## Deployment
Apply the appended SQL in `schema.sql` to the production D1 database before deploying the Pages Functions. This patch has not been deployed to the live site.
