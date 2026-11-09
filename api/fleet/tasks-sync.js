import { db } from 'hatchable';
import { scope,canWrite,audit } from 'lib/audit.js';
export const access='user';export const methods=['POST'];
export default async function(req,res){
 const sc=await scope(req);
 if(!canWrite(sc))return res.status(403).json({error:'Only admins and fleet managers can queue task generation.'});
 const r=await db.query("INSERT INTO fleet_background_jobs(owner_id,job_type,payload,status) VALUES($1,'tasks_sync','{}'::jsonb,'queued') RETURNING id,status,created_at",[sc.id]);
 await audit(req,'fleet.tasks.queued','background_job',r.rows[0].id);
 return res.status(202).json({job:r.rows[0],status:'queued',message:'Task generation has been queued and will run in the background.'});
}