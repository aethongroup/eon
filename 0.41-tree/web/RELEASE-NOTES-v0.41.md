# AETHON EON v0.41 — web 0.41 · desktop 1.11.0 · android 1.11.0

The uploaded source was v0.38. This release contains every change made since then. (Earlier builds of this work were all labelled 0.39 by mistake, which made them hard to tell apart; the number is now 0.41 and is shown on the Home page after the product name.)

## Fixed
- `POST /api/think` no longer returns an unhandled 500 on malformed `history`, `genome` or `memory`, and no longer spends daily quota on a rejected request.
- Prompt-injection hardening: untrusted text can no longer close a `<data>` block or break out of the `sender` attribute; permissions are reduced to known boolean flags.
- Gemini calls time out after 20 s (`brain_timeout`, HTTP 504) instead of hanging.
- Public API `POST /api/v1/entities/{id}/chat`: body size is enforced on the real body (not only Content-Length), the message is fenced as data, memories are ranked by relevance.
- Desktop: the API bridge now forwards `relations`, `messages`, `reputation`, `governance` and the user-facing `federation/*` routes (it rejected them with `bad_path`). Worker endpoints `federation/process|delivery` are still never forwarded.
- **Federation delivery never worked:** the outbox column already holds JSON text and `delivery.js` encoded it a second time, so the peer's inbox received a string, answered 400 and the delivery was marked FAILED for good. It now sends the envelope as is, and does not follow redirects away from the allow-listed node (`redirect: manual`).
- Federation inbox: expired replay nonces are purged (the table grew forever). Federation worker: an event that fails to process is moved to the back of the queue instead of blocking it (10 bad events used to starve everything behind them).
- A blocked entity pair can no longer be reopened by requesting a different relation type (`relation_blocked`, 403).
- Messages: 300/day per account (`daily_message_limit`); read receipts report the rows D1 really changed (`marked`) plus `requested`.
- Federation: expired challenges are purged and at most 5 can be open per profile (`too_many_challenges`, 429). The `usage` table is trimmed of rows older than 14 days.
- Desktop and Android builds were behind web (v0.37, older translations, stale generated Android assets). They are now identical to web.
- Android `versionCode` 1 → 11100, `versionName` 1.11.0. `puppeteer-core` moved to devDependencies in desktop. Stray `.tmp` test file removed.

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

## More tools
- **Command palette** (Ctrl/Cmd+K or the search button in the header): jump to any page or entity, toggle the theme. Arrow keys, Enter, Esc; screen-reader friendly combobox/listbox.
- **Entities:** sort by newest, name or most memories.
- **Memory tab:** search across all memories (not only the first 12 shown per type).
- **Chat:** export a conversation as Markdown.
- **Dashboard:** gentle backup reminder when data is older than 3 days and has not been backed up for 30 days; "Remind me later" hides it for a week.

## API and server
- Rate-limit headers on `/api/think` and the public API: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset` (next 00:00 UTC) and `Retry-After` on 429; exposed to browser apps through CORS.
- `public/openapi.json`: OpenAPI 3 description of `/api/health` and `/api/v1/*`; a test keeps it in step with the code (routes, 100/day limit, app version). Linked from the Developers page.
- Governance: at most 100 reports/appeals per account per day, and one pending appeal per report.

## App
- Offline banner (role=status) when the connection drops.
- "Install the app" card on About when the browser offers installation.
- Keyboard-shortcut help: press `?` (or choose it in the Ctrl+K palette).

## Languages
- The new texts (backup/restore, search, palette, offline, install, shortcuts, API notes: 56 strings) are now translated into 14 languages: Spanish, French, German, Portuguese, Italian, Russian, Turkish, Chinese, Japanese, Korean, Hindi, Urdu, Persian, Indonesian. Machine-quality, same notice as the rest of the app. The other languages show these strings in English.
- Sentence fragments were turned into whole sentences with placeholders (`{name}`, `{date}`, `{added}`...), so any language can reorder them.
- `node tools/i18n-missing.mjs` lists what each language still lacks (`--json` for translators); a test keeps the 14 languages complete and every placeholder intact.

## Android
- Sign-in: the deep-link listeners were never released (they piled up on every attempt) and closing the browser without signing in left the app waiting forever. Both fixed, with a 5-minute limit; covered by a test that runs the shim against a mocked Capacitor.
- `sync-builds` now also mirrors `native-shim.js` into the generated Android assets.

## Not verified here
Electron and Android builds, a real D1 database and a real two-node federation run were not available; they are covered by unit tests with mocks only.
