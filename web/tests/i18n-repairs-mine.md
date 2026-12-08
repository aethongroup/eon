# Strings I repaired myself, not a native check

These were fixed by hand from the file's own vocabulary, before the retranslation pass. A native pass
should look at these first, because a plausible-looking repair in a language I do not speak can read
wrong even when the script is right.

| file | key | was | now | why |
|---|---|---|---|---|
| my.js (Burmese) | 18 keys including `From entity`, `To entity`, `Entity Messages`, `Mailbox entity`, `Create at least two entities first.`, `Choose two different entities.`, `Why should these entities connect?`, `Reporting entity`, `No accepted relationships for this entity...` | the Hindi word `इकाई` (entity) inside Burmese sentences | `အဖွဲ့အစည်း` / `အဖွဲ့အစည်းများ`, the Burmese word the same file already uses | a whole word was pasted in from another language |
| ig.js (Igbo) | `Too many entities in this file.` | `Ihe dị  زیادی na faịlụ a.` (Persian/Urdu token inside Igbo) | `Ọtụtụ ihe dị adị na faịlụ a.` | every other "limit" string in the file is clean Igbo |
| ug.js (Uyghur) | `Message signed and queued for delivery.` | `نۆۋەتкө` (Cyrillic ө and к) | `نۆۋەتكە` (Arabic-script ە and ك) | the letters were Cyrillic lookalikes |

The retranslation pass replaces these strings from the English source anyway; the table stays so the
native pass knows where a hand repair happened.
