import { db } from 'hatchable';
import { scope } from 'lib/audit.js';
export const access='user';export const methods=['POST'];
export default async function(req,res){
 const sc=await scope(req),b=req.body||{};
 const route=String(b.route||'').replace(/[^a-z0-9_-]/gi,'').slice(0,40);
 if(!route)return res.status(400).json({error:'Page route is required.'});
 const numeric=(v,max)=>{if(v==null||v==='')return null;const n=Number(v);return Number.isFinite(n)&&n>=0&&n<=max?Math.round(n):null;};
 const width=numeric(b.viewport_width,10000),height=numeric(b.viewport_height,10000);
 const load=numeric(b.load_ms,300000),dom=numeric(b.dom_interactive_ms,300000),lcp=numeric(b.lcp_ms,300000),interaction=numeric(b.interaction_ms,300000);
 const cls=b.cls==null?null:Number(b.cls);
 const safeCls=cls!=null&&Number.isFinite(cls)&&cls>=0&&cls<=20?Math.round(cls*10000)/10000:null;
 const network=['slow-2g','2g','3g','4g','wifi','unknown'].includes(b.network_type)?b.network_type:'unknown';
 const count=(await db.query("SELECT count(*)::int AS n FROM fleet_performance_events WHERE owner_id=$1 AND created_at>now()-interval '1 hour'",[sc.id])).rows[0].n;
 if(count>=120)return res.status(429).json({error:'Performance sampling rate exceeded.'});
 const trace=String(b.trace_id||'').replace(/[^a-z0-9-]/gi,'').slice(0,80)||crypto.randomUUID();
 const r=await db.query('INSERT INTO fleet_performance_events(owner_id,route,trace_id,load_ms,dom_interactive_ms,lcp_ms,cls,interaction_ms,viewport_width,viewport_height,network_type) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id,created_at',[sc.id,route,trace,load,dom,lcp,safeCls,interaction,width,height,network]);
 return res.status(201).json({id:r.rows[0].id,recorded:true});
}