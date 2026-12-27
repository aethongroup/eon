import { J } from '../_lib.js';
export const VERSION = 'a76bb431204e';   // build counter, not the product version
export const PRODUCT = '1.12.38';  // the number the store and the download show
// GET /api/health: for uptime monitors. Never exposes secrets, keys or database contents.
export async function onRequestGet({ env }) {
  const checks = { database: 'unconfigured', brain: env && (env.AI || env.GROQ_KEY || env.GEMINI_KEY) ? 'configured' : 'unconfigured' };
  let ok = true;
  if (env && env.DB) {
    try {
      const row = await env.DB.prepare('SELECT 1 AS up').first();
      checks.database = row && Number(row.up) === 1 ? 'ok' : 'error';
    } catch (e) { checks.database = 'error'; }
    if (checks.database !== 'ok') ok = false;
  } else { ok = false; }
  return J({ ok, service: 'aethon-eon', version: '1.12.38', build: VERSION, checks, time: new Date().toISOString() }, ok ? 200 : 503);
}
export const onRequest = () => J({ error: 'method' }, 405);
