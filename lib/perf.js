export function startTrace(req, route) {
 const headers=req&&req.headers||{};
 const supplied=String(headers['x-request-id']||headers['x-correlation-id']||'').replace(/[^a-z0-9-]/gi,'').slice(0,80);
 const traceId=supplied||(typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():'ai-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8));
 const started=Date.now();
 let finished=false;
 return {
  traceId,
  finish(extra={}) {
   if(finished)return;finished=true;
   const duration=Date.now()-started;
   console.info(JSON.stringify({event:'autointel.request_trace',trace_id:traceId,route,duration_ms:duration,...extra}));
  }
 };
}