import { db } from 'hatchable';
export const access='public';export const methods=['POST'];
const hex=buf=>Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,'0')).join('');
const hash=async value=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));
export default async function(req,res){
 const header=String(req.headers.authorization||'');
 const token=header.startsWith('Bearer ')?header.slice(7).trim():'';
 if(token.length<40||token.length>160)return res.status(401).json({error:'A valid bearer API key is required.'});
 const key=(await db.query('SELECT id,owner_id,scopes FROM fleet_api_keys WHERE key_hash=$1 AND revoked_at IS NULL',[await hash(token)])).rows[0];
 if(!key)return res.status(401).json({error:'Invalid or revoked API key.'});
 if(!Array.isArray(key.scopes)||!key.scopes.includes('telematics:write'))return res.status(403).json({error:'API key lacks telematics:write scope.'});
 const used=(await db.query("SELECT count(*)::int AS n FROM fleet_api_key_usage WHERE api_key_id=$1 AND created_at>now()-interval '1 minute'",[key.id])).rows[0].n;
 if(used>=120)return res.status(429).json({error:'API key rate limit exceeded.'});
 const b=req.body||{},vehicleId=String(b.vehicle_id||'');
 const v=(await db.query('SELECT id,odometer FROM vehicles WHERE id=$1 AND owner_id=$2',[vehicleId,key.owner_id])).rows[0];
 if(!v)return res.status(404).json({error:'Vehicle not found in this API key workspace.'});
 const odo=b.odometer==null?null:Number(b.odometer),lat=b.latitude==null?null:Number(b.latitude),lon=b.longitude==null?null:Number(b.longitude);
 if(odo!==null&&(!Number.isFinite(odo)||odo<0||odo>2000000))return res.status(400).json({error:'Invalid odometer.'});
 if((lat!==null&&(!Number.isFinite(lat)||lat<-90||lat>90))||(lon!==null&&(!Number.isFinite(lon)||lon<-180||lon>180)))return res.status(400).json({error:'Invalid coordinates.'});
 const r=await db.query('INSERT INTO fleet_telemetry(owner_id,vehicle_id,odometer,latitude,longitude,event_type,severity,payload) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb) RETURNING id,event_at',[key.owner_id,vehicleId,odo,lat,lon,String(b.event_type||'position').slice(0,50),String(b.severity||'info').slice(0,20),JSON.stringify(b.payload||{})]);
 if(odo!==null){
  if(v.odometer!==null&&odo<Number(v.odometer))await db.query("INSERT INTO fleet_tasks(owner_id,vehicle_id,title,category,priority,source_key) VALUES($1,$2,'Review possible odometer rollback','telematics','high',$3) ON CONFLICT(owner_id,source_key) DO NOTHING",[key.owner_id,vehicleId,'odo-rollback:'+vehicleId]);
  else await db.query('UPDATE vehicles SET odometer=GREATEST(COALESCE(odometer,0),$2),updated_at=now() WHERE id=$1',[vehicleId,odo]);
 }
 await db.query('INSERT INTO fleet_api_key_usage(api_key_id,event) VALUES($1,$2)',[key.id,'telematics:write']);
 await db.query('UPDATE fleet_api_keys SET last_used_at=now() WHERE id=$1',[key.id]);
 return res.status(201).json({id:r.rows[0].id,event_at:r.rows[0].event_at,source:'authorised API input',optional_input:true});
}