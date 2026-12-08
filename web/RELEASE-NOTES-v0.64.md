# EON web 0.64

## What changed
- The footer is back on every screen, with the bilingual legal link:
  `https://datum-legal.pages.dev/eon/privacy`, label "الخصوصية · Privacy".
- The label is the same string in all 98 languages, so it is never translated and never
  left as an untranslated fallback. The anchor carries `dir="auto"` so it reads
  Arabic-first in RTL pages and the same pair in LTR pages.
- `target="_blank" rel="noopener"` so the legal page opens without handing it a window handle.

## Measured on a real render (Chromium, this build)
- 390x844 ar: link 107x16 at x=141, fully visible at the end of the scroll, clear of the fixed nav.
- 390x844 en: same box, same text, `dir=ltr` on the document.
- 1280x900 ar: link inside the content column (x=471, page 1280), clear of the left rail.
- 360x780 he: link 107x16 at x=126, clear of the nav.

## Guards
- `tests/headers-regression.mjs` asserts the href, the exact label, `dir="auto"` and `rel="noopener"`.
- `tests/renameguard-regression.mjs` now allowlists exactly one host, `datum-legal.pages.dev`,
  and still fails on any other `datum` host, so a rename sweep cannot rewrite it.
