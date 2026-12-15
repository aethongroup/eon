// EON offline support. The app shell is network-first (new versions apply immediately) and falls back to
// the cache when offline. API calls are never intercepted or cached.
var CACHE = 'eon-v0d347d9d';
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    /* only paths that answer 200 directly. Cloudflare Pages redirects /index.html to / with a 308, and a
       redirecting entry makes cache.add reject, which would leave the offline navigation fallback empty. */
    return Promise.all(['./', 'eon.css?v=19f87632', 'eon-open.js?v=d1fe4772', 'federation-crypto.js?v=3f1e247d', 'tracking-ar.js?v=5d49fc55', 'eon.js?v=13c699d7', 'https://datumhq.pages.dev/datum-oauth.v1.js?v=b627e044'].map(function (u) { return c.add(u).catch(function () {}); }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.indexOf('/api/') === 0 || u.pathname === '/sw.js') return;
  /* A language pack is loaded before the first paint, so it is served from the cache when there is one: every
     load after the first costs nothing and nothing flashes English. It is not immutable though - a corrected
     translation ships under the same file name - so the cached copy is refreshed in the background on every
     load and the next load serves the new one. The cache name carries a content hash, so a real build change
     drops this cache entirely in activate() rather than waiting for the revalidate to catch up. */
  if (u.pathname.indexOf('/i18n/') === 0) {
    e.respondWith(caches.open(CACHE).then(function (c) {
      return c.match(r).then(function (m) {
        /* no-store: a plain fetch can be answered from the HTTP cache with the same bytes the service
           worker is trying to replace, which would make the revalidation a no-op */
        var net = fetch(r, { cache: 'no-store' }).then(function (res) {
          if (res && res.ok && res.type === 'basic') { var cp = res.clone(); c.put(r, cp); }
          return res;
        });
        return m || net;
      });
    }).catch(function () { return fetch(r); }));
    return;
  }
  e.respondWith(fetch(r).then(function (res) {
    if (res && res.ok && res.type === 'basic') { var cp = res.clone(); caches.open(CACHE).then(function (c) { c.put(r, cp); }); }
    return res;
  }).catch(function () {
    return caches.match(r).then(function (m) { return m || caches.match(r, { ignoreSearch: true }); })
      .then(function (m) {
        if (m) return m;
        if (r.mode !== 'navigate') return Response.error();
        return caches.match('./').then(function (h) { return h || caches.match('/'); });
      });
  }));
});
