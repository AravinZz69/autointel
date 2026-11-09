import { db, email } from 'hatchable';
import { audit } from 'lib/audit.js';
export const access='user';
export const methods=['GET','POST'];
async function memberships(user){
 await db.query('UPDATE org_members SET user_id=$1 WHERE user_id IS NULL AND lower(email)=lower($2)',[user.id,user.email]);
 return (await db.query(`SELECT o.id,o.name,o.plan,o.created_by,o.created_at,m.role AS member_role,m.email AS member_email FROM org_members m JOIN orgs o ON o.id=m.org_id WHERE m.user_id=$1 OR lower(m.email)=lower($2) ORDER BY o.created_at DESC`,[user.id,user.email])).rows;
}
export default async function(req,res){
 const user=req.user;
 if(req.method==='GET'){
  const orgs=await memberships(user),profile=(await db.query('SELECT active_org FROM profiles WHERE user_id=$1',[user.id])).rows[0];
  const chosen=orgs.find(o=>o.id===profile?.active_org)||orgs[0]||null;
  const members=chosen?(await db.query(`SELECT email,role,created_at,CASE WHEN user_id IS NULL THEN 'pending' ELSE 'active' END AS membership_status FROM org_members WHERE org_id=$1 ORDER BY created_at`,[chosen.id])).rows:[];
  return res.json({organisations:orgs,organisation:chosen,members,note:chosen?'Organisation data is tenant-scoped by the active workspace.':'Create a workspace to start organising your business team.'});
 }
 const b=req.body||{},action=String(b.action||'create');
 if(action==='create'){
  const name=String(b.name||'').trim().slice(0,100);if(name.length<2)return res.status(400).json({error:'Workspace name must be at least 2 characters.'});
  const org=(await db.query('INSERT INTO orgs(name,created_by,plan) VALUES($1,$2,$3) RETURNING id,name,plan,created_by,created_at',[name,user.id,'free'])).rows[0];
  await db.query('INSERT INTO org_members(org_id,email,user_id,role) VALUES($1,$2,$3,$4) ON CONFLICT(org_id,email) DO NOTHING',[org.id,user.email,user.id,'owner']);
  await db.query('UPDATE profiles SET active_org=$2 WHERE user_id=$1',[user.id,org.id]);await audit(req,'workspace.create','org',org.id);
  return res.status(201).json({organisation:org,member_role:'admin'});
 }
 const orgId=String(b.org_id||'');
 const org=(await db.query('SELECT id,created_by,name FROM orgs WHERE id=$1',[orgId])).rows[0];
 if(!org)return res.status(404).json({error:'Workspace not found.'});
 if(action==='switch'){
  const available=await db.query('SELECT 1 FROM org_members WHERE org_id=$1 AND user_id=$2',[orgId,user.id]);if(!available.rows.length)return res.status(403).json({error:'You are not a member of that workspace.'});
  await db.query('UPDATE profiles SET active_org=$2 WHERE user_id=$1',[user.id,orgId]);return res.json({ok:true,active_org:orgId});
 }
 const member=(await db.query('SELECT role FROM org_members WHERE org_id=$1 AND user_id=$2',[orgId,user.id])).rows[0];
 if(!member||!['owner','admin'].includes(member.role))return res.status(403).json({error:'Only workspace admins can manage members.'});
 if(action==='invite'){
  const target=String(b.email||'').trim().toLowerCase().slice(0,254),role=['admin','fleet_manager','driver','auditor'].includes(b.role)?b.role:'auditor';
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target))return res.status(400).json({error:'Enter a valid email address.'});
  if(target===String(user.email).toLowerCase())return res.status(409).json({error:'You are already a member.'});
  const row=(await db.query('INSERT INTO org_members(org_id,email,user_id,role) VALUES($1,$2,NULL,$3) ON CONFLICT(org_id,email) DO UPDATE SET role=EXCLUDED.role RETURNING email,role,created_at',[orgId,target,role])).rows[0];
  let emailSent=false,emailError=null;
  try{await email.send({to:target,subject:'Invitation to '+org.name+' on AutoIntel',text:'You have been invited to the AutoIntel workspace '+org.name+'. Sign in at https://autointel.hatchable.site/login to access it using this email address.',html:'<p>You have been invited to the AutoIntel workspace <b>'+org.name.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))+'</b>.</p><p>Sign in at <a href="https://autointel.hatchable.site/login">AutoIntel</a> using this email address.</p>'});emailSent=true;}catch(e){emailError=String(e.message||e).slice(0,150);}
  await audit(req,'workspace.invite','org',orgId,{role,email_domain:target.split('@')[1],email_sent:emailSent});
  return res.json({member:row,email_sent:emailSent,email_error:emailError,note:emailSent?'Invitation email sent.':'Invite saved, but the platform email service did not accept this recipient.'});
 }
 if(action==='role'){
  const target=String(b.email||'').trim().toLowerCase(),role=String(b.role||'');
  if(!['admin','fleet_manager','driver','auditor'].includes(role))return res.status(400).json({error:'Invalid role.'});
  const changed=await db.query("UPDATE org_members SET role=$3 WHERE org_id=$1 AND lower(email)=lower($2) AND role<>'owner' RETURNING email,role",[orgId,target,role]);
  if(!changed.rows.length)return res.status(404).json({error:'Member not found or owner role cannot be changed.'});
  await audit(req,'workspace.role','org',orgId,{role});return res.json({member:changed.rows[0]});
 }
 if(action==='remove'){
  const target=String(b.email||'').trim().toLowerCase();if(target===String(user.email).toLowerCase())return res.status(400).json({error:'Use a different admin to remove your own membership.'});
  const gone=await db.query("DELETE FROM org_members WHERE org_id=$1 AND lower(email)=lower($2) AND role<>'owner' RETURNING email",[orgId,target]);
  if(!gone.rows.length)return res.status(404).json({error:'Member not found or owner cannot be removed.'});
  await audit(req,'workspace.remove','org',orgId);return res.json({ok:true});
 }
 if(action==='switch'){
  const available=await db.query('SELECT 1 FROM org_members WHERE org_id=$1 AND user_id=$2',[orgId,user.id]);if(!available.rows.length)return res.status(403).json({error:'You are not a member of that workspace.'});
  await db.query('UPDATE profiles SET active_org=$2 WHERE user_id=$1',[user.id,orgId]);return res.json({ok:true,active_org:orgId});
 }
 return res.status(400).json({error:'Unsupported workspace action.'});
}