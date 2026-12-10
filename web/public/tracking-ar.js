/* Arabic tracking: any element whose text contains an Arabic letter gets its letter-spacing reset to
 * normal, in both directions, inline and important, and the pass re-runs whenever the DOM changes.
 *
 * Arabic letters join. letter-spacing puts air between letters that must touch, and negative tracking
 * pulls them into each other; both are wrong, and neither looks broken enough for anyone to report.
 * The test is the Unicode block, not lang or dir: lang="ar" misses an Arabic name inside an English
 * document, and dir=rtl includes Hebrew, which is right-to-left but does not join.
 *
 * Three things this does that the obvious version does not:
 *   - it sets the value with !important, because a stylesheet rule marked !important beats a plain
 *     inline style, and the reset would lose silently;
 *   - it hands the value back when the text stops containing Arabic (a language switch in place
 *     rewrites the same nodes), restoring the author's own inline value if there was one, and only
 *     for elements it marked itself;
 *   - it runs synchronously where it can: the first pass, a click, a hash change and load all run
 *     immediately, so nothing waits on a frame that a headless render may never produce.
 *
 * The pass reads the computed value and writes only where it is not already normal, so a second run
 * changes nothing - which is also what stops the observer feeding itself.
 *
 * Rule, and the four checks that prove it: aethongroup/datumhq tools/arabic-tracking.md
 */
(function () {
  var AR = /[\u0600-\u06FF]/;
  var SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, OPTION: 1, BDI: 1 };
  var MARK = 'data-eon-untrack';
  var MARKP = 'data-eon-untrack-pri';
  function untrack() {
    var els = document.querySelectorAll('*');
    for (var i = 0; i < els.length; i++) {
      var e = els[i];
      if (SKIP[e.tagName]) continue;
      if (AR.test(e.textContent || '')) {
        var ls = getComputedStyle(e).letterSpacing;
        if (ls && ls !== 'normal' && parseFloat(ls) !== 0) {
          if (!e.hasAttribute(MARK)) {
            e.setAttribute(MARK, e.style.letterSpacing || '');
            e.setAttribute(MARKP, e.style.getPropertyPriority('letter-spacing') || '');
          }
          e.style.setProperty('letter-spacing', 'normal', 'important');
        }
      } else if (e.hasAttribute(MARK)) {
        var was = e.getAttribute(MARK);
        var pri = e.getAttribute(MARKP);
        e.removeAttribute(MARK);
        e.removeAttribute(MARKP);
        if (was) e.style.setProperty('letter-spacing', was, pri || '');
        else e.style.removeProperty('letter-spacing');
      }
    }
  }
  var timer = null;
  function soon() { if (timer) clearTimeout(timer); timer = setTimeout(function () { timer = null; untrack(); }, 90); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', untrack); else untrack();
  document.addEventListener('click', untrack, true);
  document.addEventListener('hashchange', untrack);
  addEventListener('load', untrack);
  new MutationObserver(soon).observe(document.documentElement, {
    subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['lang', 'dir']
  });
})();
