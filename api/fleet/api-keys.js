import { db } from 'hatchable';
import { scope,canAdmin,audit } from 'lib/audit.js';
export const access='user';export const methods=['GET','POST'];
const hex=buf=>Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,'0')).join('');
const hash=async value=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));
const ALLOWED=['telematics:write','vehicles:read','events:read'];
export default async function(req,res){
 const sc=await scope(req);if(!canAdmin(sc))return res.status(403).json({error:'Only organisation admins can manage API keys.'});
 if(req.method==='GET'){
  const rows=(await db.query('SELECT id,name,scopes,last_used_at,revoked_at,created_at FROM fleet_api_keys WHERE owner_id=$1 ORDER BY created_at DESC',[sc.id])).rows;
  return res.json({keys:rows});
 }
 const b=req.body||{};
 if(b.action==='create'){
  const name=String(b.name||'').trim().slice(0,80);if(name.length<2)return res.status(400).json({error:'Key name is required.'});
  const scopes=Array.isArray(b.scopes)?[...new Set(b.scopes.filter(x=>ALLOWED.includes(x)))]:[];
  if(!scopes.length)return res.status(400).json({error:'Select at least one supported scope.'});
  const secret='ai_live_'+crypto.randomUUID().replace(/-/g,'')+crypto.randomUUID().replace(/-/g,'');
  const r=await db.query('INSERT INTO fleet_api_keys(owner_id,name,key_hash,scopes) VALUES($1,$2,$3,$4::jsonb) RETURNING id,name,scopes,created_at',[sc.id,name,await hash(secret),JSON.stringify(scopes)]);
  await audit(req,'fleet.api_key.create','api_key',r.rows[0].id,{scopes});
  return res.status(201).json({key:r.rows[0],secret,warning:'Copy this key now. It will not be shown again.'});
 }
 if(b.action==='revoke'){
  const id=String(b.id||'');const r=await db.query('UPDATE fleet_api_keys SET revoked_at=now() WHERE id=$1 AND owner_id=$2 AND revoked_at IS NULL RETURNING id',[id,sc.id]);
  if(!r.rows.length)return res.status(404).json({error:'Active API key not found.'});
  await audit(req,'fleet.api_key.revoke','api_key',id);return res.json({ok:true});
 }
 return res.status(400).json({error:'Unsupported API key action.'});
}