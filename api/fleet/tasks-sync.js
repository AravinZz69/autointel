import { db } from 'hatchable';
import { scope,canWrite,audit } from 'lib/audit.js';
import { VEH_COLS,evaluate } from 'lib/rules.js';
import { loadRules } from 'lib/settings.js';
export const access='user';export const methods=['POST'];
export default async function(req,res){
 const sc=await scope(req);
 if(!canWrite(sc))return res.status(403).json({error:'Only admins and fleet managers can generate action tasks.'});
 const cfg=await loadRules(sc.id);
 const rows=(await db.query(`SELECT ${VEH_COLS} FROM vehicles WHERE owner_id=$1 LIMIT 1000`,[sc.id])).rows;
 let made=0;
 for(const v of rows){
  const h=evaluate(v,cfg);
  for(const item of h.items){
   if(item.days!==null&&item.days<=60){
    const key='expiry:'+v.id+':'+item.key+':'+item.date;
    const r=await db.query("INSERT INTO fleet_tasks(owner_id,vehicle_id,title,category,priority,due_date,source_key) VALUES($1,$2,$3,'compliance',$4,$5,$6) ON CONFLICT(owner_id,source_key) DO NOTHING RETURNING id",[sc.id,v.id,item.label+' expiry · '+v.reg_no,item.days<0?'high':item.days<=7?'high':'medium',item.date,key]);made+=r.rows.length;
   }
  }
 }
 const challans=(await db.query("SELECT c.id,c.vehicle_id,c.ref,c.issued_on,v.reg_no FROM challans c JOIN vehicles v ON v.id=c.vehicle_id WHERE c.owner_id=$1 AND c.status='pending' LIMIT 500",[sc.id])).rows;
 for(const c of challans){const r=await db.query("INSERT INTO fleet_tasks(owner_id,vehicle_id,title,category,priority,due_date,source_key) VALUES($1,$2,$3,'challan','medium',$4,$5) ON CONFLICT(owner_id,source_key) DO NOTHING RETURNING id",[sc.id,c.vehicle_id,'Review challan '+(c.ref||'')+' · '+c.reg_no,c.issued_on,'challan:'+c.id]);made+=r.rows.length;}
 const failures=(await db.query("SELECT i.id,i.vehicle_id,v.reg_no FROM fleet_inspections i JOIN vehicles v ON v.id=i.vehicle_id WHERE i.owner_id=$1 AND i.result='fail' LIMIT 200",[sc.id])).rows;
 for(const f of failures){const r=await db.query("INSERT INTO fleet_tasks(owner_id,vehicle_id,title,category,priority,source_key) VALUES($1,$2,$3,'inspection','high',$4) ON CONFLICT(owner_id,source_key) DO NOTHING RETURNING id",[sc.id,f.vehicle_id,'Resolve failed inspection · '+f.reg_no,'inspection:'+f.id]);made+=r.rows.length;}
 const due=(await db.query("SELECT id,vehicle_id,title,due_date FROM fleet_work_orders WHERE owner_id=$1 AND status IN ('open','in_progress') AND due_date<=current_date LIMIT 300",[sc.id])).rows;
 for(const w of due){const r=await db.query("INSERT INTO fleet_tasks(owner_id,vehicle_id,title,category,priority,due_date,source_key) VALUES($1,$2,$3,'maintenance','high',$4,$5) ON CONFLICT(owner_id,source_key) DO NOTHING RETURNING id",[sc.id,w.vehicle_id,'Follow up work order: '+w.title,w.due_date,'workorder:'+w.id]);made+=r.rows.length;}
 await audit(req,'fleet.tasks.sync','task',null,{created:made,vehicles:rows.length});
 return res.json({created:made,vehicles_scanned:rows.length});
}