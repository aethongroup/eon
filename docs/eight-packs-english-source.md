# The eight packs: English source for the audit

Requested by the audit: the English source for any string inside the eight packs that is not one of the 535 the
served packs carry. Answer first, evidence after.

**There is no such string.** Every key in all eight packs is one of the 547 keys the app asks for
(`web/i18n-asked-keys.json`), so no string in them falls outside the reference. The packs carry 532 of the 547, and
all eight are short of exactly the same 15:

    Active entities
    Add EON to this device so it opens from its own icon and starts without a network.
    Asked for only when you record. Nothing listens in the background.
    Asked for only when you use it. Nothing opens it in the background.
    IDLE
    NO ENTITIES
    NONE ACTIVE
    No connection. Your message is saved; send it again when you are back online.
    Reads your position only when you ask for it. Never in the background.
    The brain is not set up on this build yet, so the entity cannot answer.
    This entity has used its calls for today. It can answer again after midnight UTC.
    creative
    fact checking
    practical
    translation

## How to read a pack file

A pack is one line: `window.EONTR["fil"] = { "<English source>": "<translation>", ... };`. The key is the English
source string, verbatim, including its punctuation. The value is the translation. So the reference for the eight is
the same 547-key list as every other locale; nothing has to be reconstructed from prose.

## One correction to the audit's premise

The audit reported that these eight are not in EON's served locales and that served has `zh-TW` but not `zh`. Both
are wrong, and I checked the served list rather than the repo: `public/i18n/index.js` carries 98 entries and all
eight of as, dv, fil, jv, su, tk, ug and zh are among them, alongside zh-TW. They are different packs, both served.

Read live on https://aethon-eon.pages.dev just now: `?lang=zh-CN` resolves to `zh` and renders 系统状态;
`?lang=fil` and `?lang=tl` both resolve to `fil` and render "STATUS NG SYSTEM". So the eight ship, and the twelve
keys are missing in them exactly as they are missing in the other 89.

That does not change the work: the twelve keys are needed in these eight as well, and the four keys
(creative, fact checking, practical, translation) are needed in them too, which is the 15 above.

## Arabic

Arabic is the one locale the machine pass must not touch: it is فصحى, written by hand. Whatever comes back for ar I
will replace with hand-written wording before install.
