// /eon-splash.js - retired. The one-screen rule replaced the film splash with eon-open.js, and the
// file is gone from the build. Cloudflare's asset cache still holds the old copy for the production
// alias, so this route answers it with a real 404 instead of the deleted script. Nothing loads it.
export function onRequest() {
  return new Response('/* retired: see eon-open.js */\n', {
    status: 404,
    headers: { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'no-store, max-age=0' }
  });
}
