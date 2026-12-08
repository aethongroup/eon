# Next translation batch

Held out of the code on purpose. A new English string added to the bundle becomes an asked key, and every locale is
short of it the moment it ships - which is the hole we spent tonight closing. So the English is written here, and
each key goes into the code in the same commit that carries its 97 translations.

## Keys

1. `The brain runs on a small model, so answers can be wrong.`
   Why: the brain answers through a free Workers AI model, not a frontier one, and the frontier models on the same
   platform need paid capacity. Saying so is the difference between an honestly limited product and one that quietly
   claims more than it does.

2. `The daily allowance is used up. It resets after midnight UTC.`
   Why: the account's free allocation is shared with other DATUM products, so an entity can be silent having used
   none of its own calls. The message must not blame the entity for a limit it did not cause.

Register: plain statements about the product, not apologies. Short. No exclamation, no marketing. Arabic is فصحى,
written by hand, never machine.

## Where they will appear

The brain's state line, next to the per-entity call count, so a reader sees the entity's own limit and the shared
one as different things.

## Account note (not a translation item)

Cloudflare Workers AI on this account is on the Workers **Free** plan. The 10,000-neuron daily pool is shared by four
products with an AI binding: aethon-eon, almahdy-store, aethonforge and lucid-aethon. LUCID's build path
(qwen2.5-coder-32b, llama-3.3-70b, mistral-small-3.1-24b, llama-4-scout) is the heavy draw and its calls were being
refused over quota on 2026-12-08. EON therefore takes a fixed small share (BRAIN_ACCOUNT_CAP, default 240 calls a day),
counted before the request goes out, and records one row per outcome in D1 (brain_outcomes) plus a daily counter
(brain_account_usage). Read this before adding an AI binding to another product on this account.

### The cap number, and why

A turn is roughly 1,000 input tokens (rules, genome, memory, last turns, message) and about 200 output tokens.
gpt-oss-20b costs 18,182 neurons per million input and 27,273 per million output, so one turn is about 24 neurons.
The cap is 100 turns a day, about 2,400 neurons, roughly a quarter of the shared 10,000-neuron Free pool, leaving the
rest for almahdy-store, aethonforge and lucid-aethon.

Measured, not assumed: the token figures come from the prompt builder and the rates from Cloudflare's published
pricing table. The neuron-per-day figure for this account is still 0 in Cloudflare's analytics for today (the
dataset lags by hours), so the per-turn cost is arithmetic until tomorrow's row lands. When it lands, divide and
replace the estimate.

### The reset, as another agent measured it

LUCID stopped getting answers at 23:50 UTC and got one again at 00:01:55 UTC, so the boundary is 00:00 UTC, which is
02:00 Cairo. Caveat from the same report: 4006 rows were still being recorded at 01:42 UTC, so either the refilled
bucket drained again within two hours across the four products, or the reset is not a clean calendar boundary. EON's
brain_outcomes rows are timestamped now, so tomorrow settles it.

### Who else uses the pool, and the decision that follows

LUCID's build path now sits behind three other providers and touches Workers AI only when all three fail, so EON and
FORGE keep their allowance. EON keeps Workers AI as its primary path, and the cap above is a real share rather than a
race against LUCID.
