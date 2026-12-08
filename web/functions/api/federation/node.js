import { J } from '../../_lib.js';
export async function onRequestGet({ request, env }) {
  const origin = new URL(request.url).origin;
  return J({
    protocol: 'AETHON-FED/0.3',
    node: origin,
    capabilities: ['identity-directory', 'signed-inbox', 'connection-events', 'event-processing'],
    endpoints: { directory: '/api/federation', inbox: '/api/federation/inbox', process: '/api/federation/process', connections: '/api/federation/connections', remote_connections: '/api/federation/remote-connections' },
    signing: { algorithm: 'Ed25519', envelope: 'canonical-json-sha256', max_clock_skew_seconds: 300 },
    trust: 'explicit-allowlist',
    note: 'Discovery metadata only; it does not imply this node trusts every discovered identity.'
  }, 200);
}
export const onRequest = () => J({ error: 'method' }, 405);
