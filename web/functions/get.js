// /get?os=android|windows|mac|linux|deb -> 302 to the static datum-dl latest route (always the newest published
// EON release). Static on purpose: a Worker route here would stop answering with the account's daily allowance.
const W = { android: 'android', windows: 'windows', mac: 'mac', 'mac-intel': 'mac-intel', linux: 'linux', deb: 'linux-deb' };
export async function onRequestGet({ request }) {
  const os = (new URL(request.url).searchParams.get('os') || '').toLowerCase();
  if (!W[os]) return new Response('unknown os', { status: 400 });
  return new Response(null, { status: 302, headers: { Location: 'https://datum-dl.pages.dev/latest/eon/' + W[os], 'Cache-Control': 'no-store' } });
}
