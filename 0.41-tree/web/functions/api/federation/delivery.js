import { J } from '../../_lib.js';
const MAX_PER_RUN=10;
const BACKOFF=[30_000,120_000,600_000,1_800_000,7_200_000,21_600_000,43_200_000];
export async function onRequestPost({request,env}) {
 if(!env.DB)return J({error:'database_unavailable'},503);
 const secret=env.FEDERATION_DELIVERY_SECRET; const auth=request.headers.get('authorization')||'';
 if(!secret || auth!=='Bearer '+secret)return J({error:'unauthorized'},401);
 const now=Date.now(); let rows;
 try { const result=await env.DB.prepare(`SELECT delivery_id,target_origin,event_id,envelope,attempts FROM federation_outbox WHERE ((status IN ('QUEUED','RETRY') AND next_attempt_at<=?) OR (status='SENDING' AND updated_at<=?)) ORDER BY next_attempt_at ASC LIMIT ?`).bind(now,now-120_000,MAX_PER_RUN).all(); rows=result.results||[]; }
 catch { return J({error:'outbox_unavailable'},503); }
 const results=[];
 for(const row of rows) {
  let claimed;
  try { claimed=await env.DB.prepare(`UPDATE federation_outbox SET status='SENDING',updated_at=? WHERE delivery_id=? AND ((status IN ('QUEUED','RETRY') AND next_attempt_at<=?) OR (status='SENDING' AND updated_at<=?))`).bind(Date.now(),row.delivery_id,now,now-120_000).run(); }
  catch { results.push({delivery_id:row.delivery_id,status:'claim_failed'}); continue; }
  if(!claimed.meta?.changes)continue;
  let statusCode=null, error=null;
  try { /* the envelope column already holds JSON text: send it as is (re-encoding it made inbox reject every delivery), and never follow redirects off the allowlisted node */ const body=typeof row.envelope==='string'?row.envelope:JSON.stringify(row.envelope); const response=await fetch(row.target_origin+'/api/federation/inbox',{method:'POST',headers:{'content-type':'application/json'},body,redirect:'manual',signal:AbortSignal.timeout(8000)}); statusCode=response.status; if(response.status<200||response.status>=300)error='remote_http_'+response.status; }
  catch(e) { error='network_error'; }
  const attempts=Number(row.attempts||0)+1; const delivered=!error; const terminal=!delivered && (attempts>=8 || (statusCode>=400 && statusCode<500 && statusCode!==429)); const next=delivered||terminal?now:now+(BACKOFF[Math.min(attempts-1,BACKOFF.length-1)]||BACKOFF.at(-1));
  try { await env.DB.prepare(`UPDATE federation_outbox SET status=?,attempts=?,next_attempt_at=?,last_status=?,last_error=?,updated_at=?,delivered_at=? WHERE delivery_id=? AND status='SENDING'`).bind(delivered?'DELIVERED':terminal?'FAILED':'RETRY',attempts,next,statusCode,error,Date.now(),delivered?Date.now():null,row.delivery_id).run(); results.push({delivery_id:row.delivery_id,status:delivered?'DELIVERED':terminal?'FAILED':'RETRY',http_status:statusCode,attempts}); }
  catch { results.push({delivery_id:row.delivery_id,status:'result_persist_failed'}); }
 }
 return J({ok:true,processed:results.length,results},200);
}
export const onRequest=()=>J({error:'method'},405);
