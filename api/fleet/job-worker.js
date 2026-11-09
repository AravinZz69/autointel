import { db } from 'hatchable';
import { loadRules } from 'lib/settings.js';

export const access='scheduler';
export const schedule='0 * * * *';

async function syncTasks(owner){
 const cfg=await loadRules(owner);
 const required=Array.isArray(cfg.required_documents)?cfg.required_documents:['insurance','puc','rc','fitness','road_tax','permit'];
 const days=Math.max(1,Math.min(180,Number(cfg.due_soon_days)||30));
 const [expiry,challans,inspections,orders]=await Promise.all([
  db.query(`INSERT INTO fleet_tasks(owner_id,vehicle_id,title,category,priority,due_date,source_key)
   SELECT v.owner_id,v.id,d.label||' expiry · '||v.reg_no,'compliance',
     CASE WHEN d.due_date<current_date OR d.due_date<=current_date+7 THEN 'high' ELSE 'medium' END,
     d.due_date,'expiry:'||v.id||':'||d.doc_key||':'||d.due_date::text
   FROM vehicles v
   CROSS JOIN LATERAL (VALUES
    ('insurance','Insurance',v.insurance_expiry),
    ('puc','PUC',v.puc_expiry),
    ('rc','RC',v.rc_expiry),
    ('fitness','Fitness',v.fitness_expiry),
    ('road_tax','Road tax',v.road_tax_expiry),
    ('permit','Permit',v.permit_expiry)
   ) AS d(doc_key,label,due_date)
   WHERE v.owner_id=$1 AND d.doc_key=ANY($2::text[]) AND d.due_date IS NOT NULL AND d.due_date<=current_date+$3::int
   ON CONFLICT(owner_id,source_key) DO NOTHING RETURNING id`,[owner,required,days]),
  db.query(`INSERT INTO fleet_tasks(owner_id,vehicle_id,title,category,priority,due_date,source_key)
   SELECT c.owner_id,c.vehicle_id,'Review challan '||COALESCE(c.ref,'')||' · '||v.reg_no,'challan','medium',c.issued_on,'challan:'||c.id
   FROM challans c JOIN vehicles v ON v.id=c.vehicle_id AND v.owner_id=c.owner_id
   WHERE c.owner_id=$1 AND c.status='pending'
   ON CONFLICT(owner_id,source_key) DO NOTHING RETURNING id`,[owner]),
  db.query(`INSERT INTO fleet_tasks(owner_id,vehicle_id,title,category,priority,source_key)
   SELECT i.owner_id,i.vehicle_id,'Resolve failed inspection · '||v.reg_no,'inspection','high','inspection:'||i.id
   FROM fleet_inspections i JOIN vehicles v ON v.id=i.vehicle_id AND v.owner_id=i.owner_id
   WHERE i.owner_id=$1 AND i.result='fail'
   ON CONFLICT(owner_id,source_key) DO NOTHING RETURNING id`,[owner]),
  db.query(`INSERT INTO fleet_tasks(owner_id,vehicle_id,title,category,priority,due_date,source_key)
   SELECT w.owner_id,w.vehicle_id,'Follow up work order: '||w.title,'maintenance','high',w.due_date,'workorder:'||w.id
   FROM fleet_work_orders w
   WHERE w.owner_id=$1 AND w.status IN ('open','in_progress') AND w.due_date<=current_date
   ON CONFLICT(owner_id,source_key) DO NOTHING RETURNING id`,[owner])
 ]);
 return {created:expiry.rows.length+challans.rows.length+inspections.rows.length+orders.rows.length,by_source:{expiry:expiry.rows.length,challans:challans.rows.length,inspections:inspections.rows.length,work_orders:orders.rows.length}};
}

export default async function(req,res){
 await db.query("UPDATE fleet_background_jobs SET status='queued',locked_at=NULL,available_at=now(),updated_at=now() WHERE status='running' AND locked_at<now()-interval '10 minutes'");
 const picked=(await db.query(`WITH picked AS (
   SELECT id FROM fleet_background_jobs
   WHERE status='queued' AND available_at<=now()
   ORDER BY created_at
   FOR UPDATE SKIP LOCKED
   LIMIT 4
  )
  UPDATE fleet_background_jobs j SET status='running',locked_at=now(),attempts=attempts+1,updated_at=now()
  FROM picked WHERE j.id=picked.id
  RETURNING j.id,j.owner_id,j.job_type,j.payload,j.attempts`)).rows;
 let completed=0,failed=0,created=0;
 for(const job of picked){
  try{
   let result;
   if(job.job_type==='tasks_sync')result=await syncTasks(job.owner_id);
   else throw new Error('Unsupported background job type: '+job.job_type);
   created+=Number(result.created||0);
   await db.query("UPDATE fleet_background_jobs SET status='completed',result=$2::jsonb,completed_at=now(),locked_at=NULL,last_error=NULL,updated_at=now() WHERE id=$1",[job.id,JSON.stringify(result)]);
   completed++;
  }catch(error){
   const message=String(error&&error.message||error).slice(0,700);
   const terminal=Number(job.attempts)>=4;
   await db.query("UPDATE fleet_background_jobs SET status=$2,available_at=now()+interval '1 minute',locked_at=NULL,last_error=$3,updated_at=now() WHERE id=$1",[job.id,terminal?'failed':'queued',message]);
   failed++;
  }
 }
 return res.json({claimed:picked.length,completed,failed,tasks_created:created});
}