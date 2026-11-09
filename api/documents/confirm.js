import { db } from 'hatchable';
import { audit, scope, canWrite } from 'lib/audit.js';

export const access = 'user';
export const methods = ['POST'];

const DATES = ['rc_expiry', 'insurance_expiry', 'puc_expiry', 'fitness_expiry', 'road_tax_expiry'];
const TEXTS = ['insurance_provider', 'owner_name'];

// Human correction workflow: only confirmed values reach the vehicle record.
export default async function (req, res) {
  const sc = await scope(req);
  if (!canWrite(sc)) return res.status(403).json({ error: 'Your role in this workspace is read-only' });
  const { id, fields } = req.body || {};
  const d = (await db.query('SELECT id, vehicle_id, extracted FROM documents WHERE id=$1 AND owner_id=$2', [id, sc.id])).rows[0];
  if (!d) return res.status(404).json({ error: 'Document not found' });
  const f = fields || {};
  const sets = [], vals = [d.vehicle_id, sc.id];
  for (const k of DATES) if (/^\d{4}-\d{2}-\d{2}$/.test(f[k] || '')) { vals.push(f[k]); sets.push(`${k}=$${vals.length}`); }
  for (const k of TEXTS) if (f[k]) { vals.push(String(f[k]).slice(0, 120)); sets.push(`${k}=$${vals.length}`); }
  if (sets.length) await db.query(`UPDATE vehicles SET ${sets.join(', ')}, source='document', verified=true, updated_at=now() WHERE id=$1 AND owner_id=$2`, vals);
  const merged = { ...(d.extracted || {}), ...f };
  await db.query("UPDATE documents SET extracted=$2, status='confirmed', mismatches='[]'::jsonb WHERE id=$1", [id, JSON.stringify(merged)]);
  await audit(req, 'document.confirm', 'document', id, { applied: sets.length });
  res.json({ ok: true, applied: sets.length });
}