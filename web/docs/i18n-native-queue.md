# Native reader queue: the entity word in four locales

Four packs used a word that is wrong about the product rather than merely plain. "Organization" is not a
stylistic near-miss: EON does not create organizations or manage org units, so a reader meeting
`байгууллага` or `ອົງກອນ` is being told the wrong thing. A slightly literary word meaning "being" is
closer to the truth than a common word meaning the wrong object.

Each row is a decision already made with its reason, so a native reader confirms rather than rediscovers.

| locale | was | now | why | status |
| --- | --- | --- | --- | --- |
| mn | байгууллага ("organization") | **оршихуй** ("an existing being") | `биет` reads as a physical body, which is worse; `оршихуй` carries the sense of a being that exists | applied, unreviewed |
| lo | ອົງກອນ ("organization") | **ຕົວຕົນ** ("individual, self") | `ສິ່ງມີຊີວິດ` promises something alive, which the product does not claim | applied, unreviewed |
| sd | اينٽيٽيز (a transliteration of the English plural) | **هستي** / **هستيون** ("being" / "beings") | a transliteration is the one option that is definitely wrong | applied, unreviewed |
| my | သတ္တဝါ ("a sentient being") | unchanged | a sentient being is what the product says an entity is, and the pack is consistent on it | confirmed, unreviewed |

## What a native reader should actually check

The word choice is decided; the grammar around it is mechanical and is the part most likely to be wrong.

1. **mn**: the case and plural endings were applied by rule from the forms the pack already used:
   `оршихуй`, `оршихуйн`, `оршихуйг`, `оршихуйгаас`, `оршихуйнууд`, `оршихуйнуудын`,
   `оршихуйнуудаа`, `оршихуйнуудтай`, `оршихуйнуудаасаа`. Vowel harmony and the plural suffix
   (`-нууд` after a vowel stem) are the two things to confirm.
2. **lo**: `ຕົວຕົນ` is invariable, so only the sentence flow is in question. One string was written out by
   hand because it already used `ຕົວຕົນ` for "identity": "Persistent entities with identity, memory and
   human governance" now reads `ຕົວຕົນທີ່ຄົງຢູ່ພ້ອມອັດຕະລັກ, ...` where `ອັດຕະລັກ` is the identity word.
3. **sd**: singular `هستي`, plural `هستيون`. Confirm the oblique plural in the strings that use a genitive
   ("teams of entities", "on a mission"), which were substituted mechanically.
4. **my**: no change; confirm that သတ္တဝါ is acceptable for a digital entity and not only for a living one.
5. **mn, nav label only**: the tab bar says Оршихуй (singular) rather than Оршихуйнууд, because the plural needs
   72 px at 9.5 px and the tab has 62 px at 320, which broke the word across two lines mid-syllable. Measured,
   not guessed: 83 px at 11 px, 72 at 9.5, 60 at 8. The singular fits at every width; confirm a singular tab
   label reads correctly as a section name in Mongolian.

Every one of these four packs carries the machine-translation disclosure line, so none of it is presented as
checked by a native speaker.
