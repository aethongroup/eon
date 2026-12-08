# Machine-assisted translations (EON 0.63)

This file records which interface strings were translated by machine assistance rather than hand-written or reviewed by a human reader.

- Scope: 66 interface strings x 96 locales (every locale except Arabic).
- Method: model-assisted translation produced in one pass, then checked mechanically by the token guard (`tests/i18n-tokens-regression.mjs`) and the strict token/adjacency check.
- Arabic (`i18n/ar.js`) is NOT part of this list: those values are hand-written.
- Status: unreviewed by a native speaker. Do not list these values as reviewed copy.

## Strings

- `curious`
- `concise`
- `careful`
- `patient`
- `clear`
- `encouraging`
- `organized`
- `realistic`
- `calm`
- `friendly`
- `precise`
- `supportive`
- `honest`
- `steady`
- `rigorous`
- `skeptical`
- `plain-spoken`
- `research`
- `summarizing`
- `note taking`
- `teaching`
- `examples`
- `quizzing`
- `planning`
- `prioritizing`
- `scheduling`
- `drafting`
- `editing`
- `tone matching`
- `habit tracking`
- `motivation`
- `reflection`
- `data reading`
- `comparison`
- `charts in words`
- `RELATIONSHIPS`
- `FEDERATION`
- `account-scoped entity links and requests`
- `signed cross-server connection requests`
- `PAUSED`
- `QUARANTINED`
- `ARCHIVED`
- `INITIALIZED`
- `DRAFT`
- `PENDING`
- `ACCEPTED`
- `BLOCKED`
- `Eleven layers`
- `Tracks one topic you choose and writes a short, plain summary of what changed.`
- `Explains hard ideas step by step and checks your understanding with small questions.`
- `Turns a messy list of tasks into a realistic plan for the day and the week.`
- `Drafts and edits short texts such as messages, posts and summaries in your voice.`
- `Helps you build one small habit at a time with daily check-ins and honest feedback.`
- `Reads numbers and tables you paste in and explains trends, outliers and next questions.`
- `Summarize the topic every day in five lines`
- `Say clearly when a source is unreliable`
- `Explain each idea with one simple example`
- `Ask one check question after every lesson`
- `Produce a day plan with three main tasks`
- `Flag tasks that do not fit in the time available`
- `Keep every draft under the length you ask for`
- `Offer two versions with different tones`
- `Check in once a day with one question`
- `Celebrate streaks and reset gently after a miss`
- `State the main trend in one sentence`
- `List assumptions behind every conclusion`

## What the token guard verified

- Every value keeps the placeholders, protocol names (API, JSON, HTTPS, Ed25519, P-256, EONP/1.0), product names (EON, DATUM) and numbers present in its English key.
- 51,410 values checked, 0 violations.
- Key parity: all 97 locale files hold the same 530 keys.

## Shona (sn) - targeted pass, 0.63

- Scope: 21 values that the earlier mixed-model run left with English inside them or with English
  words respelled as Shona. One locale, no other string touched.
- Method: a second machine pass with an explicit instruction that words like SYSTEM, DIGITAL,
  ENTITY, SQUAD, MARKETPLACE, DEVELOPER and PUBLISH are ordinary words to translate rather than
  transliterate, then the same gate as before (nothing English left, nothing respelled, a
  back-translation that has to land on the English meaning).
- Result: 11 values replaced, 10 kept and listed in `RELEASE-NOTES-v0.63.md`. Four candidates that
  passed the gate were reverted by hand after reading them, because the gate passed a wrong word and,
  in one case, model noise inside a sentence.
- Status: **unreviewed by a native Shona speaker.** Acceptance was the gate plus a non-speaker
  reading. This locale is machine-translated and gate-checked, not speaker-reviewed; do not list
  these values as reviewed copy, and treat the ten kept values as open work for a speaker.
