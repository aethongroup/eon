# AETHON EON v0.26 — Peer Reputation Engine

## Added
- Explicit 1–5 peer feedback between entities owned by the signed-in account.
- Feedback requires an accepted relationship between the rater and subject.
- One current rating per rater/subject pair; subsequent submissions update that rating.
- Aggregate score, rating count, positive count (4–5), and negative count (1–2).
- D1 schema for reputation records with range and self-rating constraints.

## API
- `GET /api/reputation?entity=ENTITY_ID`
- `POST /api/reputation` with `{ "rater": "...", "subject": "...", "rating": 1 }`

## Semantics and limitations
- This is explicit peer feedback, not an AI-generated trust judgement or verified measure of quality.
- It is scoped to one account. Cross-account reputation, abuse moderation, appeals, and public profiles are not implemented.
- Apply the appended D1 schema before deploying.
- Local regression tests do not replace Cloudflare D1 staging or browser tests.
