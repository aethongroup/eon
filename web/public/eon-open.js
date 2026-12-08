/* EON opening screen - the one screen before the app.
 *
 * EON's own mark on EON's own night (#030c1b) with EON's cyan (#70e0f0 / #22d3ee).
 * Nothing borrowed: no shared overlay, no film, no first-run dialog.
 *
 * First painted frame = the Android launch drawable: background #030c1b, the same mark at the same size in
 * dp, centred, every ring and beam still invisible. On Android the size is fixed to the platform splash; on a
 * desktop window, which has no platform splash to agree with, it scales with the window inside a clamp.
 *
 * Three styles, a different one on every open (the user's rule, 2026-11-30):
 *   0 orbit - two thin rings turn around the mark in opposite directions
 *   1 pulse - rings leave the mark outward and fade, like a heartbeat
 *   2 beam  - a light beam opens behind the mark and the mark lifts into it
 *
 * Self-starting from its own script tag (data-bg only: the mark is embedded, never fetched), so no
 * inline call is needed.
 */
(function () {
  var STYLE_KEY = 'eon.open.style';
  var COUNT = 3;

  var THUMB = 'data:image/webp;base64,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';

  function nextStyle() {
    var last = -1;
    try {
      var v = parseInt(localStorage.getItem(STYLE_KEY), 10);
      if (v >= 0 && v < COUNT) last = v;
    } catch (e) {}
    var i = last < 0 ? Math.floor(Math.random() * COUNT) : (last + 1) % COUNT;
    try { localStorage.setItem(STYLE_KEY, String(i)); } catch (e) {}
    return i;
  }

  var cl = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  var sg = function (t, a, b) { return cl((t - a) / (b - a), 0, 1); };
  var eo = function (x) { return 1 - Math.pow(1 - x, 3); };
  var eio = function (x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };

  var started = false;
  function play(o) {
    if (started) return;
    started = true;
    o = o || {};
    var done = false, root = null, raf = 0, t0 = 0, hard = 0, poll = 0, prevOverflow = '';

    try {
      var calm = false;
      try { calm = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

      var idx = (typeof o.style === 'number') ? o.style : nextStyle();
      var BG = o.bg || '#030c1b';

      /* Two numbers for two different constraints. Neither is a copy of the other.
         MARK_H_ANDROID_DP: on Android the platform splash is drawn on a fixed 288 dp canvas, so the app has to
           draw the mark at exactly this many dp for the hand-over to be invisible on any screen. The splash
           bitmaps are generated from this line (tools/make-splash-marks.py), so this is the only place it is
           written.
         DESKTOP_MARK_*: on a desktop window nothing has to agree with the mark, so it scales with the window -
           a share of the short side, clamped so it is never a speck on a small window or a billboard on a
           large one. This is the only surface that scales, and it is deliberately independent of the Android
           number above. */
      var MARK_H_ANDROID_DP = 106.56;
      var DESKTOP_MARK_FRACTION = 0.15, DESKTOP_MARK_MIN_PX = 140, DESKTOP_MARK_MAX_PX = 260;
      var ON_ANDROID = /Android/i.test(navigator.userAgent || '') || !!window.eonAndroid;
      var H0 = ON_ANDROID ? MARK_H_ANDROID_DP : Math.round(Math.min(DESKTOP_MARK_MAX_PX,
        Math.max(DESKTOP_MARK_MIN_PX, Math.min(innerWidth, innerHeight) * DESKTOP_MARK_FRACTION)));
      var W0 = H0 * 303 / 337;
      var DUR = calm ? 0.60 : 0.90;   /* fade completes here */
      var GONE = calm ? 0.80 : 1.15;  /* the overlay is removed here, so the app is up by 1.15s */
      var SPEED = 1.95 / 1.15;        /* the motion windows were authored for a 1.95s screen */

      /* the overlay is fixed to the window: suppress the document scrollbar while it is up so a
         desktop window does not shift the mark 7px left, then release it in finish() */
      try {
        prevOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';
      } catch (e) {}
      try {
        if (!document.getElementById('eonopenCSS')) {
          var st = document.createElement('style'); st.id = 'eonopenCSS';
          st.textContent = '@keyframes eonopen-out{0%,97%{opacity:1;visibility:visible}100%{opacity:0;visibility:hidden;pointer-events:none}';
          (document.head || document.documentElement).appendChild(st);
        }
      } catch (e) {}
      /* The opening screen already exists in index.html, painted by splash.css before the app mounts.
         Adopt that node: creating a second one would paint a fresh overlay over the first and the
         hand-over would be visible as a flash. */
      root = document.getElementById('eonopen');
      if (!root) {
        root = document.createElement('div');
        root.id = 'eonopen';
        root.setAttribute('aria-hidden', 'true');
      }
      root.style.cssText =
        /* the mark stays in the cover's own background after the script adopts the node: the film's
           mark is motion on top of it, never the only place the mark exists, so a stall can never show
           a fill with nothing in it */
        'position:fixed;inset:0;z-index:2147483000;background:' + BG + ' url(' + THUMB + ') center/126px 140px no-repeat' +
        ';overflow:hidden;touch-action:manipulation;opacity:1;will-change:opacity;pointer-events:none;' +
        'animation:eonopen-out 8s linear forwards';

      var NS = 'http://www.w3.org/2000/svg';
      var svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('viewBox', '0 0 ' + innerWidth + ' ' + innerHeight);
      svg.setAttribute('width', innerWidth);
      svg.setAttribute('height', innerHeight);
      svg.style.cssText = 'position:absolute;inset:0;overflow:visible;pointer-events:none';
      var cx = innerWidth / 2, cy = innerHeight / 2;

      /* the beam (style 2) sits behind the mark */
      var beam = document.createElement('div');
      beam.style.cssText =
        'position:absolute;left:50%;top:50%;width:' + Math.round(W0 * 0.5) + 'px;height:' +
        Math.round(innerHeight * 1.2) + 'px;margin:' + Math.round(-innerHeight * 0.6) + 'px 0 0 ' +
        Math.round(-W0 * 0.25) + 'px;background:linear-gradient(to bottom,transparent,rgba(112,224,240,.30) 35%,rgba(112,224,240,.55) 50%,rgba(112,224,240,.30) 65%,transparent);filter:blur(14px);opacity:0;transform:scaleX(.2)';

      var glow = document.createElement('div');
      glow.style.cssText =
        'position:absolute;left:50%;top:50%;width:' + Math.round(W0 * 3) + 'px;height:' +
        Math.round(W0 * 3) + 'px;margin:' + Math.round(-W0 * 1.5) + 'px 0 0 ' + Math.round(-W0 * 1.5) +
        'px;border-radius:50%;background:radial-gradient(circle,rgba(112,224,240,.20),rgba(34,211,238,.05) 45%,transparent 70%);opacity:0';

      var box = document.createElement('div');
      box.style.cssText =
        'position:absolute;left:50%;top:50%;width:' + W0 + 'px;height:' + H0 + 'px;margin:' +
        (-H0 / 2) + 'px 0 0 ' + (-W0 / 2) + 'px';

      /* The mark here is motion, not the guarantee. Promoting it (will-change:transform) let the
         compositor paint the cover's fill without it while the main thread was busy - a blank dark
         screen for seconds over an app that had already painted. The cover's own background carries
         the static mark (#eonopen in index.html), so the frame a person sees first never depends on
         this element existing or on any compositor decision about it. */
      var mk = document.createElement('div');
      mk.style.cssText =
        'position:absolute;inset:0;background:url(' + THUMB + ') center/contain no-repeat;opacity:1;' +
        'transform-origin:50% 50%';
      box.appendChild(mk);

      /* rings: two for orbit (style 0), three for pulse (style 1) */
      var rings = [];
      function ring(rx, ry, col, w) {
        var e = document.createElementNS(NS, 'ellipse');
        e.setAttribute('cx', cx); e.setAttribute('cy', cy);
        e.setAttribute('rx', rx); e.setAttribute('ry', ry);
        e.setAttribute('fill', 'none');
        e.setAttribute('stroke', col);
        e.setAttribute('stroke-width', w);
        e.setAttribute('opacity', '0');
        svg.appendChild(e);
        return e;
      }
      if (idx === 0) {
        rings.push(ring(W0 * 1.35, W0 * 0.62, '#70e0f0', 1.6));
        rings.push(ring(W0 * 0.78, W0 * 1.5, 'rgba(34,211,238,.55)', 1.2));
      } else if (idx === 1) {
        rings.push(ring(W0 * 0.62, W0 * 0.62, '#70e0f0', 1.6));
        rings.push(ring(W0 * 0.62, W0 * 0.62, '#70e0f0', 1.4));
        rings.push(ring(W0 * 0.62, W0 * 0.62, '#70e0f0', 1.2));
      }

      root.appendChild(beam);
      root.appendChild(glow);
      root.appendChild(svg);
      root.appendChild(box);
      (document.body || document.documentElement).appendChild(root);
      /* kept after it leaves: a resume raises this same node rather than building a second cover */
      EONApi.root = root;
      /* Nothing inside the cover may sit on its own compositor layer. A promoted descendant lets the
         compositor paint the cover's fill without it while the main thread is busy, which reads as a
         blank dark screen over an app that had already painted - the fault nine products shipped.
         The cover root keeps its own promotion: that is what lets its fade and hide run on the
         compositor during a stall. The mark is in the cover's own background, so the first frame does
         not depend on anything inside it. */
      (function stripPromotion(){
        var all = root.querySelectorAll('*');
        for (var i = 0; i < all.length; i++) {
          var st = all[i].style;
          if (!st) continue;
          st.willChange = 'auto';
          st.perspective = 'none';
          st.transformStyle = 'flat';
        }
      })();

      function finish(reason) {
        if (done) return;
        /* the up-marker survives the cover hiding: once the app has reported paint, a resume must say so */
        try { if (window.__eonAppUpAt) EONApi.painted = true; } catch (e) {}
        try {
          window.__eonOpenState = {
            startedAt: Math.round(EONApi.startedAt || 0),
            endedAt: Math.round(performance.now()),
            endedBy: reason || 'unknown',
            markFrozen: !!EONApi.frozen,
            frames: frames
          };
        } catch (e) {}
        done = true;
        cancelAnimationFrame(raf);
        clearTimeout(hard);
        if (poll) { clearInterval(poll); poll = 0; }
        try {
          /* the exit: the frame loop has eased the opacity, and this short fade finishes it the moment the
             app reports it has painted, so the opening never lingers as a second screen. No tap path exists:
             the layer is pointer-events:none for its whole life and can never take the first click. */
          root.style.transition = 'opacity .25s ease';
          root.style.opacity = '0';
          root.style.visibility = 'hidden';
          setTimeout(function () {
            try { root.remove(); } catch (e) {}
            try { document.documentElement.style.overflow = prevOverflow || ''; } catch (e) {}
            if (o.onDone) o.onDone();
          }, 270);
        } catch (e) { if (o.onDone) o.onDone(); }
      }

      /* Resume. The Android wrapper calls this when the app returns to the foreground and the page has
         not reported its first paint. It raises the SAME cover node - the one already built, with the
         cover's own fill and the mark static in its background - and the normal ready path takes it down
         when the app reports painted. Nothing here waits on a frame: the paint watch is a timer, the
         same one that owns the leave. */
      function recover() {
        if (!root) return 'gone';
        if (EONApi.painted) return 'gone';
        /* the cover can be in two states when a resume arrives: still in the document but hidden by the
           8 s inline animation, or already taken out. Both end the same way - the same node, made visible
           again - because a second cover built here would be a second look. */
        done = false;
        EONApi.frozen = false;
        try {
          root.style.transition = 'none';
          root.style.animation = 'none';
          root.style.opacity = '1';
          root.style.visibility = 'visible';
          document.documentElement.style.overflow = 'hidden';
          if (!root.isConnected) (document.body || document.documentElement).appendChild(root);
        } catch (e) { return 'gone'; }
        clearTimeout(hard);
        hard = setTimeout(function () { finish('backstop'); }, 8000);
        if (poll) { clearInterval(poll); poll = 0; }
        poll = setInterval(function () {
          if (done) return;
          try { if (window.__eonAppUpAt) { clearInterval(poll); poll = 0; ready(); } } catch (e) {}
        }, 120);
        return 'up';
      }
      recoverFn = recover;

      /* no tap-to-dismiss: an opening layer that takes the first click makes a working app look broken,
         and the layer is decoration over a live app, not a gate. Touches pass through it. */

      var frames = 0;
      var frame = function (now) {
        if (done) return;
        frames++;
        /* the clock starts when the surface is actually visible, never at construction: a packaged
           window can be painted while still hidden, and a ceiling armed then could fire before the
           window is ever shown */
        if (!t0) {
          try { if (document.visibilityState === 'hidden') { raf = requestAnimationFrame(frame); return; } } catch (e) {}
          t0 = now;
          clearTimeout(hard);
            }
        var t = (now - t0) / 1000;
        var fade = 1 - sg(t, calm ? 0.40 : 0.70, DUR);
        var ta = t * SPEED;
        var grow = eio(sg(ta, 0.30, 1.15));
        var S = 1 + 0.34 * grow;

        /* the box carries the mark, so it stays static: scaling it moves the mark through a promoted
           ancestor, and no amount of clearing will-change fixes that. The glow and the beam below are
           decorations and may move freely. */
        glow.style.opacity = 0.95 * eo(sg(ta, 0.34, 1.15));

        if (idx === 0) {
          /* orbit: the rings turn, one clockwise, one against it */
          var a = eo(sg(ta, 0.32, 1.10));
          rings[0].setAttribute('opacity', a > 0 ? String(0.85 * (1 - sg(ta, 1.30, 1.80))) : '0');
          rings[0].setAttribute('transform', 'rotate(' + (a * 46) + ' ' + cx + ' ' + cy + ')');
          rings[1].setAttribute('opacity', a > 0 ? String(0.55 * (1 - sg(ta, 1.30, 1.80))) : '0');
          rings[1].setAttribute('transform', 'rotate(' + (-a * 34) + ' ' + cx + ' ' + cy + ')');
          mk.style.transform = 'none';
          beam.style.opacity = 0;
        } else if (idx === 1) {
          /* pulse: three rings leave the mark, staggered */
          for (var k = 0; k < 3; k++) {
            var q = sg(ta, 0.34 + k * 0.22, 1.05 + k * 0.22);
            var sc = 0.75 + q * 1.35;
            rings[k].setAttribute('opacity', (q > 0 && q < 1) ? String(0.8 * (1 - q)) : '0');
            rings[k].setAttribute('transform', 'translate(' + cx + ' ' + cy + ') scale(' + sc + ') translate(' + (-cx) + ' ' + (-cy) + ')');
          }
          mk.style.transform = 'none';
          beam.style.opacity = 0;
        } else {
          /* beam: a light column opens behind the mark and the mark rises into it */
          var b = eio(sg(ta, 0.38, 1.15));
          beam.style.opacity = String(0.9 * eo(sg(ta, 0.38, 1.15)) * (1 - sg(ta, 1.25, 1.80)));
          beam.style.transform = 'scaleX(' + (0.2 + 0.9 * b) + ')';
          mk.style.transform = 'none';
        }

        /* the screen ends when the app reports its first paint (EONOpen.ready) or on a tap. If the app
           has not painted by 2.5 s the motion freezes and the settled mark stays: a mark still moving at
           four seconds reads as stuck. The 8 s CSS animation is the only thing that ends it after that,
           and it is a last resort for a page that never paints at all. */
        if (t >= 2.5) { EONApi.frozen = true; return; }
        raf = requestAnimationFrame(frame);
      };

      raf = requestAnimationFrame(frame);
      hard = setTimeout(function () { finish('backstop'); }, 8000);
      /* second path, and it is a timer on purpose: a missed report must still hide the screen. During the
         Android hand-off the WebView can stop producing frames, so nothing about hiding may wait on one.
         The poll asks for the app's own report and goes through ready(), so the floor still applies. */
      poll = setInterval(function () {
        if (done) return;
        try { if (window.__eonAppUpAt) { clearInterval(poll); poll = 0; ready(); } } catch (e) {}
      }, 120);
      EONApi.finish = finish;
      try { EONApi.startedAt = performance.now(); } catch (e) {}
    } catch (err) {
      try { if (root && root.parentNode) root.parentNode.removeChild(root); } catch (e) {}
      if (o.onDone) { try { o.onDone(); } catch (e) {} }
    }
  }

  var EONApi = {};
  var recoverFn = null;
  /* The page's own answer on resume, in the one shape the wrapper's gate reads. It asks the cover what it
     did rather than asserting, so a line that says cover=up means a cover is actually up. */
  function reportResume() {
    var cover = 'gone';
    try { cover = recoverFn ? recoverFn() : 'gone'; } catch (e) { cover = 'gone'; }
    /* current state, not a cleared marker: the app's own report is the authority on painted, and hidden is
       derived from the same reading as vis so the two can never contradict each other */
    var vis = document.visibilityState || 'unknown';
    var painted = (EONApi.painted || window.__eonAppUpAt) ? '1' : '0';
    var line = 'after resume vis=' + vis +
      ' hidden=' + (vis === 'hidden' ? 'true' : 'false') +
      ' cover=' + cover + ' painted=' + painted;
    try {
      if (window.eonAndroid && window.eonAndroid.mark) {
        window.eonAndroid.mark(line);
        /* what is in front, straight from the wrapper, in the same key=value shape: a gate parses this and
           fails when cur=unknown, instead of measuring whatever happens to be on screen */
        if (window.eonAndroid.focus) {
          var f = window.eonAndroid.focus();
          if (f) window.eonAndroid.mark(f);
        }
      }
    } catch (e) {}
    return line;
  }
  try {
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') { try { reportResume(); } catch (e) {} }
    });
  } catch (e) {}
  /* the app calls this from its first painted frame. The screen leaves then, except that it never
     leaves before MIN_MS of mark: a fast device would otherwise flash the mark for a quarter second,
     which reads as a glitch rather than an opening. A slow device hides it immediately. */
  function ready() {
    try {
      EONApi.painted = true;
      var MIN_MS = 700;
      var left = EONApi.startedAt ? (MIN_MS - (performance.now() - EONApi.startedAt)) : 0;
      if (left > 0) setTimeout(function () { try { if (EONApi.finish) EONApi.finish('app-ready'); } catch (e) {} }, left);
      else if (EONApi.finish) EONApi.finish('app-ready');
    } catch (e) {}
  }
  window.EONOpen = {
    play: play, nextStyle: nextStyle, ready: ready,
    recover: function () { try { return recoverFn ? recoverFn() : 'gone'; } catch (e) { return 'gone'; } },
    reportResume: reportResume
  };

  try {
    var cs = document.currentScript;
    /* the mark is embedded in this file and is the only thing the first frame can draw; a mark path
       here would reintroduce a fetch and a decode race, so the tag cannot pass one */
    if (cs) play({ bg: cs.getAttribute('data-bg') || undefined });  } catch (e) {}
})();
