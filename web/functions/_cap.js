/* The account's daily brain cap, in one place so the app and the session endpoint cannot disagree.

   22 calls a day, priced from the published rate sheet and sized on the WORST case, not the average.
   Rates read 8 December 2026 from https://developers.cloudflare.com/workers-ai/platform/pricing/ :
   gpt-oss-20b is 18,182 neurons per million input tokens and 27,273 per million output tokens.

   A typical turn (about 1,200 in / 60 out) is 23 neurons. The worst case this code allows is larger: memory is
   cut at 24 rows of 300 characters, history at nine turns, and max_tokens is 1,200, which is roughly 4,200 input
   and 1,200 output tokens, or 109 neurons. The free allocation is documented at 10,000 neurons a day and it is
   a real wall: on 8 December Workers AI answered 4006 "you have used up your daily free allocation" for three
   other models, and this app took its own brain_allowance refusal at 02:01 UTC. Its exact size is not verified
   (6-7 December sums ran above it), so EON takes a conservative quarter, 2,500: 2,500 / 109 = 22.9, and 22
   turns of the worst case is 2,398 neurons.

   A cap of 100 would have been 10,900 neurons on a heavy day, more than the documented allocation for the whole
   account, which is how one product starves the other three.

   The ceiling is 22 turns a day. The base allowance is 14 of those; a demo session releases up to the remaining 8
   for one sitting (docs/brain-session-allowance.md), and the two together are still the 22 the share was priced at. */
export const BRAIN_CAP_DEFAULT = 14;
/* A demo session is sized INSIDE the daily ceiling, not beside it. 14 base + 8 session = 22 turns, the same
   2,398-neuron worst case the ceiling was set from, so one long sitting cannot eat the whole day and a second
   sitting that day still has room. Two or three sittings of 7 to 11 turns is the shape this is aiming at. */
export const BRAIN_SESSION_MAX = 8;
export const brainCap = (env) => Number((env && env.BRAIN_ACCOUNT_CAP) || BRAIN_CAP_DEFAULT);
