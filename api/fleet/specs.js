import { db } from 'hatchable';
import { scope,canWrite,audit } from 'lib/audit.js';
export const access='user';export const methods=['GET','POST'];
const TYPES=['hatchback','sedan','SUV','two-wheeler','truck','van','bus'];
export default async function(req,res){
 const sc=await scope(req);
 if(req.method==='GET'){
  const rows=(await db.query('SELECT s.*,v.reg_no,v.make,v.model FROM fleet_vehicle_specs s JOIN vehicles v ON v.id=s.vehicle_id AND v.owner_id=s.owner_id WHERE s.owner_id=$1 ORDER BY v.reg_no',[sc.id])).rows;
  return res.json({specs:rows});
 }
 if(!canWrite(sc))return res.status(403).json({error:'Only admins and fleet managers can update truck specifications.'});
 const b=req.body||{},id=String(b.vehicle_id||'');
 const vehicle=(await db.query('SELECT id FROM vehicles WHERE id=$1 AND owner_id=$2',[id,sc.id])).rows[0];
 if(!vehicle)return res.status(404).json({error:'Vehicle not found in this workspace.'});
 const type=TYPES.includes(b.vehicle_type)?b.vehicle_type:'truck';
 const capacity=b.capacity_tons===''||b.capacity_tons==null?null:Number(b.capacity_tons);
 const efficiency=b.average_efficiency_kmpl===''||b.average_efficiency_kmpl==null?null:Number(b.average_efficiency_kmpl);
 const left=b.left_load_pct===''||b.left_load_pct==null?null:Number(b.left_load_pct);
 const right=b.right_load_pct===''||b.right_load_pct==null?null:Number(b.right_load_pct);
 for(const [key,val,max] of [['capacity',capacity,10000],['efficiency',efficiency,1000],['left load',left,100],['right load',right,100]])if(val!==null&&(!Number.isFinite(val)||val<0||val>max))return res.status(400).json({error:'Invalid '+key+'.'});
 const r=await db.query(`INSERT INTO fleet_vehicle_specs(vehicle_id,owner_id,vehicle_type,truck_id,dock_label,trailer_id,container_id,capacity_tons,average_efficiency_kmpl,left_load_pct,right_load_pct,updated_at)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,now())
 ON CONFLICT(vehicle_id) DO UPDATE SET vehicle_type=EXCLUDED.vehicle_type,truck_id=EXCLUDED.truck_id,dock_label=EXCLUDED.dock_label,trailer_id=EXCLUDED.trailer_id,container_id=EXCLUDED.container_id,capacity_tons=EXCLUDED.capacity_tons,average_efficiency_kmpl=EXCLUDED.average_efficiency_kmpl,left_load_pct=EXCLUDED.left_load_pct,right_load_pct=EXCLUDED.right_load_pct,updated_at=now()
 RETURNING *`,[id,sc.id,type,String(b.truck_id||'').slice(0,40)||null,String(b.dock_label||'').slice(0,50)||null,String(b.trailer_id||'').slice(0,50)||null,String(b.container_id||'').slice(0,60)||null,capacity,efficiency,left,right]);
 await audit(req,'fleet.vehicle_specs.update','vehicle',id);
 return res.json(r.rows[0]);
}