import { db } from 'hatchable';
import { scope,canWrite,audit } from 'lib/audit.js';
import { normalizeReg,REG_RE } from 'lib/provider.js';
export const access='user';export const methods=['POST'];
export default async function(req,res){
 const sc=await scope(req);if(!canWrite(sc))return res.status(403).json({error:'Only admins and fleet managers can import vehicles.'});
 const rows=Array.isArray(req.body?.rows)?req.body.rows.slice(0,50):[];
 if(!rows.length)return res.status(400).json({error:'Provide up to 50 registration numbers per batch.'});
 const report=[];
 for(let i=0;i<rows.length;i++){
  const raw=String(rows[i]||'').trim(),reg=normalizeReg(raw);
  if(!REG_RE.test(reg)){report.push({row:i+1,input:raw.slice(0,30),status:'invalid',error:'Invalid registration format'});continue;}
  const exists=(await db.query('SELECT 1 FROM vehicles WHERE owner_id=$1 AND reg_no=$2',[sc.id,reg])).rows.length>0;
  if(exists){report.push({row:i+1,reg_no:reg,status:'duplicate',error:'Already exists in this workspace'});continue;}
  const ins=await db.query("INSERT INTO vehicles(owner_id,reg_no,source,verified,data_issues) VALUES($1,$2,'manual',false,'[]'::jsonb) ON CONFLICT(owner_id,reg_no) DO NOTHING RETURNING id",[sc.id,reg]);
  report.push({row:i+1,reg_no:reg,status:ins.rows.length?'added':'duplicate'});
 }
 const added=report.filter(x=>x.status==='added').length;await audit(req,'fleet.csv_import','vehicle',null,{rows:rows.length,added});
 return res.json({processed:rows.length,added,duplicates:report.filter(x=>x.status==='duplicate').length,invalid:report.filter(x=>x.status==='invalid').length,rows:report});
}