import { db } from 'hatchable';
import { audit } from 'lib/audit.js';

export const access = 'user';
export const methods = ['POST'];

const DATES = ['rc_expiry', 'insurance_expiry', 'puc_expiry', 'fitness_expiry', 'road_tax_expiry'];
const TEXTS = ['insurance_provider', 'owner_name'];

// Human correction workflow: the user reviews / edits extracted fields, then confirms. Only confirmed values reach the vehicle record.
export default async function (req, res) {
  const { id, fields } = req.body || {};
  const d = (await db.query('SELECT id, vehicle_id FROM documents WHERE id=$1 AND owner_id=$2', [id, req.user.id])).rows[0];
  if (!d) return res.status(404).json({ error: 'Document not found' });
  const f = fields || {};
  const sets = []; const vals = [d.vehicle_id, req.user.id];
  for (const k of DATES) if (/^\d{4}-\d{2}-\d{2}$/.test(f[k] || '')) { vals.push(f[k]); sets.push(`${k}=$${vals.length}`); }
  for (const k of TEXTS) if (f[k]) { vals.push(String(f[k]).slice(0, 120)); sets.push(`${k}=$${vals.length}`); }
  if (sets.length) await db.query(`UPDATE vehicles SET ${sets.join(', ')}, source='document', verified=true, updated_at=now() WHERE id=$1 AND owner_id=$2`, vals);
  await db.query("UPDATE documents SET extracted=$2, status='confirmed' WHERE id=$1", [id, JSON.stringify(f)]);
  await audit(req, 'document.confirm', 'document', id, { applied: sets.length });
  res.json({ ok: true, applied: sets.length });
}