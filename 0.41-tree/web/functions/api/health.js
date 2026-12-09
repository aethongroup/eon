import { J } from '../_lib.js';
export const VERSION = '0.41';
// GET /api/health: for uptime monitors. Never exposes secrets, keys or database contents.
export async function onRequestGet({ env }) {
  const checks = { database: 'unconfigured', brain: env && env.GEMINI_KEY ? 'configured' : 'unconfigured' };
  let ok = true;
  if (env && env.DB) {
    try {
      const row = await env.DB.prepare('SELECT 1 AS up').first();
      checks.database = row && Number(row.up) === 1 ? 'ok' : 'error';
    } catch (e) { checks.database = 'error'; }
    if (checks.database !== 'ok') ok = false;
  } else { ok = false; }
  return J({ ok, service: 'aethon-eon', version: VERSION, checks, time: new Date().toISOString() }, ok ? 200 : 503);
}
export const onRequest = () => J({ error: 'method' }, 405);
