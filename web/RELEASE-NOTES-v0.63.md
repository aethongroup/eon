# EON 0.63 - Shona cleanup

A targeted pass over twenty-one Shona values that the earlier mixed-model run left broken. Same
gate as before: no English left behind, no English word respelled as a Shona-looking one, and a
back-translation that has to land back on the English meaning.

## Changed (11)

| English | Before | After |
| --- | --- | --- |
| Developer API and keys | Developer API uye makiyi | API yevaGadziri nezvinyoreso |
| New squad | Squad itsva | Chikwata chitsva |
| Read-only: squads cannot modify data... | Read-only: squads haigoni... | Kuverenga chete: zvikwata hazvigoni kugadzirisa data... |
| Create squad | Gadzira squad | Gadzira chikwata |
| You already have 5 keys. Revoke one first. | ...Revoke rimwe kutanga. | Une makiyi 5 kare. Tanga wadzima rimwe. |
| Calls today | Calls nhasi | Fonero nhasi |
| Brain calls per day | Brain calls pazuva | Fonero dzehuropi pazuva |
| Recipient hit its daily limit | Recipient yasvika... | Anogamuchira asvika pamuganhu wake wezuva nezuva |
| Rejected: bad signature | ...signature yakaipa | Yakaramba: chisimbiso chisina kunaka |
| Recipient is thinking... | Recipient ari kufunga... | Anogamuchira ari kufunga... |
| Run failed: | Mhanyisa yatadza: | Kutadza kumhanya: |

## Left broken, deliberately

The gate passed four values that read wrong when actually looked at, so the old value was kept
rather than shipping something worse:

- "A squad is a team of ACTIVE entities..." - the model put garbage inside the sentence ("jsonwebto").
- "Defaults: bounded autonomy..." - came back as "Zvinotonhora", a form of -tonhora (to cool), not defaults.
- "Run mission" - "chiito" is an action, not a mission.
- "Derive a new EON" - "Tora" is take, not derive.

Five more failed the gate outright and keep their old value: "Squads: teams of entities on a
mission" (back-translation did not land), "Quarantined. See audit." (same), "No squads yet."
("yet" left in English), "No templates yet. Publish the first one." and "Publish a template" (both
respelled "templates" as "matumusi"/"tumusi" instead of translating it).

## What this says about the gate

It catches leftovers and near-spellings reliably, and it does not catch a confident wrong word or
model noise inside a sentence. Those need a human or a stronger model reading the output, which is
why the four above were reverted by hand.

## Review status

No native Shona speaker reviewed this batch. Acceptance was the automated gate plus a non-speaker
reading the output line by line, which is what caught the four values reverted above. The eleven
shipped values and the ten kept should go to a Shona speaker before this locale is called finished;
until then the locale is machine-translated with a reviewed-against-a-gate stamp, not a
speaker-reviewed one.
