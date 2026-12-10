// /get?os=android|windows|mac|linux|deb -> 302 to the static datum-dl latest route (always the newest published
// EON release). Static on purpose: a Worker route here would stop answering with the account's daily allowance.
const W = { android: 'android', windows: 'windows', mac: 'mac', 'mac-intel': 'mac-intel', linux: 'linux', deb: 'linux-deb' };
export async function onRequestGet({ request }) {
  const os = (new URL(request.url).searchParams.get('os') || '').toLowerCase();
  if (!W[os]) return new Response('unknown os', { status: 400 });
  return new Response(null, { status: 302, headers: { Location: 'https://datum-dl.pages.dev/latest/eon/' + W[os], 'Cache-Control': 'no-store' } });
}

// HEAD answers what GET answers, with no body.
//
// Measured 2026-12-10: HEAD /get?os=android answered 404 with a JSON body while a browser got the 302
// and the file. Only onRequestGet was exported, so a HEAD fell through to the asset server, which
// serves the app shell for any path it does not have, and _middleware.js then rejects a path that is
// not a document. Every link checker, chat preview and uptime probe that probes with HEAD therefore
// read this product's download as dead while a phone was getting the APK. Same headers, no body.
export async function onRequestHead(context) {
  return onRequestGet(context);
}
