import { db } from 'hatchable';
import { scope } from 'lib/audit.js';
import { startTrace } from 'lib/perf.js';
export const access='user';export const methods=['GET'];
export default async function(req,res){
 const trace=startTrace(req,'fleet.transport');
 const sc=await scope(req);
 const [counts,fuel,vehicles,shipments]=await Promise.all([
  db.query(`SELECT
   (SELECT count(DISTINCT vehicle_id)::int FROM fleet_work_orders WHERE owner_id=$1 AND status IN ('open','in_progress')) AS vehicles_in_maintenance,
   (SELECT count(*)::int FROM fleet_shipments WHERE owner_id=$1) AS total_shipments,
   (SELECT count(*)::int FROM fleet_shipments WHERE owner_id=$1 AND status='in_transit') AS shipments_in_transit,
   (SELECT count(*)::int FROM fleet_shipments WHERE owner_id=$1 AND status='delivered') AS shipments_delivered,
   (SELECT count(*)::int FROM fleet_drivers WHERE owner_id=$1 AND status='active') AS active_drivers,
   (SELECT count(*)::int FROM vehicles WHERE owner_id=$1) AS total_vehicles`,[sc.id]),
  db.query(`WITH f AS (
    SELECT odometer,litres,
    lag(odometer) OVER(PARTITION BY vehicle_id ORDER BY log_date,created_at) AS prev_odo
    FROM vehicle_logs WHERE owner_id=$1 AND kind='fuel' AND litres>0 AND odometer IS NOT NULL
   ) SELECT round(avg((odometer-prev_odo)::numeric/litres),1) AS km_per_litre
   FROM f WHERE prev_odo IS NOT NULL AND odometer>prev_odo`,[sc.id]),
  db.query(`SELECT v.id,v.reg_no,v.make,v.model,v.mfg_year,v.odometer,v.fuel,
     s.vehicle_type,s.truck_id,s.dock_label,s.trailer_id,s.container_id,s.capacity_tons,
     COALESCE(s.average_efficiency_kmpl,0) AS configured_efficiency,
     s.left_load_pct,s.right_load_pct,
     d.id AS driver_id,d.full_name AS driver_name,
     CASE WHEN $2 IN ('admin','fleet_manager') THEN d.email ELSE NULL END AS driver_email,
     CASE WHEN $2 IN ('admin','fleet_manager') THEN d.phone ELSE NULL END AS driver_phone,
     a.assigned_at,
     COALESCE(loads.current_load_tons,0) AS current_load_tons,
     COALESCE(wo.open_orders,0)::int AS open_work_orders,
     tel.latitude AS last_latitude,tel.longitude AS last_longitude,tel.event_at AS last_location_at
   FROM vehicles v
   LEFT JOIN fleet_vehicle_specs s ON s.vehicle_id=v.id AND s.owner_id=v.owner_id
   LEFT JOIN LATERAL (SELECT driver_id,assigned_at FROM fleet_assignments WHERE vehicle_id=v.id AND owner_id=v.owner_id AND unassigned_at IS NULL ORDER BY assigned_at DESC LIMIT 1) a ON true
   LEFT JOIN fleet_drivers d ON d.id=a.driver_id AND d.owner_id=v.owner_id
   LEFT JOIN LATERAL (SELECT sum(cargo_weight_tons) AS current_load_tons FROM fleet_shipments WHERE vehicle_id=v.id AND owner_id=v.owner_id AND status='in_transit') loads ON true
   LEFT JOIN LATERAL (SELECT count(*) AS open_orders FROM fleet_work_orders WHERE vehicle_id=v.id AND owner_id=v.owner_id AND status IN ('open','in_progress')) wo ON true
   LEFT JOIN LATERAL (SELECT latitude,longitude,event_at FROM fleet_telemetry WHERE vehicle_id=v.id AND owner_id=v.owner_id AND latitude IS NOT NULL AND longitude IS NOT NULL ORDER BY event_at DESC LIMIT 1) tel ON true
   WHERE v.owner_id=$1 ORDER BY v.created_at DESC LIMIT 200`,[sc.id,sc.role]),
  db.query(`SELECT sh.id,sh.tracking_number,sh.cargo_name,sh.origin,sh.destination,sh.status,
    sh.cargo_weight_tons,sh.cargo_volume_m3,sh.eta,sh.started_at,sh.delivered_at,sh.created_at,
    sh.origin_latitude,sh.origin_longitude,sh.destination_latitude,sh.destination_longitude,
    v.reg_no,v.make,v.model,d.full_name AS driver_name
   FROM fleet_shipments sh
   LEFT JOIN vehicles v ON v.id=sh.vehicle_id
   LEFT JOIN fleet_drivers d ON d.id=sh.driver_id
   WHERE sh.owner_id=$1 ORDER BY sh.created_at DESC LIMIT 100`,[sc.id])
 ]);
 const raw=counts.rows[0],configured=vehicles.rows.filter(v=>Number(v.configured_efficiency)>0).map(v=>Number(v.configured_efficiency));
 const actual=fuel.rows[0]?.km_per_litre==null?null:Number(fuel.rows[0].km_per_litre);
 const efficiencies=configured.length?configured:[];
 trace.finish({vehicle_count:vehicles.rows.length,shipment_count:shipments.rows.length});
 res.json({
  metrics:{...raw,average_efficiency_kmpl:efficiencies.length?Math.round(efficiencies.reduce((a,b)=>a+b,0)/efficiencies.length*10)/10:actual},
  vehicles:vehicles.rows,
  shipments:shipments.rows,
  source:'database',
  empty:vehicles.rows.length===0&&shipments.rows.length===0
 });
}