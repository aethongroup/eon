# v0.23 validation record

Executed in the local development container:
- `tests/input-hardening-regression.mjs`: 4 assertions passed.
- `tests/memory-engine-regression.mjs`: 7 assertions passed.
- `tests/relations-regression.mjs`: 9 assertions passed.
- `tests/relationship-ui-regression.mjs`: 11 assertions passed.
- `tests/reliability-regression.mjs`: 3 assertions passed.
- `tests/security-regression.mjs`: 7 assertions passed.
- `tests/langs.js`: completed without errors.
- SQLite in-memory schema smoke test: `entity_relations` table and expected columns verified.
- JavaScript syntax checks: all source JS files passed.

Not executed:
- Browser automation tests in `tests/audit.js`, `tests/perms.js`, `tests/perms2.js`, and `tests/test-desktop.js` require `puppeteer-core`, which is not installed in this environment.
- Live Cloudflare Pages / D1 integration and production deployment tests.
