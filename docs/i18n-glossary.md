# EON i18n glossary

The decisions a translator has to be told once. Everything here is either a term that could go two ways or a rule
that overrides the ordinary reading. It exists so the same twelve strings are not re-decided every night.

## Always Latin, never translated

| term | rule | why |
| --- | --- | --- |
| EON | Latin in every locale | product name |
| by DATUM | Latin, small, under the mark | the company line; DATUM is a name |
| EONP | Latin | protocol name |
| Ed25519, JWK, v0, UTC | Latin | technical identifiers a reader may have to type or compare |
| **build** | Latin, **build stamp only** | it labels a version number, so it is a label, not prose. Approved 2026-12-08. If "build" ever appears inside a sentence, that instance is prose and gets translated: a Latin word sitting in a German sentence reads as a bug. |

## Terms that are decisions

- **entity / entities** - the product's core noun. Translate as the ordinary word for a being or a thing that
  exists (de *Entität*, fr *entité*, ar *كيان*), never as "object", "record" or "item".
- **genome** - the definition that makes an entity what it is. Ordinary word for genome (de *Genom*, ar *جينوم*).
- **brain** - the model behind an entity. Ordinary word for brain (de *Gehirn*, ar *دماغ*). Never a provider or
  model name: no model or provider names in UI or API.
- **calls** - an entity's daily allowance of answers. Translate as the ordinary word for a call or a use, not as
  "credits" or "tokens".
- **status tokens** - `ACTIVE`, `IDLE`, `NONE ACTIVE`, `NO ENTITIES`, `build`. Uppercase in the UI, translated as
  the shortest natural word, no trailing period, no added punctuation. They sit in a monospaced row and are
  measured for width, so a long rendering is a layout defect, not just a wording choice.
- **permission copy** - the three "asked for only when you use it" lines are a promise about background behaviour,
  not a description of the feature. Keep the promise: nothing listens, nothing opens, never in the background.

## Variant evidence

- **fil, not tl.** The pack ships as `fil`. `tl` and `fil-PH` resolve to it through the alias table in the
  resolver, so a link written either way lands on the same pack. The picker shows the language in its own script.
- **zh = Simplified, zh-TW = Traditional.** `zh-CN`, `zh-Hans`, `zh-SG`, `zh-MY` alias to `zh`; `zh-Hant`,
  `zh-HK`, `zh-MO` alias to `zh-TW`. A plain base-tag fallback would hand Traditional readers the Simplified pack,
  which is why the alias table exists rather than relying on the browser tag.
- **xh: "into" is a Xhosa word**, not an English function word. The English-fragment gate lists it as a named
  exception rather than as debt; do not "fix" it.
- **Arabic** is فصحى, written by hand, never machine. It is the one locale the build-time machine pass must skip.
- **Machine baseline locales** (km, lo, my, mg, rw, sn, ig, am, si, pa, ku) carry the translator's own wording at
  machine quality. They ship, and they are described as unverified wording that needs a native read. Never as
  verified translations.
