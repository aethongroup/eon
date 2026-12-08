import { J } from '../../_lib.js';

const LIMIT = 10;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function trustedKey(env, sender) {
  try {
    const value = JSON.parse(env.FEDERATION_TRUSTED_KEYS || '{}')[sender];
    if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(value)) return null;
    const raw = atob(value.replace(/-/g, '+').replace(/_/g, '/') + '=');
    const bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
    return bytes.length === 32 ? value : null;
  } catch { return null; }
}
function validName(value) { return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 80; }
function allowedRemoteOrigin(env, value) { try { const u = new URL(value); const list = JSON.parse(env.FEDERATION_ALLOWED_NODES || '[]'); return u.protocol === 'https:' && !u.username && !u.password && u.pathname === '/' && !u.search && !u.hash && Array.isArray(list) && list.includes(u.origin) ? u.origin : null; } catch { return null; } }
function validPublicId(value) { return typeof value === 'string' && UUID.test(value); }
async function markRejected(db, eventId, reason, now) {
  await db.prepare(`UPDATE federation_inbox_events SET status='REJECTED', processed_at=?, result=? WHERE event_id=? AND status='PENDING'`)
    .bind(now, JSON.stringify({ error: reason }), eventId).run();
}
async function processOne(db, env, event, now) {
  let payload;
  try { payload = JSON.parse(event.payload); } catch { await markRejected(db, event.event_id, 'invalid_payload_json', now); return 'REJECTED'; }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    await markRejected(db, event.event_id, 'invalid_payload_shape', now); return 'REJECTED';
  }
  const key = trustedKey(env, event.sender_public_id);
  if (!key) { await markRejected(db, event.event_id, 'sender_no_longer_trusted', now); return 'REJECTED'; }

  if (event.event_type === 'profile.updated') {
    if (payload.public_id !== event.sender_public_id || !validName(payload.display_name)) {
      await markRejected(db, event.event_id, 'invalid_profile_update', now); return 'REJECTED';
    }
    const protocol = 'AETHON-FED/0.3';
    const nodeOrigin = allowedRemoteOrigin(env, payload.node_origin);
    await db.batch([
      db.prepare(`INSERT INTO federation_remote_profiles (public_id,display_name,public_key,protocol,node_origin,verified_at,updated_at)
        VALUES (?,?,?,?,?,?,?) ON CONFLICT(public_id) DO UPDATE SET display_name=excluded.display_name,public_key=excluded.public_key,protocol=excluded.protocol,node_origin=COALESCE(excluded.node_origin,federation_remote_profiles.node_origin),verified_at=excluded.verified_at,updated_at=excluded.updated_at`)
        .bind(event.sender_public_id, payload.display_name.trim(), key, protocol, nodeOrigin, now, now),
      db.prepare(`UPDATE federation_inbox_events SET status='PROCESSED',processed_at=?,result=? WHERE event_id=? AND status='PENDING'`)
        .bind(now, JSON.stringify({ action: 'profile.updated', public_id: event.sender_public_id }), event.event_id)
    ]);
    return 'PROCESSED';
  }

  if (event.event_type === 'connection.requested') {
    if (!validPublicId(payload.recipient_public_id) || !validPublicId(payload.connection_id) || !validName(payload.initiator_display_name)) {
      await markRejected(db, event.event_id, 'invalid_connection_request', now); return 'REJECTED';
    }
    const recipient = await db.prepare(`SELECT public_id FROM entity_federation_profiles p
      JOIN entity_federation_verifications v ON v.public_id=p.public_id
      WHERE p.public_id=? AND p.active=1 LIMIT 1`).bind(payload.recipient_public_id).first();
    if (!recipient || recipient.public_id === event.sender_public_id) {
      await markRejected(db, event.event_id, 'recipient_not_available', now); return 'REJECTED';
    }
    const nodeOrigin = allowedRemoteOrigin(env, payload.node_origin);
    await db.batch([
      db.prepare(`INSERT INTO federation_remote_profiles (public_id,display_name,public_key,protocol,node_origin,verified_at,updated_at)
        VALUES (?,?,?,?,?,?,?) ON CONFLICT(public_id) DO UPDATE SET display_name=excluded.display_name,public_key=excluded.public_key,node_origin=COALESCE(excluded.node_origin,federation_remote_profiles.node_origin),verified_at=excluded.verified_at,updated_at=excluded.updated_at`)
        .bind(event.sender_public_id, payload.initiator_display_name.trim(), key, 'AETHON-FED/0.3', nodeOrigin, now, now),
      db.prepare(`INSERT INTO federation_remote_connections (remote_connection_id,initiator_public_id,recipient_public_id,status,source_event_id,created_at,updated_at)
        VALUES (?,?,?,'PENDING',?,?,?) ON CONFLICT(remote_connection_id) DO NOTHING`)
        .bind(payload.connection_id, event.sender_public_id, payload.recipient_public_id, event.event_id, now, now),
      db.prepare(`UPDATE federation_inbox_events SET status='PROCESSED',processed_at=?,result=? WHERE event_id=? AND status='PENDING'`)
        .bind(now, JSON.stringify({ action: 'connection.requested', connection_id: payload.connection_id }), event.event_id)
    ]);
    return 'PROCESSED';
  }

  if (event.event_type === 'encryption.key.published') {
    const jwk = payload.public_jwk;
    if (payload.public_id !== event.sender_public_id || !jwk || typeof jwk !== 'object' || Array.isArray(jwk) || jwk.kty !== 'EC' || jwk.crv !== 'P-256' || typeof jwk.x !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(jwk.x) || typeof jwk.y !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(jwk.y) || 'd' in jwk || Object.keys(jwk).some(k => !['kty','crv','x','y'].includes(k))) {
      await markRejected(db, event.event_id, 'invalid_encryption_key_publication', now); return 'REJECTED';
    }
    const canonicalJwk = JSON.stringify({ kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y });
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalJwk));
    const fingerprint = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
    await db.batch([
      db.prepare(`INSERT INTO federation_remote_encryption_keys(public_id,public_jwk,fingerprint,algorithm,trust_status,published_at,updated_at) VALUES(?,?,?,'P-256-ECDH','UNVERIFIED',?,?) ON CONFLICT(public_id) DO UPDATE SET public_jwk=excluded.public_jwk,fingerprint=excluded.fingerprint,algorithm=excluded.algorithm,trust_status=CASE WHEN federation_remote_encryption_keys.fingerprint=excluded.fingerprint THEN federation_remote_encryption_keys.trust_status ELSE 'UNVERIFIED' END,published_at=excluded.published_at,updated_at=excluded.updated_at`).bind(event.sender_public_id, canonicalJwk, fingerprint, now, now),
      db.prepare(`UPDATE federation_inbox_events SET status='PROCESSED',processed_at=?,result=? WHERE event_id=? AND status='PENDING'`).bind(now, JSON.stringify({ action: 'encryption.key.published', fingerprint, trust_status: 'UNVERIFIED' }), event.event_id)
    ]);
    return 'PROCESSED';
  }

  if (event.event_type === 'message.created') {
    const messageId = payload.message_id;
    const recipientId = payload.recipient_public_id;
    const body = payload.body;
    const nodeOrigin = allowedRemoteOrigin(env, payload.node_origin);
    if (!validPublicId(messageId) || !validPublicId(recipientId) || typeof body !== 'string' || !body.trim() || body.length > 2000 || !nodeOrigin) {
      await markRejected(db, event.event_id, 'invalid_federated_message', now); return 'REJECTED';
    }
    const recipient = await db.prepare(`SELECT p.owner,p.entity_id FROM entity_federation_profiles p
      JOIN entity_federation_verifications v ON v.public_id=p.public_id
      WHERE p.public_id=? AND p.active=1 LIMIT 1`).bind(recipientId).first();
    if (!recipient) { await markRejected(db, event.event_id, 'recipient_not_available', now); return 'REJECTED'; }
    const link = await db.prepare(`SELECT remote_connection_id AS id FROM federation_remote_connections
      WHERE initiator_public_id=? AND recipient_public_id=? AND status='ACCEPTED'
      UNION ALL SELECT connection_id AS id FROM federation_outgoing_connections
      WHERE initiator_public_id=? AND recipient_public_id=? AND status='ACCEPTED' LIMIT 1`)
      .bind(event.sender_public_id, recipientId, recipientId, event.sender_public_id).first();
    if (!link) { await markRejected(db, event.event_id, 'accepted_federation_connection_required', now); return 'REJECTED'; }
    await db.batch([
      db.prepare(`INSERT INTO federation_messages (message_id,owner,local_entity_id,remote_public_id,remote_origin,direction,body,created_at,read_at,source_event_id)
        VALUES (?,?,?,?,?,'INBOUND',?,?,NULL,?)`).bind(messageId, recipient.owner, recipient.entity_id, event.sender_public_id, nodeOrigin, body.trim(), now, event.event_id),
      db.prepare(`UPDATE federation_inbox_events SET status='PROCESSED',processed_at=?,result=? WHERE event_id=? AND status='PENDING'`)
        .bind(now, JSON.stringify({ action: 'message.created', message_id: messageId, recipient_public_id: recipientId }), event.event_id)
    ]);
    return 'PROCESSED';
  }

  if (event.event_type === 'connection.accepted' || event.event_type === 'connection.rejected') {
    if (!validPublicId(payload.connection_id) || !validPublicId(payload.initiator_public_id) || !validPublicId(payload.recipient_public_id) || payload.recipient_public_id !== event.sender_public_id || payload.initiator_public_id === event.sender_public_id) {
      await markRejected(db, event.event_id, 'invalid_connection_response', now); return 'REJECTED';
    }
    const status = event.event_type === 'connection.accepted' ? 'ACCEPTED' : 'REJECTED';
    const successResult = JSON.stringify({ action: event.event_type, connection_id: payload.connection_id, status });
    const failureResult = JSON.stringify({ error: 'matching_pending_connection_not_found' });
    await db.batch([
      db.prepare(`UPDATE federation_remote_connections SET status=?,updated_at=?
        WHERE remote_connection_id=? AND initiator_public_id=? AND recipient_public_id=? AND status='PENDING'`)
        .bind(status, now, payload.connection_id, payload.initiator_public_id, event.sender_public_id),
      db.prepare(`UPDATE federation_outgoing_connections SET status=?,updated_at=?
        WHERE connection_id=? AND initiator_public_id=? AND recipient_public_id=? AND status='PENDING'`)
        .bind(status, now, payload.connection_id, payload.initiator_public_id, event.sender_public_id),
      db.prepare(`UPDATE federation_inbox_events SET
        status=CASE WHEN EXISTS (SELECT 1 FROM federation_remote_connections WHERE remote_connection_id=? AND initiator_public_id=? AND recipient_public_id=? AND status=?) OR EXISTS (SELECT 1 FROM federation_outgoing_connections WHERE connection_id=? AND initiator_public_id=? AND recipient_public_id=? AND status=?) THEN 'PROCESSED' ELSE 'REJECTED' END,
        processed_at=?,
        result=CASE WHEN EXISTS (SELECT 1 FROM federation_remote_connections WHERE remote_connection_id=? AND initiator_public_id=? AND recipient_public_id=? AND status=?) OR EXISTS (SELECT 1 FROM federation_outgoing_connections WHERE connection_id=? AND initiator_public_id=? AND recipient_public_id=? AND status=?) THEN ? ELSE ? END
        WHERE event_id=? AND status='PENDING'`)
        .bind(payload.connection_id, payload.initiator_public_id, event.sender_public_id, status,
          payload.connection_id, payload.initiator_public_id, event.sender_public_id, status, now,
          payload.connection_id, payload.initiator_public_id, event.sender_public_id, status,
          payload.connection_id, payload.initiator_public_id, event.sender_public_id, status, successResult, failureResult, event.event_id)
    ]);
    const result = await db.prepare('SELECT status FROM federation_inbox_events WHERE event_id=? LIMIT 1').bind(event.event_id).first();
    return result?.status === 'PROCESSED' ? 'PROCESSED' : 'REJECTED';
  }
  await markRejected(db, event.event_id, 'unsupported_event_type', now);
  return 'REJECTED';
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return J({ error: 'database_unavailable' }, 503);
  const secret = env.FEDERATION_PROCESS_SECRET;
  if (!secret || (request.headers.get('authorization') || '') !== `Bearer ${secret}`) return J({ error: 'unauthorized' }, 401);
  const now = Date.now();
  let rows;
  try {
    const result = await env.DB.prepare(`SELECT event_id,sender_public_id,event_type,payload FROM federation_inbox_events
      WHERE status='PENDING' ORDER BY received_at ASC LIMIT ?`).bind(LIMIT).all();
    rows = result.results || [];
  } catch { return J({ error: 'inbox_unavailable' }, 503); }
  const results = [];
  for (const event of rows) {
    try { results.push({ event_id: event.event_id, status: await processOne(env.DB, env, event, Date.now()) }); }
    catch { results.push({ event_id: event.event_id, status: 'PROCESSING_ERROR' }); }
  }
  return J({ ok: true, processed: results.length, results }, 200);
}
export const onRequest = () => J({ error: 'method' }, 405);
