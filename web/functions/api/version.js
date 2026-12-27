import { J } from '../_lib.js';
// GET /api/version: the newest published EON version, for the in-app update card.
// The client compares its own bundled version against `version`. Bump this on every release,
// together with VERSION in eon.js and health.js.
export const VERSION = 'a76bb431204e';   // build counter, not the product version
export const PRODUCT = '1.12.38';  // the number the store and the download show
const NOTES = 'One screen opens before the app, not two: the opening film on a normal launch and the first-open screen on the first one, with no flash in between.';
// Always the newest release, never a pinned file: /get?os=... redirects to the aethon-dl latest route.
const PLATFORMS = {
  web: 'https://aethon-eon.pages.dev/',
  android: '/get?os=android',
  windows: '/get?os=windows',
  mac: '/get?os=mac',
  'mac-intel': '/get?os=mac-intel',
  linux: '/get?os=linux',
  deb: '/get?os=deb'
};
export async function onRequestGet() {
  return J({ ok: true, service: 'aethon-eon', version: PRODUCT, build: VERSION, notes: NOTES, platforms: PLATFORMS, time: new Date().toISOString() });
}
