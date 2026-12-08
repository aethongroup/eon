# AETHON EON v0.55 — Numbers and units read left to right in every right-to-left locale

## Fixed
- A version number, a size, a time range, a percentage and a per-mille value now keep their
  digits in order when painted inside Arabic, Hebrew, Persian, Urdu, Pashto, Sindhi, Uyghur and
  Yiddish text. Before this release an en-dash range ("1–2") painted as "2–1", a range with
  spaces around its dash ("1 - 2") painted as "2 - 1", a time range with an en dash painted as
  "11:30–10:00", a per-mille value painted as "‰50", a percentage written with a space before
  the sign painted as "% 50", and "2.5 GB" painted as "GB 2.5".
- The paint-time wrapper now treats these as neutral: the Unicode dashes U+2010–U+2015, the minus
  sign U+2212, the multiplication sign U+00D7, per-mille U+2030, per-ten-thousand U+2031 and the
  Arabic percent sign U+066A. It isolates a spaced range, a spaced percentage or per-mille value,
  and a number with a short Latin unit as one run, instead of leaving them as separate tokens.

## Added
- `src/i18n.js` mirrors the wrapper so the shared RTL checker measures this product's real render
  path; `tests/i18n-invisible-regression.mjs` fails if the two copies drift apart.
- `tests/rtl-bidi-check.mjs` is the shared checker with its skeleton detection, and
  `tests/rtl-check.mjs` runs it over the shipped locale files and fails when the scan measured
  nothing.
- The invisible-character gate now has 21 planted cases, including a spaced dash range, a spaced
  time range, an attached percentage, a spaced percentage, a per-mille value, a multiplication
  and an en-dash range, plus behavioural checks on the wrapper itself.

## Measured
- Deployed wrapper, 12 cases across the eight right-to-left locales: 96 of 96 runs painted in
  the right order.
- Shared checker over the shipped locales: 14 values carry a numeric token; 0 flips with the
  wrapper, 6 failing values without it.

## Not run
- No shipped string in the eight right-to-left locales currently contains a spaced range or a
  per-mille value; the live page text was scanned and only the clock carries a numeric token, so
  the new pre-passes are proven on planted and injected cases rather than on a shipped string.
- No desktop, Android or store binary was built in this environment.
