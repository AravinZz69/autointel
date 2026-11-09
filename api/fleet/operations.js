import { db } from 'hatchable';
import { scope,canWrite,canDriverWrite,audit } from 'lib/audit.js';
export const access='user';export const methods=['GET','POST','PUT'];
const DATE=/^\d{4}-\d{2}-\d{2}$/;
export default async function(req,res){
 const sc=await scope(req);
 const vehicle=async id=>(await db.query('SELECT id FROM vehicles WHERE id=$1 AND owner_id=$2',[id,sc.id])).rows[0];
 if(req.method==='GET'){
  const [drivers,orders,inspections,expenses,incidents,tasks,telemetry,assignments,policies]=await Promise.all([
   db.query("SELECT id,full_name,email,CASE WHEN $2 IN ('admin','fleet_manager') THEN phone ELSE NULL END AS phone_authorized,CASE WHEN phone IS NULL THEN NULL ELSE '••••'||right(phone,4) END AS phone_masked,CASE WHEN licence_number IS NULL THEN NULL ELSE '••••'||right(licence_number,4) END AS licence_masked,licence_expiry,status,created_at FROM fleet_drivers WHERE owner_id=$1 ORDER BY full_name",[sc.id,sc.role]),
   db.query('SELECT id,vehicle_id,title,category,status,vendor,cost,downtime_hours,due_date,opened_at,completed_at,notes FROM fleet_work_orders WHERE owner_id=$1 ORDER BY opened_at DESC LIMIT 100',[sc.id]),
   db.query('SELECT id,vehicle_id,driver_id,template,vehicle_type,result,items,photos,notes,inspected_at FROM fleet_inspections WHERE owner_id=$1 ORDER BY inspected_at DESC LIMIT 100',[sc.id]),
   db.query('SELECT id,vehicle_id,category,amount,occurred_on,litres,odometer,vendor,note FROM fleet_expenses WHERE owner_id=$1 ORDER BY occurred_on DESC LIMIT 200',[sc.id]),
   db.query('SELECT id,vehicle_id,driver_id,incident_date,kind,severity,status,description,photos,claim_reference FROM fleet_incidents WHERE owner_id=$1 ORDER BY incident_date DESC LIMIT 100',[sc.id]),
   db.query("SELECT id,vehicle_id,title,category,priority,status,assignee,due_date,source_key,created_at,completed_at FROM fleet_tasks WHERE owner_id=$1 ORDER BY due_date NULLS LAST,created_at DESC LIMIT 200",[sc.id]),
   db.query('SELECT id,vehicle_id,event_at,odometer,event_type,severity,payload FROM fleet_telemetry WHERE owner_id=$1 ORDER BY event_at DESC LIMIT 100',[sc.id]),
   db.query('SELECT id,vehicle_id,driver_id,assigned_at,unassigned_at FROM fleet_assignments WHERE owner_id=$1 ORDER BY assigned_at DESC LIMIT 100',[sc.id]),
   db.query('SELECT id,vehicle_id,insurer,policy_number,policy_type,start_date,renewal_date,premium,agent_name,agent_email,status,created_at FROM fleet_policies WHERE owner_id=$1 ORDER BY renewal_date LIMIT 100',[sc.id])
  ]);
  return res.json({drivers:drivers.rows,work_orders:orders.rows,inspections:inspections.rows,expenses:expenses.rows,incidents:incidents.rows,tasks:tasks.rows,telemetry:telemetry.rows,assignments:assignments.rows,policies:policies.rows,role:sc.role});
 }
 const b=req.body||{},type=String(b.type||'');
 if(req.method==='POST'){
  if(type==='inspection'&&!canDriverWrite(sc))return res.status(403).json({error:'Role cannot submit inspections.'});
  if(!['inspection'].includes(type)&&!canWrite(sc))return res.status(403).json({error:'Only admins and fleet managers can create this record.'});
  if(type==='assignment'){
   if(!(await vehicle(b.vehicle_id)))return res.status(404).json({error:'Vehicle not found.'});
   const d=(await db.query("SELECT id FROM fleet_drivers WHERE id=$1 AND owner_id=$2 AND status='active'",[b.driver_id,sc.id])).rows[0];
   if(!d)return res.status(404).json({error:'Active driver not found.'});
   await db.query('UPDATE fleet_assignments SET unassigned_at=now() WHERE vehicle_id=$1 AND owner_id=$2 AND unassigned_at IS NULL',[b.vehicle_id,sc.id]);
   const r=await db.query('INSERT INTO fleet_assignments(owner_id,vehicle_id,driver_id,note) VALUES($1,$2,$3,$4) RETURNING id,vehicle_id,driver_id,assigned_at',[sc.id,b.vehicle_id,b.driver_id,String(b.note||'').slice(0,300)]);
   await audit(req,'fleet.driver.assign','vehicle',b.vehicle_id);return res.status(201).json(r.rows[0]);
  }
  if(type==='policy'){
   if(!(await vehicle(b.vehicle_id)))return res.status(404).json({error:'Vehicle not found.'});
   if(!DATE.test(b.renewal_date||''))return res.status(400).json({error:'Policy renewal date is required.'});
   const premium=Number(b.premium||0);if(!Number.isFinite(premium)||premium<0)return res.status(400).json({error:'Invalid premium.'});
   const r=await db.query('INSERT INTO fleet_policies(owner_id,vehicle_id,insurer,policy_number,policy_type,start_date,renewal_date,premium,agent_name,agent_email) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id,vehicle_id,insurer,policy_number,policy_type,renewal_date,premium,status',[sc.id,b.vehicle_id,String(b.insurer||'').trim().slice(0,120),String(b.policy_number||'').slice(0,100)||null,String(b.policy_type||'comprehensive').slice(0,40),DATE.test(b.start_date||'')?b.start_date:null,b.renewal_date,premium,String(b.agent_name||'').slice(0,120)||null,String(b.agent_email||'').slice(0,254)||null]);
   await audit(req,'fleet.policy.create','policy',r.rows[0].id);return res.status(201).json(r.rows[0]);
  }
  if(type==='driver'){
   const name=String(b.full_name||'').trim().slice(0,120);if(name.length<2)return res.status(400).json({error:'Driver name is required.'});
   const r=await db.query('INSERT INTO fleet_drivers(owner_id,full_name,email,phone,licence_number,licence_expiry,notes) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,full_name,email,licence_expiry,status',[sc.id,name,String(b.email||'').slice(0,254)||null,String(b.phone||'').slice(0,24)||null,String(b.licence_number||'').slice(0,50)||null,DATE.test(b.licence_expiry||'')?b.licence_expiry:null,String(b.notes||'').slice(0,500)]);
   await audit(req,'fleet.driver.create','driver',r.rows[0].id);return res.status(201).json(r.rows[0]);
  }
  if(type==='inspection'){
   if(!(await vehicle(b.vehicle_id)))return res.status(404).json({error:'Vehicle not found.'});
   const result=['pass','fail','pending'].includes(b.result)?b.result:'pending';
   const items=Array.isArray(b.items)?b.items.slice(0,80):[];
   const r=await db.query('INSERT INTO fleet_inspections(owner_id,vehicle_id,driver_id,template,vehicle_type,result,items,photos,notes) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9) RETURNING id,result,inspected_at',[sc.id,b.vehicle_id,b.driver_id||null,String(b.template||'periodic').slice(0,40),String(b.vehicle_type||'car').slice(0,30),result,JSON.stringify(items),JSON.stringify(Array.isArray(b.photos)?b.photos.slice(0,10):[]),String(b.notes||'').slice(0,1000)]);
   await audit(req,'fleet.inspection.create','inspection',r.rows[0].id);return res.status(201).json(r.rows[0]);
  }
  if(type==='work_order'){
   if(!(await vehicle(b.vehicle_id)))return res.status(404).json({error:'Vehicle not found.'});
   const cost=Number(b.cost||0);if(!Number.isFinite(cost)||cost<0||cost>100000000)return res.status(400).json({error:'Invalid cost.'});
   const r=await db.query('INSERT INTO fleet_work_orders(owner_id,vehicle_id,title,category,vendor,cost,downtime_hours,due_date,notes) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id,status',[sc.id,b.vehicle_id,String(b.title||'').trim().slice(0,160),String(b.category||'general').slice(0,60),String(b.vendor||'').slice(0,120)||null,cost,Math.max(0,Number(b.downtime_hours||0)),DATE.test(b.due_date||'')?b.due_date:null,String(b.notes||'').slice(0,1000)]);
   await audit(req,'fleet.work_order.create','work_order',r.rows[0].id);return res.status(201).json(r.rows[0]);
  }
  if(type==='expense'){
   if(!(await vehicle(b.vehicle_id)))return res.status(404).json({error:'Vehicle not found.'});
   const amount=Number(b.amount);if(!Number.isFinite(amount)||amount<0||amount>100000000||!DATE.test(b.occurred_on||''))return res.status(400).json({error:'Valid amount and date required.'});
   const r=await db.query('INSERT INTO fleet_expenses(owner_id,vehicle_id,category,amount,occurred_on,litres,odometer,vendor,note) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',[sc.id,b.vehicle_id,String(b.category||'other').slice(0,40),amount,b.occurred_on,b.litres==null?null:Number(b.litres),b.odometer==null?null:Number(b.odometer),String(b.vendor||'').slice(0,120)||null,String(b.note||'').slice(0,500)]);
   await audit(req,'fleet.expense.create','expense',r.rows[0].id);return res.status(201).json(r.rows[0]);
  }
  if(type==='incident'){
   if(!(await vehicle(b.vehicle_id)))return res.status(404).json({error:'Vehicle not found.'});
   if(!DATE.test(b.incident_date||''))return res.status(400).json({error:'Incident date is required.'});
   const r=await db.query('INSERT INTO fleet_incidents(owner_id,vehicle_id,driver_id,incident_date,kind,severity,description,claim_reference,photos) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb) RETURNING id,status',[sc.id,b.vehicle_id,b.driver_id||null,b.incident_date,String(b.kind||'incident').slice(0,50),['low','medium','high','critical'].includes(b.severity)?b.severity:'medium',String(b.description||'').slice(0,2000),String(b.claim_reference||'').slice(0,100)||null,JSON.stringify(Array.isArray(b.photos)?b.photos.slice(0,10):[])]);
   await audit(req,'fleet.incident.create','incident',r.rows[0].id);return res.status(201).json(r.rows[0]);
  }
  if(type==='telematics'){
   if(!(await vehicle(b.vehicle_id)))return res.status(404).json({error:'Vehicle not found.'});
   const odo=b.odometer==null?null:Number(b.odometer),lat=b.latitude==null?null:Number(b.latitude),lon=b.longitude==null?null:Number(b.longitude);
   if(odo!==null&&(!Number.isFinite(odo)||odo<0||odo>2000000))return res.status(400).json({error:'Invalid odometer.'});
   if(lat!==null&&(!Number.isFinite(lat)||lat<-90||lat>90)||lon!==null&&(!Number.isFinite(lon)||lon<-180||lon>180))return res.status(400).json({error:'Invalid coordinates.'});
   const r=await db.query('INSERT INTO fleet_telemetry(owner_id,vehicle_id,odometer,latitude,longitude,event_type,severity,payload) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb) RETURNING id,event_at',[sc.id,b.vehicle_id,odo,lat,lon,String(b.event_type||'position').slice(0,50),String(b.severity||'info').slice(0,20),JSON.stringify(b.payload||{})]);
   if(odo!==null){const old=(await db.query('SELECT odometer FROM vehicles WHERE id=$1',[b.vehicle_id])).rows[0];if(old.odometer!==null&&odo<Number(old.odometer))await db.query("INSERT INTO fleet_tasks(owner_id,vehicle_id,title,category,priority,source_key) VALUES($1,$2,'Review possible odometer rollback','telematics','high',$3) ON CONFLICT(owner_id,source_key) DO NOTHING",[sc.id,b.vehicle_id,'odo-rollback:'+b.vehicle_id]);else await db.query('UPDATE vehicles SET odometer=GREATEST(COALESCE(odometer,0),$2),updated_at=now() WHERE id=$1',[b.vehicle_id,odo]);}
   await audit(req,'fleet.telemetry.ingest','vehicle',b.vehicle_id);return res.status(201).json({id:r.rows[0].id,event_at:r.rows[0].event_at,optional_input:true});
  }
  return res.status(400).json({error:'Unsupported fleet record type.'});
 }
 if(!canWrite(sc))return res.status(403).json({error:'Only admins and fleet managers can update operational records.'});
 const id=String(b.id||'');if(!/^[0-9a-f-]{36}$/i.test(id))return res.status(400).json({error:'Invalid record id.'});
 if(type==='work_order'){
  if(!['open','in_progress','done'].includes(b.status))return res.status(400).json({error:'Invalid work order status.'});
  const r=await db.query('UPDATE fleet_work_orders SET status=$3,completed_at=CASE WHEN $3=\'done\' THEN now() ELSE NULL END WHERE id=$1 AND owner_id=$2 RETURNING id,status',[id,sc.id,b.status]);
  if(!r.rows.length)return res.status(404).json({error:'Work order not found.'});return res.json(r.rows[0]);
 }
 if(type==='task'){
  if(!['open','in_progress','done','snoozed'].includes(b.status))return res.status(400).json({error:'Invalid task status.'});
  const r=await db.query('UPDATE fleet_tasks SET status=$3,completed_at=CASE WHEN $3=\'done\' THEN now() ELSE NULL END WHERE id=$1 AND owner_id=$2 RETURNING id,status',[id,sc.id,b.status]);
  if(!r.rows.length)return res.status(404).json({error:'Task not found.'});return res.json(r.rows[0]);
 }
 if(type==='incident'){
  if(!['open','investigating','claimed','closed'].includes(b.status))return res.status(400).json({error:'Invalid incident status.'});
  const r=await db.query('UPDATE fleet_incidents SET status=$3 WHERE id=$1 AND owner_id=$2 RETURNING id,status',[id,sc.id,b.status]);
  if(!r.rows.length)return res.status(404).json({error:'Incident not found.'});return res.json(r.rows[0]);
 }
 return res.status(400).json({error:'Unsupported fleet update type.'});
}