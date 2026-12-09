import assert from 'node:assert/strict';
import { onRequestGet, onRequestPost } from '../functions/api/governance.js';
const originalFetch = globalThis.fetch;
globalThis.fetch = async () => new Response(JSON.stringify({ ok: true, email: 'tester@example.com' }), { status: 200 });
const a='eon_0123456789', b='eon_abcdef0123'; const calls=[];
const db={prepare(sql){return {sql,args:[],bind(...args){this.args=args;return this},async first(){calls.push({sql:this.sql,args:this.args});if(this.sql.includes('INTO usage'))return {n:globalThis.__usageN||1};if(this.sql.includes('SELECT id FROM entity_governance_appeals')&&globalThis.__pending)return {id:'a1'};if(this.sql.includes('SELECT k FROM kv'))return {k:this.args[1]};if(this.sql.includes('SELECT report_id FROM entity_governance_appeals'))return {report_id:'r1'};if(this.sql.includes('SELECT id, subject_id, status FROM entity_governance_reports'))return {id:'r1',subject_id:b,status:'RESOLVED'};return null},async all(){calls.push({sql:this.sql,args:this.args});return {results:[]}},async run(){calls.push({sql:this.sql,args:this.args});return {success:true,meta:{changes:1}}}}}};
const req=(url,method,body)=>new Request(url,{method,headers:{origin:'https://eon.test',authorization:'Bearer regression-token','content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
let r=await onRequestPost({request:req('https://eon.test/api/governance','POST',{action:'report',reporter:a,subject:b,category:'fraud',details:'Evidence of suspicious behavior'}),env:{DB:db}});assert.equal(r.status,201);
r=await onRequestPost({request:req('https://eon.test/api/governance','POST',{action:'report',reporter:a,subject:a,category:'fraud',details:'Self report should fail'}),env:{DB:db}});assert.equal(r.status,400);
r=await onRequestPost({request:req('https://eon.test/api/governance','POST',{action:'appeal',report_id:'r1',appellant:b,details:'I disagree with the evidence presented'}),env:{DB:db}});assert.equal(r.status,201);
r=await onRequestPost({request:req('https://eon.test/api/governance','POST',{action:'review_appeal',appeal_id:'ap1',decision:'accept'}),env:{DB:db}});assert.equal(r.status,200);
r=await onRequestPost({request:req('https://eon.test/api/governance','POST',{action:'resolve',report_id:'r1',resolution:'Reviewed evidence and resolved the case'}),env:{DB:db}});assert.equal(r.status,200);
r=await onRequestGet({request:req('https://eon.test/api/governance','GET'),env:{DB:db}});assert.equal(r.status,200);
r=await onRequestPost({request:req('https://eon.test/api/governance','POST',{action:'report',reporter:a,subject:b,category:'invalid',details:'Evidence is long enough'}),env:{DB:db}});assert.equal(r.status,400);
// Daily ceiling on reports/appeals and a single pending appeal per report.
globalThis.__usageN=101; r=await onRequestPost({request:req('https://eon.test/api/governance','POST',{action:'report',reporter:a,subject:b,category:'fraud',details:'Evidence of suspicious behavior'}),env:{DB:db}});assert.equal(r.status,429);assert.equal((await r.json()).error,'daily_governance_limit');globalThis.__usageN=1;
globalThis.__pending=true; r=await onRequestPost({request:req('https://eon.test/api/governance','POST',{action:'appeal',report_id:'r1',appellant:b,details:'A second appeal for the same report'}),env:{DB:db}});assert.equal(r.status,409);assert.equal((await r.json()).error,'appeal_already_pending');globalThis.__pending=false;
globalThis.fetch=originalFetch;console.log('governance regression: 7 assertions passed');
