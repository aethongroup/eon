# Brain: the daily cap, and the demo session allowance

Two numbers, both in `functions/_cap.js`: `BRAIN_CAP_DEFAULT = 14` and `BRAIN_SESSION_MAX = 8`.
Together they are the 22-turn daily ceiling. The base allowance is 14 turns; a demo session releases up
to 8 more for one sitting, and the two together cannot pass 22. A session is sized inside the ceiling,
not beside it.

## Where 22 comes from

Rates read 8 December 2026 from https://developers.cloudflare.com/workers-ai/platform/pricing/ :
the entity model is 18,182 neurons per million input tokens and 27,273 per million output tokens.

A typical turn (about 1,200 in / 60 out) is 23 neurons. The worst case the code allows is larger: memory
is cut at 24 rows of 300 characters, history at nine turns, and `max_tokens` is 1,200, which is roughly
4,200 input and 1,200 output tokens, or 109 neurons. EON's share of the shared free allocation is 2,500 a
day, approved by the account owner on 8 December. The allocation is documented at 10,000 neurons a day
and it is a real wall that gets spent (see below), which makes the share a conservative choice rather
than a measured one. 2,500 / 109 = 22.9, so 22 turns of the worst case is 2,398 neurons. A cap of 100 would have been 10,900 neurons on a heavy day, more than the whole
pool, which is how one product starves the other three.

The call on `max_tokens` was to keep it at 1,200 and keep the cap at 22, rather than shortening replies
to buy turns.

## Opening a session

One row in D1. `until` is a wall-clock moment, `extra` is how many additional calls that session allows.
Several rows may overlap; the open ones add up, and `extra` is clamped to `BRAIN_SESSION_MAX`.

    npx wrangler@3 d1 execute aethon-eon --remote --command \
      "INSERT INTO brain_session_allowance(until, extra, note) VALUES(datetime('now','+30 minutes'), 8, 'demo take');"

A row asking for more than the clamp releases only the clamp: a row with `extra` 200 reports
`{"extra":8,"cap":22}`. `think.js` reads the table on every call and adds the extra to the base cap only
while the window is still open. Nothing has to be switched off afterwards: the row stops counting the
moment its window ends, and a cleanup is optional.

## Closing it early

    npx wrangler@3 d1 execute aethon-eon --remote --command "DELETE FROM brain_session_allowance;"

## What the person sees

The wall keeps the same plain line in every locale, `Daily account limit reached`
(Arabic: تم بلوغ حد الحساب اليومي), whether the account's own allowance or the shared pool ran out. A
session does not make the wall silent, it only moves it. The entity line reports the effective cap:
`GET /api/session` tells the client whether a session is open, and the denominator of the existing
`Calls today: n / cap` line shows the raised cap while it lasts, with no new copy in any language.

## Proven, not assumed

On 8 December 2026, with the day's counter at 25 (above the 22 ceiling):

| state | result |
| --- | --- |
| no session row | `{"error":"account_allowance","cap":22,...}` HTTP 429 |
| session open, window 30 minutes ahead | HTTP 200, the entity answered and the line read the raised cap |
| session row whose window had already passed | `{"error":"account_allowance","cap":22,...}` HTTP 429 |

The first attempt at this failed for a reason worth keeping: SQL compared a stored
`2026-12-08 01:46` against a JS ISO `2026-12-08T01:46:10Z` as strings, and `T` sorts above a space, so
the window never matched. `sqlite datetime('now')` returns `2026-12-08 02:31:38`, which `Date.parse`
reads as local time, not UTC. Both `session.js` and `think.js` now normalise it with the same `isoUtc()`.

## What the neuron meter actually says

Read 8 December 2026 from the Cloudflare GraphQL `aiInferenceAdaptiveGroups` dataset, account
`958e5017e0e74e6858938ea978382ae9`, summed over every model:

| day (UTC) | requests | neurons |
| --- | --- | --- |
| 1 Dec | 75 | 4,819.8 |
| 2 Dec | 4 | 85.0 |
| 3 Dec | 11 | 139.5 |
| 4 Dec | 138 | 6,790.7 |
| 5 Dec | 8 | 2,119.6 |
| 6 Dec | 7,532 | 24,720.6 |
| 7 Dec | 6,884 | 39,087.5 |
| 8 Dec | 310 | 0 (request counts present, neuron column not populated yet) |

Three things follow, and they matter more than the arithmetic above.

1. EON's own per-turn cost is still rate-derived, not measured. The entity model reports 5 requests with
   0 neurons and 0 tokens on 7 December and again on 8 December, and on 8 December every model reads 0
   while requests are counted. The model rows cannot settle it yet, so the 109-neuron worst case stays a
   calculation from the published rates, not an observation.
2. The allocation is a real wall, and on 8 December it was spent. Workers AI answered
   `4006: you have used up your daily free allocation` for llama, mistral and qwen in LUCID's health
   counters, and EON's own record shows the same wall: one `brain_allowance` refusal at 02:01:25 UTC, the
   one the app printed as `Daily account limit reached`. The account has no payment method on it, so
   nothing can be billed; hitting the wall stops work, it does not cost money.
3. The per-day sums above do not fit a 10,000-a-day wall, and this document does not pretend they do.
   6 and 7 December ran two to four times above it while requests kept succeeding, and several model rows
   report 0 neurons while carrying request counts. Either the analytics neuron column is not the counter
   the allocation enforces, or the sums are inflated. What is settled is that the wall exists and bites.
   10,000 is the vendor's documented figure: treat it as a wall that is real, not as an exact number. The
   cap stays at 22, and the metered gate on any large translation sweep stays, because a wall that bites
   at an unknown point near 10,000 is exactly what a conservative cap is for.

The volume behind 6 and 7 December is mostly other DATUM products: mistral-small-3.1-24b took 6,115
requests on 7 December and m2m100 took 3,140 on 6 December. That is the shared-pool pressure the share
is meant to survive, and it is why a translation sweep needs a meter in front of it rather than a plan
that assumes the pool is there. The daily totals above are also a floor: several model rows on
7 December report 0 neurons while carrying request counts.
