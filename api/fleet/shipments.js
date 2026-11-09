import { db } from 'hatchable';
import { scope,canWrite,audit } from 'lib/audit.js';
import { startTrace } from 'lib/perf.js';
export const access='user';export const methods=['GET','POST','PUT'];
const validCoord=(v,min,max)=>v==null||v===''?null:(Number.isFinite(Number(v))&&Number(v)>=min&&Number(v)<=max?Number(v):NaN);
const dateOrNull=v=>v?new Date(v):null;
export default async function(req,res){
 const sc=await scope(req);
 if(req.method==='GET'){
  const trace=startTrace(req,'fleet.shipments.list');
  const paged=req.query.page==='1'||!!req.query.cursor_time||!!req.query.cursor_id;
  const limit=Math.min(100,Math.max(1,Number.parseInt(req.query.limit,10)||50));
  const cursorTime=req.query.cursor_time||null,cursorId=req.query.cursor_id||null;
  if((cursorTime&&!/^\d{4}-\d{2}-\d{2}T/.test(cursorTime))||(cursorId&&!/^[0-9a-f-]{36}$/i.test(cursorId))||(!!cursorTime!==!!cursorId))return res.status(400).json({error:'Invalid shipment cursor.'});
  const size=paged?limit+1:300;
  const rows=(await db.query(`SELECT sh.*,
    v.reg_no,v.make,v.model,d.full_name AS driver_name,
    ev.event_type AS latest_event_type,ev.location AS latest_location,ev.detail AS latest_event_detail,ev.occurred_at AS latest_event_at,ev.latitude AS latest_latitude,ev.longitude AS latest_longitude,
    (SELECT json_agg(row_to_json(x)) FROM (SELECT event_type,status,location,detail,latitude,longitude,occurred_at FROM fleet_shipment_events WHERE shipment_id=sh.id AND owner_id=sh.owner_id ORDER BY occurred_at DESC LIMIT 15) x) AS events
   FROM fleet_shipments sh
   LEFT JOIN vehicles v ON v.id=sh.vehicle_id AND v.owner_id=sh.owner_id
   LEFT JOIN fleet_drivers d ON d.id=sh.driver_id AND d.owner_id=sh.owner_id
   LEFT JOIN LATERAL (SELECT event_type,location,detail,occurred_at,latitude,longitude FROM fleet_shipment_events WHERE shipment_id=sh.id AND owner_id=sh.owner_id ORDER BY occurred_at DESC LIMIT 1) ev ON true
   WHERE sh.owner_id=$1 AND (NOT $2::boolean OR (sh.created_at,sh.id)<($3::timestamptz,$4::uuid))
   ORDER BY sh.created_at DESC,sh.id DESC LIMIT $5`,[sc.id,paged,cursorTime,cursorId,size])).rows;
  if(paged){
   const hasMore=rows.length>limit,pageRows=rows.slice(0,limit),last=pageRows[pageRows.length-1];
   trace.finish({shipment_count:pageRows.length,paged:true,has_more:hasMore});
   return res.json({shipments:pageRows,has_more:hasMore,next_cursor:hasMore&&last?{created_at:last.created_at,id:last.id}:null,source:'database'});
  }
  trace.finish({shipment_count:rows.length,paged:false});
  return res.json({shipments:rows,source:'database'});
 }
 if(!canWrite(sc))return res.status(403).json({error:'Only admins and fleet managers can manage shipments.'});
 const b=req.body||{};
 if(req.method==='POST'){
  const tracking=String(b.tracking_number||'').trim().toUpperCase().slice(0,60);
  const origin=String(b.origin||'').trim().slice(0,160),destination=String(b.destination||'').trim().slice(0,160);
  if(tracking.length<3||origin.length<2||destination.length<2)return res.status(400).json({error:'Tracking number, origin and destination are required.'});
  const weight=b.cargo_weight_tons==null||b.cargo_weight_tons===''?null:Number(b.cargo_weight_tons);
  const volume=b.cargo_volume_m3==null||b.cargo_volume_m3===''?null:Number(b.cargo_volume_m3);
  if(weight!==null&&(!Number.isFinite(weight)||weight<0||weight>100000))return res.status(400).json({error:'Invalid cargo weight.'});
  if(volume!==null&&(!Number.isFinite(volume)||volume<0||volume>1000000))return res.status(400).json({error:'Invalid cargo volume.'});
  for(const k of ['vehicle_id','driver_id'])if(b[k]){
   const table=k==='vehicle_id'?'vehicles':'fleet_drivers';
   const ok=(await db.query('SELECT id FROM '+table+' WHERE id=$1 AND owner_id=$2',[b[k],sc.id])).rows[0];
   if(!ok)return res.status(400).json({error:'Selected '+(k==='vehicle_id'?'vehicle':'driver')+' is not in this workspace.'});
  }
  const coords=['origin_latitude','origin_longitude','destination_latitude','destination_longitude'];
  const bounds=[[ -90,90],[-180,180],[-90,90],[-180,180]];
  const parsed=coords.map((k,i)=>validCoord(b[k],...bounds[i]));
  if(parsed.some(x=>Number.isNaN(x)))return res.status(400).json({error:'Invalid route coordinates.'});
  const status=['pending','in_transit','delivered','delayed','cancelled'].includes(b.status)?b.status:'pending';
  const r=await db.query(`INSERT INTO fleet_shipments(owner_id,tracking_number,vehicle_id,driver_id,cargo_name,cargo_type,cargo_weight_tons,cargo_volume_m3,origin,destination,origin_latitude,origin_longitude,destination_latitude,destination_longitude,status,dock_label,started_at,eta,notes)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,CASE WHEN $15='in_transit' THEN now() ELSE NULL END,$17,$18)
   RETURNING id,tracking_number,status,created_at`,[sc.id,tracking,b.vehicle_id||null,b.driver_id||null,String(b.cargo_name||'').slice(0,120)||null,String(b.cargo_type||'').slice(0,80)||null,weight,volume,origin,destination,...parsed,status,String(b.dock_label||'').slice(0,60)||null,b.eta?b.eta:null,String(b.notes||'').slice(0,1000)]);
  await db.query('INSERT INTO fleet_shipment_events(owner_id,shipment_id,event_type,status,location,detail,latitude,longitude) VALUES($1,$2,\'created\',$3,$4,$5,$6,$7)',[sc.id,r.rows[0].id,status,origin,'Shipment record created',parsed[0],parsed[1]]);
  await audit(req,'fleet.shipment.create','shipment',r.rows[0].id);
  return res.status(201).json(r.rows[0]);
 }
 const id=String(b.id||'');if(!/^[0-9a-f-]{36}$/i.test(id))return res.status(400).json({error:'Invalid shipment id.'});
 const before=(await db.query('SELECT * FROM fleet_shipments WHERE id=$1 AND owner_id=$2',[id,sc.id])).rows[0];
 if(!before)return res.status(404).json({error:'Shipment not found.'});
 if(b.action==='event'){
  const loc=String(b.location||'').slice(0,160),detail=String(b.detail||'').slice(0,500);
  const lat=validCoord(b.latitude,-90,90),lon=validCoord(b.longitude,-180,180);
  if(Number.isNaN(lat)||Number.isNaN(lon))return res.status(400).json({error:'Invalid event coordinates.'});
  const r=await db.query('INSERT INTO fleet_shipment_events(owner_id,shipment_id,event_type,status,location,detail,latitude,longitude) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,occurred_at',[sc.id,id,String(b.event_type||'update').slice(0,40),before.status,loc||null,detail||null,lat,lon]);
  return res.status(201).json(r.rows[0]);
 }
 const status=String(b.status||before.status);
 if(!['pending','in_transit','delivered','delayed','cancelled'].includes(status))return res.status(400).json({error:'Invalid shipment status.'});
 const vehicleId=b.vehicle_id===undefined?before.vehicle_id:b.vehicle_id;
 const driverId=b.driver_id===undefined?before.driver_id:b.driver_id;
 for(const [table,val,label] of [['vehicles',vehicleId,'vehicle'],['fleet_drivers',driverId,'driver']]){
  if(val){const ok=(await db.query('SELECT id FROM '+table+' WHERE id=$1 AND owner_id=$2',[val,sc.id])).rows[0];if(!ok)return res.status(400).json({error:'Selected '+label+' is not in this workspace.'});}
 }
 const r=await db.query(`UPDATE fleet_shipments SET status=$3,vehicle_id=$4,driver_id=$5,dock_label=COALESCE($6,dock_label),eta=COALESCE($7,eta),
 started_at=CASE WHEN $3='in_transit' THEN COALESCE(started_at,now()) ELSE started_at END,
 delivered_at=CASE WHEN $3='delivered' THEN COALESCE(delivered_at,now()) WHEN $3='cancelled' THEN delivered_at ELSE NULL END,
 updated_at=now() WHERE id=$1 AND owner_id=$2 RETURNING id,status,vehicle_id,driver_id,eta,delivered_at`,[id,sc.id,status,vehicleId,driverId,b.dock_label?String(b.dock_label).slice(0,60):null,b.eta||null]);
 await db.query('INSERT INTO fleet_shipment_events(owner_id,shipment_id,event_type,status,location,detail) VALUES($1,$2,\'status_change\',$3,$4,$5)',[sc.id,id,status,String(b.location||'').slice(0,160)||null,String(b.detail||'Status updated').slice(0,500)]);
 await audit(req,'fleet.shipment.update','shipment',id,{status});
 return res.json(r.rows[0]);
}