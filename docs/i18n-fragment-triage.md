# English-fragment triage

Measured on the served packs after tonight's fixes. 246 findings across the non-Latin packs, split three ways.

| verdict | count |
| --- | --- |
| legitimate (JSON field names and technical tokens only) | 47 |
| real: a whole value still in English | 4 |
| real: an English run inside an otherwise translated sentence | 195 |

The full row-by-row list is /downloads/i18n-fragment-triage.csv (locale, verdict, English key, value, the Latin runs).

## The most frequent offending tokens in the "inside a sentence" class

- `Builder` x24
- `Entity` x19
- `Entities` x17
- `ie` x16
- `Brain` x14
- `entity` x13
- `Sync` x12
- `ACTIVE` x11
- `Squad` x9
- `entities` x8
- `Swarm` x6
- `brain` x6

## Where the real ones concentrate

- my (Burmese): the largest group, including four values that are nothing but English - Nodes, Semantic, Episodic,
  Procedural - and compounds like "Brain Cloud Sync", "Federated messages", "Encryption key". my is one of the eleven
  machine-baseline locales, so this is the machine pass showing through rather than a translator's choice.
- lo (Lao): "Roll back", "Squad", "Entities" left in Latin inside Lao sentences.
- sd (Sindhi): "federation" left in Latin inside two sentences.
- be, el, ru, uk: one or two each - "Builder", "email", "browser cloud". ru's and uk's "EON Network" and zh-TW's
  "incoming remote requests" are already fixed and deployed tonight.

## What this does and does not settle

It settles which findings are prose that must be translated, and it names the exact key and value for the batch. It
does not settle the 215 single-token cases: one Latin word inside otherwise native text is sometimes a loanword the
language really uses (dashboard, apps) and sometimes an untranslated field. That needs a reader per language, and it
is why the gate stays off until the batch returns.
