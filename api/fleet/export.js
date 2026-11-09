import { db } from 'hatchable';
import { scope } from 'lib/audit.js';
import { VEH_COLS,maskName } from 'lib/rules.js';
export const access='user';export const methods=['GET'];
const csv=v=>{const s=String(v==null?'':v);return '"'+s.replace(/"/g,'""')+'"';};
export default async function(req,res){
 const sc=await scope(req),type=String(req.query.type||'vehicles');
 let rows=[],columns=[];
 if(type==='vehicles'){
  const result=await db.query(`SELECT ${VEH_COLS} FROM vehicles WHERE owner_id=$1 ORDER BY reg_no`,[sc.id]);
  rows=result.rows.map(v=>({...v,owner_name:maskName(v.owner_name),customer_phone:v.customer_phone?'••••'+String(v.customer_phone).slice(-4):null}));
  columns=['reg_no','make','model','variant','fuel','mfg_year','odometer','insurance_expiry','puc_expiry','rc_expiry','fitness_expiry','road_tax_expiry','permit_expiry','source','provider','retrieved_at','owner_name','customer_phone'];
 }else if(type==='expenses'){
  rows=(await db.query('SELECT v.reg_no,e.category,e.amount,e.occurred_on,e.litres,e.odometer,e.vendor,e.note FROM fleet_expenses e JOIN vehicles v ON v.id=e.vehicle_id WHERE e.owner_id=$1 ORDER BY e.occurred_on DESC',[sc.id])).rows;
  columns=['reg_no','category','amount','occurred_on','litres','odometer','vendor','note'];
 }else if(type==='policies'){
  rows=(await db.query('SELECT v.reg_no,p.insurer,p.policy_type,p.renewal_date,p.premium,p.status,p.agent_name FROM fleet_policies p JOIN vehicles v ON v.id=p.vehicle_id WHERE p.owner_id=$1 ORDER BY p.renewal_date',[sc.id])).rows;
  columns=['reg_no','insurer','policy_type','renewal_date','premium','status','agent_name'];
 }else if(type==='shipments'){
  rows=(await db.query(`SELECT tracking_number,cargo_name,cargo_type,cargo_weight_tons,cargo_volume_m3,origin,destination,sh.status,eta,started_at,delivered_at,v.reg_no,d.full_name AS driver_name
   FROM fleet_shipments sh LEFT JOIN vehicles v ON v.id=sh.vehicle_id LEFT JOIN fleet_drivers d ON d.id=sh.driver_id
   WHERE sh.owner_id=$1 ORDER BY sh.created_at DESC`,[sc.id])).rows;
  columns=['tracking_number','cargo_name','cargo_type','cargo_weight_tons','cargo_volume_m3','origin','destination','status','eta','started_at','delivered_at','reg_no','driver_name'];
 }else return res.status(400).json({error:'type must be vehicles, expenses, policies or shipments.'});
 const body=[columns.map(csv).join(','),...rows.map(r=>columns.map(k=>csv(r[k])).join(','))].join('\r\n');
 res.setHeader('Content-Type','text/csv; charset=utf-8');res.setHeader('Content-Disposition','attachment; filename="autointel-'+type+'-'+new Date().toISOString().slice(0,10)+'.csv"');res.setHeader('Cache-Control','no-store');
 return res.send('\uFEFF'+body);
}