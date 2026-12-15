# Publishing the EON site

This directory is the source of truth for https://aethon-eon.pages.dev. It is a tracked tree in
this repository, not a copy on somebody's machine: 127 files under `web/public`, plus the Pages
Functions in `web/functions`. If the site needs changing, change it here, commit it, and deploy the
commit - never rebuild it from the live file list.

## What is served

| path | what it is |
| --- | --- |
| `web/public/` | every asset the site serves, uploaded as-is |
| `web/functions/` | the Pages Functions: the API, the federation routes, and `_middleware.js` |
| `web/public/_routes.json` | which paths reach a Function and which are served as static assets |
| `web/public/version.json` | what the site claims about itself: product version, build, fingerprint, cache key |
| `web/public/index.html` | the document, with `<meta name="build">` and `<meta name="fingerprint">` |

The build id (`0.84`) comes from `VERSION.json`; the content fingerprint (`e5412794`) is computed from
the bytes by `tools/sync-builds.mjs` (`contentFingerprint`, which hashes every file except `sw.js`,
`index.html` and `version.json`). Two values on purpose: the build id can be compared to a file on
disk, the fingerprint cannot without hashing the disk the same way.

## Publishing

The deploy path is the `site deploy` workflow in this repository (`.github/workflows/site-deploy.yml`).
It runs on every push to `main` and on demand (Actions -> site deploy -> Run workflow), and it does
the whole sequence itself:

1. refuses if `web/public/datum-oauth.v1.js` is in the tree, or if `PROJECT` is anything but `aethon-eon`;
2. runs the shared `tools/release/deploy-guard.mjs` from aethon-desktop, which refuses unless this
   tree is `aethongroup/eon`'s `web/public` at a commit that is on `origin/main`, carrying the same
   `version.json` the repository commits;
3. deploys a preview, reads `/version.json` back, and refuses to promote unless the preview serves the
   version and fingerprint this tree names;
4. promotes to `main`, then reads the host back: `/api/health` as JSON, `/auth/` on the canonical
   handler, no stale `/datum-oauth.v1.js`, and the served document by sha256.

A hand deploy is not the path. On 2026-12-10 one was made from a directory in another product's
repository because it looked identical to the live page apart from build stamps; it was three
releases old and it took production backwards. If a hand deploy is ever unavoidable, the tree still
has to be this one, and it still has to be stamped with a commit that exists here:

```
node tools/release/deploy-guard.mjs --project aethon-eon --dir <eon>/web/public --stamp <sha>
cd web
npx wrangler pages deploy public --project-name=aethon-eon --branch=main --commit-hash <sha>
```

(the guard lives in aethon-desktop, the shared release tooling repository.)

Before any deploy, the tree must be stamped:

```
git status --short web/public web/functions     # must be empty
node -e "import('./tools/sync-builds.mjs').then(m=>console.log(m.contentFingerprint('web/public')))"
```

The printed fingerprint must equal `web/public/version.json`'s `fingerprint` and the
`<meta name="fingerprint">` in `index.html`. If it does not, the tree is not stamped and the deploy
would serve a page that disagrees with what it says about itself.

## Checking a deploy

```
node tools/check-deploy-eon.mjs
```

It reads the page, the worker, the build endpoint and `/version.json`, and refuses a deploy whose
`/api/*` path answers with the shell instead of JSON. Judge a route by content type and body, never
by status alone: a static host answers 200 with its own HTML for paths it does not have.

## Missing assets

`_routes.json` excludes `/*.js`, `/*.png`, `/*.svg`, `/*.css`, `/*.mp4`, `/*.woff2`, `/*.txt` and
`/i18n/*` from Functions, so a request for a **missing** asset with one of those extensions never
reaches `_middleware.js`. Measured on 2026-12-09 before the fix: `/nope-9f3a.js` returned 200,
`text/html`, 25,348 bytes - the whole document, which reads as healthy and is not.

`public/404.html` is the answer for that case: Pages serves it, with a 404, for an asset miss. Paths
that do reach the middleware keep their 404 JSON answer, and `/404.html` is listed as its own
document there so a direct request serves the page rather than the JSON. The page is a single file
with the site's palette, dark and light, English and Arabic, and it fits without scrolling from
320x568 up.
