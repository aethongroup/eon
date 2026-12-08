// Mirror of the paint-time bidi wrapper in public/eon.js. The shared RTL checker imports this
// file so it measures the product's real render path. tests/i18n-invisible-regression.mjs
// asserts this block is byte-identical to eon.js, so the two cannot drift.
let lang = 'ar';
export function setLang(l) { lang = l; }
const RTLX=/^(ar|he|fa|ur|ps|sd|ug|yi|dv|ku|ckb)$/;
/* Neutral for bidi means ASCII punctuation and the Unicode dashes: an en dash between two
   numbers is what makes "1-2" read as "2-1" in a right-to-left sentence. */
const ASCIIN=/[\x21-\x2F\x3A-\x40\x5B-\x60\x7B-\x7E\u2010-\u2015\u2212\u2030\u2031\u066A\u00d7]/;
/* Only a run whose edges or interior punctuation are neutral needs an isolate. A plain
   Latin word is already kept left to right by the bidi algorithm, so EON, API, JSON,
   DATUM and Ed25519 are left alone: an isolate there costs copied text and brittle
   string comparisons for nothing. */
function bidiTok(t){if(!/[A-Za-z0-9]/.test(t))return false;if(t.indexOf('://')>=0)return true;
  if(ASCIIN.test(t.charAt(0))||ASCIIN.test(t.charAt(t.length-1)))return true;
  for(var i=1;i<t.length-1;i++){var c=t.charAt(i);if(ASCIIN.test(c)&&/[A-Za-z0-9]/.test(t.charAt(i-1))&&/[A-Za-z0-9]/.test(t.charAt(i+1)))return true}
  return false}
/* A range written with spaces around its dash ("1 - 2 seconds", "10:00 - 11:30") is several
   whitespace tokens, so the token test never sees it as one run and it reverses. Isolate the
   whole spaced range first, then let the token test handle everything else. */
const NUMSEP=/\d+(?:[ \t]*[-\u2010-\u2015\u2212:\/\u00d7][ \t]*\d+)+/g;
/* A percent or per-mille sign written with a space before it ("50 %") is a separate token
   too, and paints as "% 50". */
const PCTSEP=/\d+(?:[ \t]*[%\u2030\u2031\u066A])+/g;
/* A size or duration is a number and a short Latin unit with a space between them
   ("2.5 GB", "120 ms"). Wrapped apart, the unit lands on the wrong side of the number. */
const UNITSEP=/\d+(?:[.,]\d+)?[ \t](?:GB|MB|KB|TB|PB|ms|ns|px|fps|Hz|kHz|MHz|GHz|mAh|kg|km|cm|mm|ml|s)(?![A-Za-z])/g;
function sp(m){return /[ \t]/.test(m)?'\u2066'+m+'\u2069':m}
function bidi(s){if(!RTLX.test(lang))return s;var o=String(s).replace(NUMSEP,sp).replace(PCTSEP,sp).replace(UNITSEP,function(m){return '\u2066'+m+'\u2069'});
  return o.replace(/\S+/g,function(t){return bidiTok(t)?'\u2066'+t+'\u2069':t})}
/* A value with no translation is a whole English sentence, so it is isolated once, as one run.
   Isolating it token by token splits the sentence and an RTL paragraph then orders the pieces
   right to left: "Version 5.81.0 is available." painted as ".available is 5.81.0 Version". */
function fb(s){return RTLX.test(lang)?'\u2066'+String(s)+'\u2069':String(s)}
/* A value appended to a translated string is a seam: it skips the passes above, so a size or a
   range inside it reverses against the Arabic around it ("2.5 GB" paints as "GB 2.5"). isoV runs
   the same range, percent and unit passes on the value and isolates the whole thing as one run.
   Applied where the value can carry a unit, a range or a count. Known debt: a composer for every
   append would remove the seam entirely; this is the narrow fix until then. */
function isoV(x){var s=String(x);if(!RTLX.test(lang))return s;s=s.replace(NUMSEP,sp).replace(PCTSEP,sp).replace(UNITSEP,function(m){return '\u2066'+m+'\u2069'});return '\u2066'+s+'\u2069'}
export function wrapLtrRuns(s) { return bidi(s); }
