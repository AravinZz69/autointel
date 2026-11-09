import { db } from 'hatchable';
import { scope } from 'lib/audit.js';
export const access='user';export const methods=['GET'];
export default async function(req,res){
 await scope(req);
 const aggregates=(await db.query(`SELECT provider,count(*)::int AS requests,count(*) FILTER(WHERE ok)::int AS successful,max(created_at) AS last_retrieved,avg(latency_ms)::int AS avg_latency_ms FROM provider_logs GROUP BY provider ORDER BY provider`)).rows;
 const logs=(await db.query('SELECT provider,ok,latency_ms,created_at FROM provider_logs ORDER BY id DESC LIMIT 12')).rows;
 const providers=aggregates.map(x=>({name:x.provider,mode:'synthetic simulation',status:'simulation',last_retrieved:x.last_retrieved,requests:x.requests,successful:x.successful,avg_latency_ms:x.avg_latency_ms,credentials_required:true}));
 res.json({configured_authorised_providers:0,providers,logs,notice:'Current provider-a/provider-b adapters are deterministic synthetic simulations. Configure an authorised provider before treating any registration response as official.'});
}