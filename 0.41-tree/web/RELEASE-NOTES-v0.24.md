# AETHON EON v0.24 — Entity Communication API

## Added
- Account-scoped direct-message storage between entities.
- `GET /api/messages?entity=<entity_id>` returns up to 100 recent messages involving an owned entity.
- `POST /api/messages` sends a message from one owned entity to another.
- Sending requires both entities to belong to the signed-in account and an accepted relationship between them.
- Message body validation: trimmed, non-empty, maximum 2,000 characters; request JSON capped at 8 KB.
- Message rows include sender, recipient, creation time, and nullable read timestamp for future inbox/read-state work.
- D1 indexes support conversation retrieval and recipient unread queries.

## Scope and limitations
- This release adds backend API and schema only; it does not yet add a chat interface in the frontend.
- Messaging remains within one signed-in account. Cross-account delivery, cryptographic message signatures, attachments, notifications, read receipts, and moderation are not implemented.
- `read_at` is reserved for a future read-state endpoint; this release does not mark messages as read.
- Apply the new `entity_messages` table migration from `schema.sql` before deployment.
- Not deployed to the live site.
