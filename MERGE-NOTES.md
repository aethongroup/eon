# Incoming export, 2026-12-09

What this branch is: the exact trees the user sent on 2026-12-09 (WhatsApp batch), kept here so the source exists in a repository with a remote instead of only in an agent sandbox.

- Product: eon
- Live at the time of the batch: web build 0.85, product 1.12.11 (aethon-eon.pages.dev, aethongroup/eon main)
- Disposition: Nothing merged. Live is 44 web builds ahead. The tree does carry six regression suites live does not have (federation delivery, housekeeping and queue, openapi, rate limit, i18n); they are written against 0.41 internals, so they are kept here rather than dropped into main where they would fail against 0.85.

Nothing on this branch is deployed. `main` is untouched.
