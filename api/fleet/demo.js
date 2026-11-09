import { db } from 'hatchable';
import { scope,canWrite,audit } from 'lib/audit.js';
export const access='user';export const methods=['POST'];
export default async function(req,res){
 const sc=await scope(req);if(!canWrite(sc))return res.status(403).json({error:'Only admins and fleet managers can load demo data.'});
 const base=(await db.query(`INSERT INTO vehicles(owner_id,reg_no,make,model,variant,fuel,color,mfg_year,odometer,insurance_provider,insurance_expiry,puc_expiry,rc_expiry,fitness_expiry,road_tax_expiry,reg_date,source,verified,blacklisted,provider,retrieved_at,data_issues)
 SELECT $1,'TS09AB'||lpad((1000+g)::text,4,'0'),
 (ARRAY['Maruti Suzuki','Hyundai','Tata','Mahindra','Honda','Toyota'])[1+(g%6)],
 (ARRAY['Swift','Creta','Nexon','XUV700','City','Innova'])[1+(g%6)],
 (ARRAY['VXi','SX','XZ+','AX5','ZX','GX'])[1+(g%6)],
 (ARRAY['Petrol','Diesel','Electric','CNG'])[1+(g%4)],
 (ARRAY['White','Silver','Grey','Black','Red','Blue'])[1+(g%6)],
 2015+(g%10),12000+g*137,'Synthetic Demo Insurer',
 current_date+((g%80)-20),current_date+((g%70)-15),current_date+900+(g%500),
 current_date+((g%300)-30),current_date+500+(g%2000),
 current_date-((g%2500)+200), 'synthetic',false,false,'synthetic-demo',now(),'[]'::jsonb
 FROM generate_series(1,60) g WHERE NOT EXISTS(SELECT 1 FROM vehicles v WHERE v.owner_id=$1 AND v.reg_no='TS09AB'||lpad((1000+g)::text,4,'0'))
 ON CONFLICT(owner_id,reg_no) DO NOTHING RETURNING id,reg_no`,[sc.id]));
 const vehicleCount=base.rows.length;
 await db.query(`INSERT INTO challans(vehicle_id,owner_id,ref,offence,amount,issued_on,status,source)
 SELECT v.id,$1,'DEMO-'||right(v.reg_no,4),'Synthetic sample offence',500+(right(v.reg_no,4)::int%5)*250,current_date-((right(v.reg_no,4)::int%90)+1),'pending','synthetic-demo'
 FROM vehicles v WHERE v.owner_id=$1 AND v.source='synthetic' AND right(v.reg_no,4)::int BETWEEN 1000 AND 1059 AND right(v.reg_no,4)::int%3=0
 AND NOT EXISTS(SELECT 1 FROM challans c WHERE c.owner_id=$1 AND c.ref='DEMO-'||right(v.reg_no,4))`,[sc.id]);
 await db.query(`INSERT INTO fleet_drivers(owner_id,full_name,email,phone,licence_number,licence_expiry)
 SELECT $1,'Demo Driver '||g,'driver'||g||'@demo.autointel.invalid','90000000'||lpad(g::text,2,'0'),'DEMO-DL-'||g,current_date+(g*17)
 FROM generate_series(1,12) g WHERE NOT EXISTS(SELECT 1 FROM fleet_drivers d WHERE d.owner_id=$1 AND d.email='driver'||g||'@demo.autointel.invalid')`,[sc.id]);
 await db.query(`INSERT INTO fleet_expenses(owner_id,vehicle_id,category,amount,occurred_on,litres,odometer,vendor,note)
 SELECT $1,v.id,CASE WHEN g.n%3=0 THEN 'fuel' ELSE 'maintenance' END,1200+(g.n*113%8000),current_date-((g.n*7)%165),CASE WHEN g.n%3=0 THEN 25+(g.n%20) ELSE NULL END, v.odometer-((g.n%8)*400),'Demo vendor','Synthetic demo expense'
 FROM vehicles v CROSS JOIN generate_series(1,2) g(n) WHERE v.owner_id=$1 AND v.source='synthetic' AND right(v.reg_no,4)::int BETWEEN 1000 AND 1059
 AND NOT EXISTS(SELECT 1 FROM fleet_expenses e WHERE e.vehicle_id=v.id AND e.note='Synthetic demo expense' AND e.occurred_on=current_date-((g.n*7)%165))`,[sc.id]);
 await db.query(`INSERT INTO fleet_work_orders(owner_id,vehicle_id,title,category,status,vendor,cost,downtime_hours,due_date,notes)
 SELECT $1,v.id,CASE WHEN n%2=0 THEN 'Scheduled service' ELSE 'Brake inspection' END,CASE WHEN n%2=0 THEN 'service' ELSE 'brakes' END,CASE WHEN n%4=0 THEN 'in_progress' ELSE 'open' END,'Demo Garage',2500+(n*341%12000),n%10,current_date+(n%20),'Synthetic demo work order'
 FROM vehicles v CROSS JOIN LATERAL (SELECT right(v.reg_no,4)::int-999 AS n) x WHERE v.owner_id=$1 AND v.source='synthetic' AND n%4<>1
 AND NOT EXISTS(SELECT 1 FROM fleet_work_orders w WHERE w.vehicle_id=v.id AND w.notes='Synthetic demo work order')`,[sc.id]);
 await db.query(`INSERT INTO fleet_inspections(owner_id,vehicle_id,template,vehicle_type,result,items,notes)
 SELECT $1,v.id,'periodic','car',CASE WHEN right(v.reg_no,4)::int%5=0 THEN 'fail' ELSE 'pass' END,
 jsonb_build_array(jsonb_build_object('zone','tyres','result',CASE WHEN right(v.reg_no,4)::int%5=0 THEN 'fail' ELSE 'pass' END),jsonb_build_object('zone','brakes','result','pass'),jsonb_build_object('zone','lights','result','pass')),
 'Synthetic demo inspection'
 FROM vehicles v WHERE v.owner_id=$1 AND v.source='synthetic' AND right(v.reg_no,4)::int BETWEEN 1000 AND 1059
 AND NOT EXISTS(SELECT 1 FROM fleet_inspections i WHERE i.vehicle_id=v.id AND i.notes='Synthetic demo inspection')`,[sc.id]);
 await audit(req,'fleet.demo_load','fleet',null,{vehicles_added:vehicleCount});
 return res.json({ok:true,vehicles_added:vehicleCount,drivers:12,notice:'All inserted records are labelled synthetic demo data; they are not official records.'});
}