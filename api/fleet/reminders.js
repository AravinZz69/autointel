import { db,email } from 'hatchable';
import { evaluate,VEH_COLS } from 'lib/rules.js';
import { loadRules } from 'lib/settings.js';
export const access='scheduler';
export const schedule='30 2 * * *';
export default async function(req,res){
 const owners=(await db.query('SELECT DISTINCT owner_id FROM vehicles LIMIT 1000')).rows.map(x=>x.owner_id);
 let created=0,emails=0,attempted=0,errors=0;
 for(const owner of owners){
  const cfg=await loadRules(owner);
  const vehicles=(await db.query(`SELECT ${VEH_COLS} FROM vehicles WHERE owner_id=$1 ORDER BY created_at DESC LIMIT 1000`,[owner])).rows;
  let pending=[];
  for(const v of vehicles){
   const h=evaluate(v,cfg);
   for(const item of h.items){
    if(item.days!==null&&item.days<=cfg.due_soon_days){
     const title=item.label+(item.days<0?' expired':' expires soon');
     const body=v.reg_no+' · '+(item.days<0?Math.abs(item.days)+' days overdue':'due in '+item.days+' days');
     const recipients=owner.startsWith('org:')?(await db.query("SELECT user_id,email FROM org_members WHERE org_id=$1 AND user_id IS NOT NULL AND role IN ('owner','admin','member','fleet_manager','driver') LIMIT 100",[owner.slice(4)])).rows:[{user_id:owner,email:(await db.query('SELECT email FROM profiles WHERE user_id=$1',[owner])).rows[0]?.email}];
     for(const recipient of recipients){
      if(!recipient.user_id)continue;
      const key='expiry:'+v.id+':'+item.key+':'+item.date+':'+recipient.user_id;
      const ins=await db.query('INSERT INTO fleet_notifications(owner_id,user_id,vehicle_id,kind,title,body,due_at,dedupe_key) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(owner_id,dedupe_key) DO NOTHING RETURNING id,user_id,title,body',[owner,recipient.user_id,v.id,'expiry',title,body,item.date,key]);
      if(ins.rows.length){created++;pending.push({...ins.rows[0],email:recipient.email});}
     }
    }
   }
  }
  const drivers=(await db.query("SELECT id,full_name,licence_expiry FROM fleet_drivers WHERE owner_id=$1 AND status='active' AND licence_expiry<=current_date+30",[owner])).rows;
  for(const d of drivers){
   const recipients=owner.startsWith('org:')?(await db.query("SELECT user_id,email FROM org_members WHERE org_id=$1 AND user_id IS NOT NULL AND role IN ('owner','admin','member','fleet_manager','driver') LIMIT 100",[owner.slice(4)])).rows:[{user_id:owner,email:(await db.query('SELECT email FROM profiles WHERE user_id=$1',[owner])).rows[0]?.email}];
   for(const recipient of recipients){if(!recipient.user_id)continue;const key='licence:'+d.id+':'+d.licence_expiry+':'+recipient.user_id;const ins=await db.query('INSERT INTO fleet_notifications(owner_id,user_id,kind,title,body,due_at,dedupe_key) VALUES($1,$2,\'driver_licence\',$3,$4,$5,$6) ON CONFLICT(owner_id,dedupe_key) DO NOTHING RETURNING id,user_id,title,body',[owner,recipient.user_id,'Driver licence expiry · '+d.full_name,'Licence due '+d.licence_expiry,d.licence_expiry,key]);if(ins.rows.length){created++;pending.push({...ins.rows[0],email:recipient.email});}}
  }
  const tasks=(await db.query("SELECT id,vehicle_id,title,due_date FROM fleet_tasks WHERE owner_id=$1 AND status IN ('open','in_progress') AND due_date<=current_date+7 LIMIT 500",[owner])).rows;
  for(const task of tasks){
   const recipients=owner.startsWith('org:')?(await db.query("SELECT user_id,email FROM org_members WHERE org_id=$1 AND user_id IS NOT NULL AND role IN ('owner','admin','member','fleet_manager','driver') LIMIT 100",[owner.slice(4)])).rows:[{user_id:owner,email:(await db.query('SELECT email FROM profiles WHERE user_id=$1',[owner])).rows[0]?.email}];
   for(const recipient of recipients){if(!recipient.user_id)continue;const key='task:'+task.id+':'+recipient.user_id;const ins=await db.query('INSERT INTO fleet_notifications(owner_id,user_id,vehicle_id,kind,title,body,due_at,dedupe_key) VALUES($1,$2,$3,\'task\',$4,$5,$6,$7) ON CONFLICT(owner_id,dedupe_key) DO NOTHING RETURNING id,user_id,title,body',[owner,recipient.user_id,task.vehicle_id,task.title,'Action due '+(task.due_date||'soon'),task.due_date,key]);if(ins.rows.length){created++;pending.push({...ins.rows[0],email:recipient.email});}}
  }
  const grouped=new Map();for(const n of pending){if(owner.startsWith('org:')&&n.email&&attempted<8){grouped.set(n.email,(grouped.get(n.email)||[]).concat(n));}}
  for(const [to,items] of grouped){if(attempted>=8)break;attempted++;try{const textBody='AutoIntel fleet reminders\\n'+items.map(x=>'- '+x.title+': '+x.body).join('\\n')+'\\nReview your workspace: https://autointel.hatchable.site';await email.send({to,subject:'AutoIntel: fleet actions need attention',text:textBody,html:'<p>Fleet actions need attention:</p><ul>'+items.map(x=>'<li>'+String(x.title).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))+' — '+String(x.body).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))+'</li>').join('')+'</ul><p><a href="https://autointel.hatchable.site">Open AutoIntel</a></p>'});emails+=items.length;await db.query("UPDATE fleet_notifications SET sent_at=now() WHERE id=ANY($1::uuid[])",[items.map(x=>x.id)]);}catch(e){errors++;}}
 }
 return res.json({owners:owners.length,notifications_created:created,emails_sent_to_recipients:attempted,notifications_in_email:emails,email_errors:errors});
}