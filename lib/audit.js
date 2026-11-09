import { db } from 'hatchable';
export const ROLES=['consumer','dealer','insurance','service'];
export const canWrite=sc=>['admin','fleet_manager'].includes(sc.role);
export const canAdmin=sc=>sc.role==='admin';
export const canDriverWrite=sc=>['admin','fleet_manager','driver'].includes(sc.role);
export async function audit(req,action,entity,entityId,meta){
 try{const ip=req.headers&&(req.headers['x-forwarded-for']||req.headers['x-real-ip'])||null;await db.query('INSERT INTO audit_events (user_id,action,entity,entity_id,meta,ip) VALUES ($1,$2,$3,$4,$5,$6)',[req.user?req.user.id:null,action,entity||null,entityId?String(entityId):null,JSON.stringify(meta||{}),ip]);}catch(e){}
}
export async function getProfile(req){
 const email=String(req.user.email||'').toLowerCase();
 const {rows}=await db.query('INSERT INTO profiles (user_id,email) VALUES ($1,$2) ON CONFLICT (user_id) DO UPDATE SET email=EXCLUDED.email RETURNING user_id,email,role,org_name,active_org,prefs',[req.user.id,email||null]);
 if(email) await db.query('UPDATE org_members SET user_id=$1 WHERE lower(email)=lower($2) AND user_id IS NULL',[req.user.id,email]);
 return rows[0];
}
export async function scope(req){
 const p=await getProfile(req);
 if(p.active_org){
  const m=(await db.query('SELECT role FROM org_members WHERE org_id=$1 AND user_id=$2',[p.active_org,req.user.id])).rows[0];
  if(m){const raw=m.role;const role=raw==='owner'||raw==='admin'?'admin':raw==='member'?'fleet_manager':raw==='viewer'?'auditor':raw;return{id:'org:'+p.active_org,org:p.active_org,role:['admin','fleet_manager','driver','auditor'].includes(role)?role:'auditor',profile:p};}
  await db.query('UPDATE profiles SET active_org=NULL WHERE user_id=$1',[req.user.id]);
 }
 return{id:req.user.id,org:null,role:'admin',profile:p};
}
export async function aiLimited(req){
 const {rows}=await db.query("SELECT count(*)::int AS n FROM audit_events WHERE user_id=$1 AND action LIKE 'ai.%' AND created_at>now()-interval '1 minute'",[req.user.id]);return rows[0].n>=8;
}