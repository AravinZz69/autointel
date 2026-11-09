import { db } from 'hatchable';
import { audit } from 'lib/audit.js';
export const access='user';export const methods=['GET','PATCH'];
export default async function(req,res){
 const user=String(req.user.id);
 if(req.method==='GET'){
  const rows=(await db.query("SELECT id,kind,title,body,due_at,escalation_level,snoozed_until,read_at,created_at FROM fleet_notifications WHERE user_id=$1 AND (snoozed_until IS NULL OR snoozed_until<=now()) ORDER BY read_at NULLS FIRST,created_at DESC LIMIT 100",[user])).rows;
  const unread=rows.filter(x=>!x.read_at).length;return res.json({notifications:rows,unread});
 }
 const b=req.body||{},id=String(b.id||'');
 if(!/^[0-9a-f-]{36}$/i.test(id))return res.status(400).json({error:'Invalid notification id.'});
 if(b.action==='read'){
  const r=await db.query('UPDATE fleet_notifications SET read_at=now() WHERE id=$1 AND user_id=$2 RETURNING id,read_at',[id,user]);if(!r.rows.length)return res.status(404).json({error:'Notification not found.'});return res.json(r.rows[0]);
 }
 if(b.action==='snooze'){
  const hours=Number(b.hours||24);if(!Number.isInteger(hours)||hours<1||hours>168)return res.status(400).json({error:'Snooze must be 1-168 hours.'});
  const r=await db.query("UPDATE fleet_notifications SET snoozed_until=now()+($3::text||' hours')::interval WHERE id=$1 AND user_id=$2 RETURNING id,snoozed_until",[id,user,String(hours)]);if(!r.rows.length)return res.status(404).json({error:'Notification not found.'});return res.json(r.rows[0]);
 }
 return res.status(400).json({error:'Unsupported action.'});
}