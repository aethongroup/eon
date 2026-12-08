import assert from 'node:assert/strict';
import { generateKeyPairSync, sign, createHash } from 'node:crypto';
import { onRequestPost, onRequestGet } from '../functions/api/federation/outgoing-connections.js';
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const b64 = b => Buffer.from(b).toString('base64url');
const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
const sender='123e4567-e89b-42d3-a456-426614174010', recipient='123e4567-e89b-42d3-a456-426614174011';
const entity='eon_1234567890', connection='123e4567-e89b-42d3-a456-426614174013', event='123e4567-e89b-42d3-a456-426614174014';
const canonical=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?'['+v.map(canonical).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
const sha=s=>createHash('sha256').update(s).digest('hex');
const payload={connection_id:connection,recipient_public_id:recipient,initiator_display_name:'EON Test',node_origin:'https://local.example'};
const now=Date.now(),nonce=b64(Buffer.alloc(24,5)),hash=sha(canonical(payload));
const signed=`AETHON-FED/0.3\nPOST\n/api/federation/inbox\n${sender}\n${now}\n${nonce}\n${event}\nconnection.requested\n${hash}`;
const envelope={sender_public_id:sender,event_id:event,event_type:'connection.requested',timestamp:now,nonce,payload,signature:b64(sign(null,Buffer.from(signed),privateKey))};
const writes=[];let pending=null;
const DB={prepare(sql){return {sql,args:[],bind(...a){this.args=a;return this;},async first(){if(sql.includes('entity_federation_profiles'))return {public_id:sender,public_key:b64(raw)};if(sql.includes('federation_outgoing_connections')&&sql.includes('SELECT'))return pending;return null;},async all(){return {results:[]};},async run(){writes.push({sql,args:this.args});return {meta:{changes:1}};}};},async batch(stmts){writes.push(...stmts.map(x=>({sql:x.sql,args:x.args})));}};
const env={DB,FEDERATION_ALLOWED_NODES:'["https://remote.example","https://local.example"]'};
const oldFetch=globalThis.fetch;globalThis.fetch=async()=>new Response(JSON.stringify({ok:true,email:'owner@example.com'}),{status:200,headers:{'content-type':'application/json'}});
const req=body=>new Request('https://local.example/api/federation/outgoing-connections',{method:'POST',headers:{origin:'https://local.example',authorization:'Bearer test-token','content-type':'application/json'},body:JSON.stringify(body)});
try{
 let r=await onRequestPost({request:req({entity_id:entity,target_node:'https://remote.example',recipient_public_id:recipient,connection_id:connection,display_name:'EON Test',node_origin:'https://local.example',envelope}),env});
 assert.equal(r.status,202);let d=await r.json();assert.equal(d.status,'PENDING');assert.equal(d.delivery_status,'QUEUED');assert.equal(writes.length,2);assert.ok(writes.some(x=>x.sql.includes('federation_outgoing_connections')));assert.ok(writes.some(x=>x.sql.includes('federation_outbox')));
 r=await onRequestPost({request:req({entity_id:entity,target_node:'http://remote.example',recipient_public_id:recipient,connection_id:connection,display_name:'EON Test',node_origin:'https://local.example',envelope}),env});assert.equal(r.status,403);
 r=await onRequestPost({request:req({entity_id:entity,target_node:'https://local.example',recipient_public_id:recipient,connection_id:connection,display_name:'EON Test',node_origin:'https://local.example',envelope}),env});assert.equal(r.status,400);
 const bad={...envelope,payload:{...payload,recipient_public_id:sender}};r=await onRequestPost({request:req({entity_id:entity,target_node:'https://remote.example',recipient_public_id:recipient,connection_id:connection,display_name:'EON Test',node_origin:'https://local.example',envelope:bad}),env});assert.equal(r.status,401);
 console.log('federation outgoing regression: 10 assertions passed');
}finally{globalThis.fetch=oldFetch;}
