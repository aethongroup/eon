# AETHON EON v0.27 — Governance & Trust Center

## Added
- Governance API at `/api/governance` for report submission, listing, appeal submission, appeal decisions, and explicit human resolution/dismissal.
- D1 tables `entity_governance_reports` and `entity_governance_appeals`, with status/category constraints and owner-scoped indexes.
- Governance Center UI at `#/governance`, linked from the home quick commands.
- Reports require two distinct entities owned by the authenticated account, a supported category, and 10–1500 characters of detail.
- Appeals are available only to the reported entity after a report is closed. An accepted appeal reopens the report for a fresh human review.
- Resolve/dismiss operations require a human-entered rationale. No automated sanctions or entity punishment are performed.

## Verification performed locally
- JavaScript syntax checks: public/eon.js and all Cloudflare Functions passed.
- Regression suite: 68 assertions across 10 regression files passed.
- Full schema.sql applied successfully to an in-memory SQLite database.

## Deployment requirements and limitations
- Apply the updated `schema.sql` to the Cloudflare D1 database before deploying.
- No Cloudflare deployment or live D1 integration test was performed.
- Governance is scoped to entities belonging to one authenticated account; cross-account moderation and organization-level roles are not implemented.
- The account owner is the human reviewer in this single-account model. This is not a multi-moderator governance system.

