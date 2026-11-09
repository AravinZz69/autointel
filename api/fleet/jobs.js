import { db } from 'hatchable';
import { scope } from 'lib/audit.js';
export const access='user';export const methods=['GET'];
export default async function(req,res){
 const sc=await scope(req);
 const rows=(await db.query('SELECT id,job_type,status,attempts,result,last_error,created_at,completed_at FROM fleet_background_jobs WHERE owner_id=$1 ORDER BY created_at DESC LIMIT 20',[sc.id])).rows;
 return res.json({jobs:rows,source:'database_queue'});
}