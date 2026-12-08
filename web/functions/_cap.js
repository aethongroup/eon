/* The account's daily brain cap, in one place so the app and the session endpoint cannot disagree.

   22 calls a day, priced from the published rate sheet and sized on the WORST case, not the average.
   Rates read 8 December 2026 from https://developers.cloudflare.com/workers-ai/platform/pricing/ :
   gpt-oss-20b is 18,182 neurons per million input tokens and 27,273 per million output tokens.

   A typical turn (about 1,200 in / 60 out) is 23 neurons. The worst case this code allows is larger: memory is
   cut at 24 rows of 300 characters, history at nine turns, and max_tokens is 1,200, which is roughly 4,200 input
   and 1,200 output tokens, or 109 neurons. The Free pool is 10,000 neurons a day shared with three other DATUM
   products, so EON takes a quarter, 2,500: 2,500 / 109 = 22.9, and 22 turns of the worst case is 2,398 neurons.

   A cap of 100 would have been 10,900 neurons on a heavy day, more than the whole pool, which is how one product
   starves the other three. The demo session allowance (docs/brain-session-allowance.md) is the deliberate way past
   this for a filming session; it is not a reason to raise the base cap. */
export const BRAIN_CAP_DEFAULT = 22;
export const brainCap = (env) => Number((env && env.BRAIN_ACCOUNT_CAP) || BRAIN_CAP_DEFAULT);
