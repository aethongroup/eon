import { J, who, sameOrigin, sha, readJson } from '../../_lib.js';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const B64URL = /^[A-Za-z0-9_-]+$/;
const TYPES = new Set(['connection.requested','connection.accepted','connection.rejected','profile.updated','encryption.key.published']);
function decode(s) { if (typeof s !== 'string' || !B64URL.test(s) || s.length > 200) return null; try { const x=s.replace(/-/g,'+').replace(/_/g,'/'); return Uint8Array.from(atob(x+'='.repeat((4-x.length%4)%4)),c=>c.charCodeAt(0)); } catch { return null; } }
function canonical(v) { if (v===null || typeof v!=='object') return JSON.stringify(v); if (Array.isArray(v)) return '['+v.map(canonical).join(',')+']'; return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}'; }
async function digest(s) { const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)); return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join(''); }
async function auth(request,env,write=false) { if(!sameOrigin(request,write)) return {response:J({error:'forbidden'},403)}; if(!env.DB) return {response:J({error:'database_unavailable'},503)}; const email=await who(request); if(!email) return {response:J({error:'auth'},401)}; return {owner:await sha(email)}; }
function allowedOrigin(env, value) { try { const u=new URL(value); if(u.protocol!=='https:' || u.username || u.password || u.pathname!=='/' || u.search || u.hash) return null; const allow=JSON.parse(env.FEDERATION_ALLOWED_NODES||'[]'); return Array.isArray(allow) && allow.includes(u.origin) ? u.origin : null; } catch { return null; } }
async function verifyEnvelope(env, p, senderProfile) {
  const e=p.envelope;
  if(!e || typeof e!=='object' || Array.isArray(e) || e.sender_public_id!==senderProfile.public_id || !UUID.test(e.event_id||'') || !TYPES.has(e.event_type) || !Number.isSafeInteger(e.timestamp) || Math.abs(Date.now()-e.timestamp)>300000 || typeof e.nonce!=='string' || !B64URL.test(e.nonce) || e.nonce.length<22 || e.nonce.length>86 || !e.payload || typeof e.payload!=='object' || Array.isArray(e.payload)) return false;
  const keyBytes=decode(senderProfile.public_key), sig=decode(e.signature); if(!keyBytes || keyBytes.length!==32 || !sig || sig.length!==64) return false;
  const payloadText=canonical(e.payload); if(new TextEncoder().encode(payloadText).byteLength>4096) return false;
  const hash=await digest(payloadText);
  const msg=`AETHON-FED/0.3\nPOST\n/api/federation/inbox\n${e.sender_public_id}\n${e.timestamp}\n${e.nonce}\n${e.event_id}\n${e.event_type}\n${hash}`;
  try { const key=await crypto.subtle.importKey('raw',keyBytes,{name:'Ed25519'},false,['verify']); return await crypto.subtle.verify({name:'Ed25519'},key,sig,new TextEncoder().encode(msg)); } catch { return false; }
}
export async function onRequestGet({request,env}) {
 const a=await auth(request,env); if(a.response)return a.response; const entityId=new URL(request.url).searchParams.get('entity_id'); if(!UUID.test(entityId||''))return J({error:'bad_entity'},400);
 try { const profile=await env.DB.prepare('SELECT public_id FROM entity_federation_profiles WHERE owner=? AND entity_id=? AND active=1 LIMIT 1').bind(a.owner,entityId).first(); if(!profile)return J({error:'profile_not_found'},404); const rows=await env.DB.prepare('SELECT delivery_id,target_origin,event_id,status,attempts,next_attempt_at,last_status,last_error,created_at,updated_at,delivered_at FROM federation_outbox WHERE sender_public_id=? ORDER BY created_at DESC LIMIT 100').bind(profile.public_id).all(); return J({ok:true,deliveries:rows.results||[]}); } catch { return J({error:'outbox_unavailable'},503); }
}
export async function onRequestPost({request,env}) {
 const a=await auth(request,env,true); if(a.response)return a.response; const parsed=await readJson(request,12288); if(parsed.error)return J({error:parsed.error},parsed.error==='payload_too_large'?413:400); const p=parsed.value;
 if(!p||typeof p!=='object'||Array.isArray(p)||!UUID.test(p.entity_id||'')||typeof p.target_node!=='string')return J({error:'bad_payload'},400);
 const origin=allowedOrigin(env,p.target_node); if(!origin)return J({error:'target_not_allowlisted'},403);
 try { const profile=await env.DB.prepare(`SELECT p.public_id,p.public_key FROM entity_federation_profiles p JOIN entity_federation_verifications v ON v.public_id=p.public_id WHERE p.owner=? AND p.entity_id=? AND p.active=1 LIMIT 1`).bind(a.owner,p.entity_id).first(); if(!profile)return J({error:'verified_sender_profile_required'},403);
  if(!await verifyEnvelope(env,p,profile))return J({error:'invalid_or_expired_signed_envelope'},401);
  const event=p.envelope; const id=crypto.randomUUID(); const now=Date.now();
  await env.DB.prepare(`INSERT INTO federation_outbox (delivery_id,sender_public_id,target_origin,event_id,envelope,status,attempts,next_attempt_at,created_at,updated_at) VALUES (?,?,?,?,?,'QUEUED',0,?,?,?)`).bind(id,profile.public_id,origin,event.event_id,JSON.stringify(event),now,now,now).run();
  return J({ok:true,delivery_id:id,event_id:event.event_id,status:'QUEUED',target:origin},202);
 } catch(e) { if(/unique|constraint/i.test(String(e?.message||'')))return J({error:'event_already_queued'},409); return J({error:'outbox_unavailable'},503); }
}
export const onRequest=()=>J({error:'method'},405);
