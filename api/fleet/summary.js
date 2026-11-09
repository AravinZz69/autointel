import { db } from 'hatchable';
import { scope } from 'lib/audit.js';
import { VEH_COLS, evaluate } from 'lib/rules.js';
import { loadRules } from 'lib/settings.js';
import { startTrace } from 'lib/perf.js';
export const access='user';
export const methods=['GET'];
export default async function(req,res){
 const trace=startTrace(req,'fleet.summary');
 const sc=await scope(req), cfg=await loadRules(sc.id);
 const [vr,wr,cr,er,ir,dr]=await Promise.all([
  db.query(`SELECT ${VEH_COLS} FROM vehicles WHERE owner_id=$1 ORDER BY created_at DESC LIMIT 1000`,[sc.id]),
  db.query("SELECT count(*)::int AS n FROM fleet_work_orders WHERE owner_id=$1 AND status IN ('open','in_progress')",[sc.id]),
  db.query("SELECT count(*)::int AS n FROM challans WHERE owner_id=$1 AND status='pending'",[sc.id]),
  db.query("SELECT coalesce(sum(amount),0)::numeric(14,2) AS n FROM fleet_expenses WHERE owner_id=$1 AND occurred_on >= date_trunc('month',current_date)",[sc.id]),
  db.query("SELECT count(*)::int AS n FROM fleet_inspections WHERE owner_id=$1 AND result='fail' AND inspected_at>now()-interval '30 days'",[sc.id]),
  db.query("SELECT count(*)::int AS n FROM fleet_drivers WHERE owner_id=$1 AND status='active'",[sc.id])
 ]);
 const vehicles=vr.rows, metrics={total:vehicles.length,compliant:0,at_risk:0,expiring_7:0,expiring_30:0,expiring_60:0,open_challans:cr.rows[0].n,open_work_orders:wr.rows[0].n,monthly_cost:Number(er.rows[0].n),drivers:dr.rows[0].n,failed_inspections:ir.rows[0].n};
 let health=0,completeness=0;const expiry=[],scores=[],fuel={},makes={},ages={},months={},state={},expiring7=new Set(),expiring30=new Set(),expiring60=new Set();
 const now=new Date();
 for(const v of vehicles){const h=evaluate(v,cfg);health+=h.score;completeness+=h.completeness.pct;scores.push(h.score);
  const bad=h.items.some(x=>x.status==='expired'),soon=h.items.some(x=>x.status==='due_soon'),unknown=h.items.some(x=>x.status==='unknown');
  if(!bad&&!soon&&!unknown)metrics.compliant++;if(bad||soon||unknown||h.score<60)metrics.at_risk++;
  for(const it of h.items){if(it.days!==null&&it.days>=0&&it.days<=60){expiry.push({vehicle_id:v.id,reg_no:v.reg_no,item:it.label,date:it.date,days:it.days,status:it.status});if(it.days<=7)expiring7.add(v.id);if(it.days<=30)expiring30.add(v.id);if(it.days<=60)expiring60.add(v.id);}}
  fuel[v.fuel||'Unknown']=(fuel[v.fuel||'Unknown']||0)+1;makes[v.make||'Unknown']=(makes[v.make||'Unknown']||0)+1;
  const age=v.mfg_year?now.getFullYear()-v.mfg_year:null;if(age!==null){const bucket=Math.floor(age/3)*3+'-'+(Math.floor(age/3)*3+2);ages[bucket]=(ages[bucket]||0)+1;}
  const st=(v.reg_no||'').slice(0,2);state[st]=(state[st]||0)+1;
 }
 metrics.expiring_7=expiring7.size;metrics.expiring_30=expiring30.size;metrics.expiring_60=expiring60.size;
 const monthRows=(await db.query("SELECT to_char(date_trunc('month',occurred_on),'YYYY-MM') AS month,category,sum(amount)::numeric(14,2) AS amount FROM fleet_expenses WHERE owner_id=$1 AND occurred_on>=date_trunc('month',current_date)-interval '5 months' GROUP BY 1,2 ORDER BY 1",[sc.id])).rows;
 for(const x of monthRows){months[x.month]=months[x.month]||{};months[x.month][x.category]=Number(x.amount);}
 const orders=(await db.query("SELECT id,vehicle_id,title,category,status,cost,due_date FROM fleet_work_orders WHERE owner_id=$1 AND status IN ('open','in_progress') ORDER BY due_date NULLS LAST LIMIT 12",[sc.id])).rows;
 expiry.sort((a,b)=>a.days-b.days);
 trace.finish({vehicle_count:vehicles.length,expiry_count:expiry.length});
 res.json({metrics:{...metrics,compliant_pct:vehicles.length?Math.round(metrics.compliant/vehicles.length*100):null,avg_health:vehicles.length?Math.round(health/vehicles.length):null,avg_completeness:vehicles.length?Math.round(completeness/vehicles.length):null},expiry:expiry.slice(0,30),work_orders:orders,charts:{fuel,makes,ages,state,months,health_scores:scores},empty:vehicles.length===0,source:'database'});
}