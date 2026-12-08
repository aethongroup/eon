# Brain: the daily cap, and the demo session allowance

The account wall is 100 brain calls a day (`BRAIN_ACCOUNT_CAP`, default 100). That number comes from
the shared Workers Free pool: 10,000 neurons a day across four products with AI bindings, and a turn
measured at roughly 24 neurons, so 100 turns is about 2,400 neurons, a quarter of the pool.

The products are filmed to advertise them. A take that runs into the wall mid-recording would show
the limit instead of the entity, so the wall can be raised for the length of one session. The base cap
never moves, and the session expires on its own.

## Opening a session

One row in D1. `until` is a wall-clock moment, `extra` is how many additional calls that session
allows. Several rows may overlap; the open ones add up.

    npx wrangler@3 d1 execute aethon-eon --remote --command \
      "INSERT INTO brain_session_allowance(until, extra, note) VALUES(datetime('now','+30 minutes'), 200, 'demo take');"

`think.js` reads the table on every call and adds the extra to the base cap only while
`Date.parse(until)` is still in the future. Nothing has to be switched off afterwards: the row stops
counting the moment its window ends, and a cleanup is optional.

## Closing it early

    npx wrangler@3 d1 execute aethon-eon --remote --command "DELETE FROM brain_session_allowance;"

## What the person sees at the wall

Unchanged: the same plain line the app already shows in every locale, `Daily account limit reached`
(Arabic: تم بلوغ حد الحساب اليومي). A session does not make the wall silent, it only moves it.

## Proven, not assumed

On 8 December 2026, with the day's counter at 150 (above the 100 base cap):

| state | result |
| --- | --- |
| no session row | `{"error":"account_allowance"}` HTTP 429 |
| session open, `until` 30 minutes ahead | HTTP 200, the entity answered "ready" |
| session row whose `until` had already passed | `{"error":"account_allowance"}` HTTP 429 |

The first attempt at this failed for a reason worth keeping: SQL compared a stored
`2026-12-08 01:46` against a JS ISO `2026-12-08T01:46:10Z` as strings, and `T` sorts above a space, so
the window never matched. The comparison now happens in JavaScript with `Date.parse`.

## Still open

The session is visible in D1, not yet in the app. The cheapest honest way to show it is the existing
`Calls today: n / cap` line: when a session is open, the server reports the raised cap and the
denominator simply reads 300 instead of 100, with no new copy in any language. A separate badge would
need two new keys across all 98 locales, which is a translation batch, not a tonight change.
