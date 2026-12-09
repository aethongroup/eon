# eon

`desktop/renderer`, `android/www` and `android/android/app/src/main/assets/public` are generated from
`web/public` by `node tools/sync-builds.mjs`. Do not edit them by hand - the next sync overwrites the file.


## CI does not run in this repository, and that is not a fault in it

This repository is private, and private-repo Actions minutes are blocked on this account (no card on
it). Every job here is created and then never gets a runner: the run record exists, the log blob is
never written, and the run shows as failed with nothing to read. Measured on 2026-12-09: the last four
runs, "The app carries what the site carries" and "Tree check", all failed at 17:20-17:21Z with no log.

The same two checks therefore run from the public repository `aethongroup/aethon-desktop`, in
`.github/workflows/eon-checks.yml`, daily and on demand. That job clones this repo with the
`EON_READ_TOKEN` secret held in aethon-desktop (a read-only token for this repository), runs
`tools/ci/tree-check.sh` against the tree, then runs `tools/parity-check.mjs` against the live APK
route, and prints a row naming the commit it checked.

Nothing here needs to change for that to work. If you are looking at a red run in this repository,
check aethon-desktop's eon-checks run for the real reading before you go looking for a bug in the tree.

---

**DATUM site:** https://datumhq.pages.dev/ — products, release downloads and install links: https://datumhq.pages.dev/install/
