# EON — release history

Started 2026-12-19 at 1.12.31. Releases before it were written down in `web/RELEASE-NOTES-v*.md` (up to
v0.64) and, after that series stopped, in the commit log. This file is where they are recorded from here, so
a number a person reads on the page or on a download can be looked up and answered.

## 1.12.31 — 2026-12-19

**Not a feature release.** The number moved because the derivation changed, not because the app changed.

`tools/derive-build.mjs` now derives the release number as well as the build id: when the bytes this tree
would serve are not the bytes the host serves, and the label has not moved past what the host serves, the
patch steps by one. For that to be possible the number had to leave the content hash, so
`tools/sync-builds.mjs` blanks `eon.js`'s `RELEASE` the way it already blanked `VER` — a hash that included
the number would move whenever the tool wrote it.

Blanking a new literal moves the id of a tree whose bytes did not change. So the tool derived a new id
(`7e256f30`) and, by its own rule, stepped 1.12.30 to 1.12.31. Nothing a person sees in the app is
different from 1.12.30.

## 1.12.30 and before

In the commit log, and in `web/RELEASE-NOTES-v*.md` for v0.20 through v0.64.
