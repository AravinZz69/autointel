import { db } from 'hatchable';
import { VEH_COLS, DATE_FIELDS, evaluate, rtoInfo, maskName } from 'lib/rules.js';
import { audit, scope, canWrite, canAdmin } from 'lib/audit.js';
import { loadRules } from 'lib/settings.js';
import { analyzeLogs } from 'lib/insights.js';
import { estimateValue } from 'lib/valuation.js';

export const access = 'user';
export const methods = ['GET', 'PATCH', 'DELETE'];

const EDIT_TEXT = ['insurance_provider', 'owner_name', 'notes', 'color', 'financer', 'customer_name', 'customer_phone', 'follow_up_note'];

export default async function (req, res) {
  const id = req.params.id;
  if (!/^[0-9a-f-]{36}$/.test(id)) return res.status(400).json({ error: 'bad id' });
  const sc = await scope(req);
  const found = await db.query('SELECT id FROM vehicles WHERE id=$1 AND owner_id=$2', [id, sc.id]);
  if (!found.rows[0]) return res.status(404).json({ error: 'Vehicle not found' });

  if (req.method === 'DELETE') {
    if (!canAdmin(sc)) return res.status(403).json({ error: 'Only workspace admins can delete vehicles' });
    await db.query('DELETE FROM vehicles WHERE id=$1 AND owner_id=$2', [id, sc.id]);
    await audit(req, 'vehicle.delete', 'vehicle', id);
    return res.json({ ok: true });
  }
  if (req.method === 'PATCH') {
    if (!canWrite(sc)) return res.status(403).json({ error: 'Your role in this workspace is read-only' });
    const b = req.body || {};
    const sets = [], vals = [id, sc.id];
    for (const k of DATE_FIELDS) if (k in b && /^\d{4}-\d{2}-\d{2}$/.test(b[k] || '')) { vals.push(b[k]); sets.push(`${k}=$${vals.length}`); }
    for (const k of EDIT_TEXT) if (k in b) { vals.push(String(b[k] || '').slice(0, 300)); sets.push(`${k}=$${vals.length}`); }
    if (b.odometer !== undefined && parseInt(b.odometer) >= 0) { vals.push(parseInt(b.odometer)); sets.push(`odometer=$${vals.length}`); }
    for (const k of ['verified', 'follow_up', 'blacklisted']) if (typeof b[k] === 'boolean') { vals.push(b[k]); sets.push(`${k}=$${vals.length}`); }
    if (!sets.length) return res.status(400).json({ error: 'nothing to update' });
    await db.query(`UPDATE vehicles SET ${sets.join(', ')}, updated_at=now() WHERE id=$1 AND owner_id=$2`, vals);
    await audit(req, 'vehicle.update', 'vehicle', id, { fields: sets.length });
  }
  const cfg = await loadRules(sc.id);
  const v = (await db.query(`SELECT ${VEH_COLS}, (SELECT s.vehicle_type FROM fleet_vehicle_specs s WHERE s.vehicle_id=vehicles.id AND s.owner_id=vehicles.owner_id LIMIT 1) AS vehicle_type FROM vehicles WHERE id=$1`, [id])).rows[0];
  const [docs, reports, logs, challans, inspections, work_orders, telemetry] = await Promise.all([
    db.query('SELECT id, doc_type, filename, extracted, confidence, status, mismatches, version, created_at FROM documents WHERE vehicle_id=$1 ORDER BY created_at DESC', [id]),
    db.query('SELECT id, audience, share_token IS NOT NULL AS shared, created_at FROM reports WHERE vehicle_id=$1 ORDER BY created_at DESC LIMIT 20', [id]),
    db.query("SELECT id, kind, to_char(log_date,'YYYY-MM-DD') AS log_date, odometer, amount, litres, place, note FROM vehicle_logs WHERE vehicle_id=$1 ORDER BY log_date DESC, created_at DESC LIMIT 300", [id]),
    db.query("SELECT id, ref, offence, amount, to_char(issued_on,'YYYY-MM-DD') AS issued_on, status FROM challans WHERE vehicle_id=$1 ORDER BY issued_on DESC", [id]),
    db.query('SELECT id,template,vehicle_type,result,items,photos,notes,inspected_at FROM fleet_inspections WHERE vehicle_id=$1 ORDER BY inspected_at DESC LIMIT 30', [id]),
    db.query("SELECT id,title,category,status,vendor,cost,downtime_hours,due_date,notes FROM fleet_work_orders WHERE vehicle_id=$1 ORDER BY opened_at DESC LIMIT 50", [id]),
    db.query('SELECT id,event_at,odometer,latitude,longitude,event_type,severity,payload FROM fleet_telemetry WHERE vehicle_id=$1 ORDER BY event_at DESC LIMIT 20', [id]),
  ]);
  const health = evaluate(v, cfg);
  const insights = analyzeLogs(v, logs.rows, cfg);
  insights.anomalies.forEach((a) => health.flags.push(a));
  res.json({ ...v, owner_masked: maskName(v.owner_name), rto: rtoInfo(v.reg_no), health, documents: docs.rows, reports: reports.rows, logs: logs.rows, challans: challans.rows, inspections: inspections.rows, work_orders: work_orders.rows, telemetry: telemetry.rows, insights, value: estimateValue(v), role: sc.role });
}