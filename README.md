# eon

`desktop/renderer`, `android/www` and `android/android/app/src/main/assets/public` are generated from
`web/public` by `node tools/sync-builds.mjs`. Do not edit them by hand - the next sync overwrites the file.


## CI

This repository was private until 2026-12-10. Private-repository Actions minutes are blocked on this
account, so until then every job here was created and never got a runner: the run record existed, the
log blob was never written, and the run showed as failed with nothing to read. Measured before the
change, the last four runs - "The app carries what the site carries" and "Tree check" - all failed at
17:20-17:21Z with no log at all.

It is public now, so the workflows in this repository run on their own. `aethongroup/aethon-desktop`
still runs `.github/workflows/eon-checks.yml` daily against this tree and the live APK route, which is
a second opinion rather than the only one.

---

**DATUM site:** https://datumhq.pages.dev/ — products, release downloads and install links: https://datumhq.pages.dev/install/
