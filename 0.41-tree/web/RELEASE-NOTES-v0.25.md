# AETHON EON v0.25 — Entity Messaging Center

## Added
- Frontend Entity Messages page at `#/messages`.
- Mailbox selection by local entity, conversation history, message composition, and refresh.
- Composer lists only accepted relationship peers for the selected entity.
- Read-state action for received messages; server updates only rows addressed to the authenticated owner's selected recipient entity.
- Read action accepts 1–100 message IDs and uses a D1 batch with ownership/recipient/unread predicates.
- Arabic labels are supplied inline through the existing localization helper.
- Corrected a malformed escaped newline in the v0.24 messages route import that prevented reliable module parsing.

## Tests
- Regression tests cover the read-state endpoint's authorization-scoped update predicates.
- Existing security, reliability, memory, relationship, input-hardening, and messaging tests retained.

## Limitations
- Messages remain account-scoped; this is not cross-account federation.
- No real-time transport, push notifications, attachments, end-to-end encryption, or delivery guarantees.
- Read state is per recipient entity; the UI marks received messages individually.
- Apply the `entity_messages` schema from `schema.sql` to D1 before deployment.
- This archive is not deployed to the live site. Browser/E2E and production Cloudflare D1 tests remain required.
