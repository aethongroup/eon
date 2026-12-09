// /get?os=android|windows|mac|linux|deb -> 302 to the aethon-dl latest route (always the newest published EON release).
const W = { android: 'android', windows: 'windows', mac: 'mac', 'mac-intel': 'mac-intel', linux: 'linux', deb: 'linux-deb' };
export async function onRequestGet({ request }) {
  const os = (new URL(request.url).searchParams.get('os') || '').toLowerCase();
  if (!W[os]) return new Response('unknown os', { status: 400 });
  return new Response(null, { status: 302, headers: { Location: 'https://aethon-dl.aethongroup.workers.dev/latest/eon/' + W[os], 'Cache-Control': 'no-store' } });
}
