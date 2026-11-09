import { db } from 'hatchable';
import { DEFAULT_RULES } from 'lib/rules.js';
export async function getSetting(key,def){try{const {rows}=await db.query('SELECT value FROM app_settings WHERE key=$1',[key]);return rows[0]?rows[0].value:def;}catch(e){return def;}}
export async function setSetting(key,value){await db.query('INSERT INTO app_settings(key,value,updated_at) VALUES($1,$2,now()) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=now()',[key,JSON.stringify(value)]);}
export async function loadRules(ownerId){
 const base=await getSetting('rules',{});let tenant={};
 if(ownerId){try{tenant=(await db.query('SELECT due_soon_days,penalty_weights,required_documents,custom_items FROM fleet_compliance_rules WHERE owner_id=$1',[ownerId])).rows[0]||{};}catch(e){}}
 const p={...DEFAULT_RULES.penalties,...(base.penalties||{})};
 if(tenant.penalty_weights){const w=tenant.penalty_weights;p.expired_critical=w.expired??p.expired_critical;p.expired_other=w.expired??p.expired_other;p.due_soon=w.due_soon??p.due_soon;p.unknown=w.unknown??p.unknown;}
 return {...DEFAULT_RULES,...base,...tenant,due_soon_days:tenant.due_soon_days||base.due_soon_days||DEFAULT_RULES.due_soon_days,penalties:p};
}