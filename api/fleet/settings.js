import { db } from 'hatchable';
import { scope,canAdmin,audit } from 'lib/audit.js';
export const access='user';export const methods=['GET','PUT'];
const DEFAULT={due_soon_days:30,required_documents:['insurance','puc','rc','fitness','road_tax','permit'],penalty_weights:{expired:20,due_soon:8,unknown:5},custom_items:[]};
export default async function(req,res){
 const sc=await scope(req);
 const row=(await db.query('SELECT due_soon_days,required_documents,penalty_weights,custom_items,updated_at FROM fleet_compliance_rules WHERE owner_id=$1',[sc.id])).rows[0];
 if(req.method==='GET')return res.json({rules:row||DEFAULT,configured:!!row});
 if(!canAdmin(sc))return res.status(403).json({error:'Only admins can change compliance rules.'});
 const b=req.body||{},days=Number(b.due_soon_days);if(!Number.isInteger(days)||days<1||days>180)return res.status(400).json({error:'due_soon_days must be 1-180.'});
 const required=Array.isArray(b.required_documents)?b.required_documents.filter(x=>['insurance','puc','rc','fitness','road_tax','permit'].includes(x)):DEFAULT.required_documents;
 const custom=Array.isArray(b.custom_items)?b.custom_items.slice(0,30).map(x=>String(x).slice(0,80)):[],weights=b.penalty_weights||DEFAULT.penalty_weights;
 const saved=(await db.query('INSERT INTO fleet_compliance_rules(owner_id,due_soon_days,required_documents,penalty_weights,custom_items,updated_at) VALUES($1,$2,$3::jsonb,$4::jsonb,$5::jsonb,now()) ON CONFLICT(owner_id) DO UPDATE SET due_soon_days=EXCLUDED.due_soon_days,required_documents=EXCLUDED.required_documents,penalty_weights=EXCLUDED.penalty_weights,custom_items=EXCLUDED.custom_items,updated_at=now() RETURNING due_soon_days,required_documents,penalty_weights,custom_items,updated_at',[sc.id,days,JSON.stringify(required),JSON.stringify(weights),JSON.stringify(custom)])).rows[0];
 await audit(req,'fleet.compliance_rules.update','settings',sc.id);return res.json({rules:saved});
}