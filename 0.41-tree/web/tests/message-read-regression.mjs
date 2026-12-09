import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/api/messages.js';

const originalFetch = globalThis.fetch;
globalThis.fetch = async () => new Response(JSON.stringify({ok:true,email:'tester@example.com'}), {status:200});
const calls=[];
const db={
  prepare(sql){return {sql, args:[], bind(...args){this.args=args;return this}, async first(){return {k:'e:'+this.args[1]}}, async run(){calls.push({sql:this.sql,args:this.args});return {success:true}}};},
  async batch(stmts){calls.push(...stmts.map(s=>({sql:s.sql,args:s.args})));return []}
};
const request=new Request('https://eon.test/api/messages',{method:'POST',headers:{origin:'https://eon.test',authorization:'Bearer regression-token','content-type':'application/json'},body:JSON.stringify({action:'read',entity:'eon_0123456789',message_ids:['msg-1','msg-2']})});
const response=await onRequestPost({request,env:{DB:db}});
assert.equal(response.status,200);
const data=await response.json();
assert.equal(data.ok,true);
assert.equal(data.marked,2);
assert.equal(calls.length,2);
assert.ok(calls.every(x=>x.sql.includes('recipient_id = ?') && x.sql.includes('read_at IS NULL')));

globalThis.fetch=originalFetch;
console.log('message read regression: 5 assertions passed');
