# Right-to-left rules for the shared language gate

These are the rules `rtl-bidi-check.mjs` exists to apply, written down because each one was learned
by measuring a real defect, not by reasoning about one. Any product using the shared checker should
be able to pass all five.

1. **Measure after the transform, never judge the transform.** The characters in the source are
   correct; only their visual order is wrong, so no string comparison can see the defect. Render the
   string, read each character's x position, and judge by where the pieces actually landed.

2. **Isolate an untranslated fallback once, as one run.** A value with no translation is a whole
   English sentence. Isolating it token by token splits it, and an RTL paragraph then orders the
   pieces right to left: "Version 5.81.0 is available." paints as ".available is 5.81.0 Version".
   Measured in EON 0.58 at 600px, Arabic: before, `Version` 483, `5.81.0` 540, `is` 591,
   `available.` 410 - the last word jumps to the far left. After one isolate over the whole
   sentence: 410, 467, 517, 533, monotonic left to right.

3. **Never isolate the parts of a composed value; compose it, then isolate it once.** Two adjacent
   isolates in an RTL paragraph order themselves right to left, so the second lands to the left of
   the first. Measured in EON 0.59 at 300px, Arabic, `isoV(sent) + "/" + isoV(total)`: `3` at 251
   and `5` at 237, which paints "5/3". One isolate over the composed `"3/5"`: `3` at 237 and `5` at
   251, correct. The same row painted three ways - 3/5, 5/3, 3/5 - is the fastest way to show it.

4. **A value appended to a translated string is a seam and needs the passes too.** The value skips
   whatever transform the translated text went through, so a size, a range or a percent inside it
   reverses: `"الحجم " + "2.5 GB"` paints as "GB 2.5". Run the same range, percent and unit passes on
   the value, then isolate the whole value as one run. Measured after the fix: `2.5` at 209, `GB` at
   236, number left of unit.

5. **A composer is the durable answer; per-site helpers are the narrow one.** Isolating values at
   each call site leaves the next site free to forget. The long-term shape is a single composer that
   every appended value goes through, so the seam cannot be missed. Until then, apply the helper only
   where the value can carry a unit, a range or a count, and paint each changed site.

6. **Window chrome never inherits the document's direction.** A title bar belongs to the window, not
   the page, so it must carry its own `dir`. Inheriting `dir=rtl` reverses the flex row, which moves
   the control group to the other side and flips its order in one go - EON's traffic lights landed
   top right as green, yellow, red. macOS does not mirror them for RTL locales: red, yellow, green at
   the top left in every language. Pinned to ltr and measured at 300px in Arabic and Hebrew: close at
   x=14, minimize at 34, maximize at 54. Every product with a custom title bar has the same
   inheritance waiting for it.
