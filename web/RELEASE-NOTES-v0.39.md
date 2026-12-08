# AETHON EON v0.39 — Hardening release (web 0.39 · desktop 1.9.1 · android 1.9.1)

## Fixed
- `POST /api/think` no longer returns an unhandled 500 on malformed `history`, `genome` or `memory`, and no longer spends daily quota on a rejected request.
- Prompt-injection hardening: untrusted text can no longer close a `<data>` block or break out of the `sender` attribute; permissions are reduced to known boolean flags.
- Gemini calls time out after 20 s (`brain_timeout`, HTTP 504) instead of hanging.
- Public API `POST /api/v1/entities/{id}/chat`: body size is enforced on the real body (not only Content-Length), the message is fenced as data, memories are ranked by relevance.
- Desktop: the API bridge now forwards `relations`, `messages`, `reputation`, `governance` and the user-facing `federation/*` routes (it rejected them with `bad_path`). Worker endpoints `federation/process|delivery` are still never forwarded.
- A blocked entity pair can no longer be reopened by requesting a different relation type (`relation_blocked`, 403).
- Messages: 300/day per account (`daily_message_limit`); read receipts report the rows D1 really changed (`marked`) plus `requested`.
- Federation: expired challenges are purged and at most 5 can be open per profile (`too_many_challenges`, 429). The `usage` table is trimmed of rows older than 14 days.
- Desktop and Android builds were behind web (v0.37, older translations, stale generated Android assets). They are now identical to web.
- Android `versionCode` 1 → 10901, `versionName` 1.9.1. `puppeteer-core` moved to devDependencies in desktop. Stray `.tmp` test file removed.

## Added
- **Backup and restore** (About page): export all entities, squads and activity log to one JSON file (private keys only if you tick the box); restore merges, never deletes, keeps the newer copy, and rejects malformed or hostile files. Browser test: `web/tests/e2e/backup-restore.py`. New texts are English/Arabic; other languages fall back to English until translated.
- `public/_headers`: CSP (inline splash script pinned by hash), HSTS, X-Frame-Options, COOP, Permissions-Policy. Verified in Chromium with zero violations.
- `GET /api/health` for uptime monitors (never returns secrets).
- `tools/sync-builds.mjs` (+ `--check`) keeps desktop/android identical to `web/public`.
- `npm test` runs every regression test; 7 new test files cover the items above.

## Deployment
No schema change. Deploy `web/` as usual; run `node tools/sync-builds.mjs` before building desktop/android.
If `public/index.html`'s inline script ever changes, update the `sha256-` hash in `public/_headers` (the headers test tells you).

## Accessibility (axe-core, WCAG 2.0/2.1 A+AA and best practices)
Scanned 13 routes x 3 theme/language combinations: 9 rule violations before, 0 after.
- Page landmarks (`header`, `main`, labelled `nav`), a level-1 heading on every page, consistent heading levels.
- Every form field is programmatically tied to its label (15 inputs and 6 selects had no accessible name).
- Entity tabs are now real tabs: focusable, Enter/Space to open, arrow keys/Home/End to move (RTL-aware).
- Light theme colours darkened to reach 4.5:1 (accent, ok, warning, error); `brand` subtitle opacity removed.
- Scrollable code blocks are keyboard-focusable; relationship graph no longer nests focusable items inside an image role; visible focus ring.

## Also added
- Entities page: search box and state filter.
- About page: activity log export as CSV (formula-injection safe) and a "last backup" date.
- Offline mode (web only): `sw.js` caches the app shell after the first visit; network-first, so updates apply at once; API calls are never cached. Verified by reloading with the network off.

## Not verified here
Electron and Android builds, a real D1 database and a real two-node federation run were not available; they are covered by unit tests with mocks only.
