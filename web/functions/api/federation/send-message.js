import { J, who, sameOrigin, sha, readJson } from '../../_lib.js';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const B64=/^[A-Za-z0-9_-]+$/;
function decode(s){if(typeof s!=='string'||!B64.test(s)||s.length>200)return null;try{return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));}catch{return null;}}
function canonical(v){if(v===null||typeof v!=='object')return JSON.stringify(v);if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';}
async function digest(s){const h=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return Array.from(new Uint8Array(h),x=>x.toString(16).padStart(2,'0')).join('');}
function allowed(env,v){try{const u=new URL(v),a=JSON.parse(env.FEDERATION_ALLOWED_NODES||'[]');return u.protocol==='https:'&&!u.username&&!u.password&&u.pathname==='/'&&!u.search&&!u.hash&&Array.isArray(a)&&a.includes(u.origin)?u.origin:null;}catch{return null;}}
async function auth(req,env){if(!sameOrigin(req,true))return {response:J({error:'forbidden'},403)};if(!env.DB)return {response:J({error:'database_unavailable'},503)};const email=await who(req);if(!email)return {response:J({error:'auth'},401)};return {owner:await sha(email)};}
export async function onRequestPost({request,env}){
 const a=await auth(request,env);if(a.response)return a.response;
 const parsed=await readJson(request,12288);if(parsed.error)return J({error:parsed.error},parsed.error==='payload_too_large'?413:400);const p=parsed.value,e=p?.envelope;
 if(!p||!UUID.test(p.entity_id||'')||!UUID.test(p.message_id||'')||!UUID.test(p.remote_public_id||'')||typeof p.body!=='string'||!p.body.trim()||p.body.length>2000||!e||e.event_type!=='message.created'||!UUID.test(e.event_id||'')||e.sender_public_id==null||!Number.isSafeInteger(e.timestamp)||Math.abs(Date.now()-e.timestamp)>300000||typeof e.nonce!=='string'||!B64.test(e.nonce)||!e.payload||typeof e.payload!=='object'||typeof e.signature!=='string')return J({error:'bad_message_payload'},400);
 const origin=allowed(env,p.target_node);if(!origin)return J({error:'target_not_allowlisted'},403);
 try{
  const profile=await env.DB.prepare(`SELECT p.public_id,p.public_key FROM entity_federation_profiles p JOIN entity_federation_verifications v ON v.public_id=p.public_id WHERE p.owner=? AND p.entity_id=? AND p.active=1 LIMIT 1`).bind(a.owner,p.entity_id).first();if(!profile||profile.public_id!==e.sender_public_id)return J({error:'verified_sender_required'},403);
  const remote=await env.DB.prepare('SELECT public_id,node_origin FROM federation_remote_profiles WHERE public_id=?').bind(p.remote_public_id).first();if(!remote||remote.node_origin!==origin)return J({error:'remote_profile_or_origin_missing'},404);
  const link=await env.DB.prepare(`SELECT 1 AS ok FROM federation_remote_connections WHERE initiator_public_id=? AND recipient_public_id=? AND status='ACCEPTED' UNION ALL SELECT 1 AS ok FROM federation_outgoing_connections WHERE initiator_public_id=? AND recipient_public_id=? AND status='ACCEPTED' LIMIT 1`).bind(profile.public_id,p.remote_public_id,profile.public_id,p.remote_public_id).first();if(!link)return J({error:'accepted_connection_required'},403);
  const payload={message_id:p.message_id,recipient_public_id:p.remote_public_id,body:p.body.trim(),node_origin:new URL(request.url).origin};if(canonical(payload)!==canonical(e.payload))return J({error:'message_payload_mismatch'},400);
  const bytes=decode(profile.public_key),sig=decode(e.signature);if(!bytes||bytes.length!==32||!sig||sig.length!==64)return J({error:'bad_signature'},400);
  const hash=await digest(canonical(payload)),signed=`AETHON-FED/0.3\nPOST\n/api/federation/inbox\n${e.sender_public_id}\n${e.timestamp}\n${e.nonce}\n${e.event_id}\nmessage.created\n${hash}`;
  const key=await crypto.subtle.importKey('raw',bytes,{name:'Ed25519'},false,['verify']);if(!await crypto.subtle.verify({name:'Ed25519'},key,sig,new TextEncoder().encode(signed)))return J({error:'invalid_signature'},401);
  const deliveryId=crypto.randomUUID(),now=Date.now();
  await env.DB.batch([
   env.DB.prepare(`INSERT INTO federation_outbox (delivery_id,sender_public_id,target_origin,event_id,envelope,status,attempts,next_attempt_at,created_at,updated_at) VALUES (?,?,?,?,?,'QUEUED',0,?,?,?)`).bind(deliveryId,profile.public_id,origin,e.event_id,JSON.stringify(e),now,now,now),
   env.DB.prepare(`INSERT INTO federation_outgoing_messages (message_id,owner,local_entity_id,local_public_id,remote_public_id,remote_origin,body,event_id,delivery_id,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,'QUEUED',?)`).bind(p.message_id,a.owner,p.entity_id,profile.public_id,p.remote_public_id,origin,p.body.trim(),e.event_id,deliveryId,now)
  ]);
  return J({ok:true,message_id:p.message_id,event_id:e.event_id,delivery_id:deliveryId,status:'QUEUED'},202);
 }catch(err){if(/unique|constraint/i.test(String(err?.message||'')))return J({error:'duplicate_message'},409);return J({error:'message_queue_unavailable'},503);}
}
export const onRequest=()=>J({error:'method'},405);
