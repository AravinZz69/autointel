import { db } from 'hatchable';
import { VEH_COLS, DATE_FIELDS, evaluate } from 'lib/rules.js';
import { audit } from 'lib/audit.js';

export const access = 'user';
export const methods = ['GET', 'PATCH', 'DELETE'];

const EDIT_TEXT = ['insurance_provider', 'owner_name', 'notes', 'color', 'customer_name', 'customer_phone', 'follow_up_note'];

export default async function (req, res) {
  const id = req.params.id;
  if (!/^[0-9a-f-]{36}$/.test(id)) return res.status(400).json({ error: 'bad id' });
  const { rows } = await db.query(`SELECT ${VEH_COLS} FROM vehicles WHERE id=$1 AND owner_id=$2`, [id, req.user.id]);
  if (!rows[0]) return res.status(404).json({ error: 'Vehicle not found' });

  if (req.method === 'DELETE') {
    await db.query('DELETE FROM vehicles WHERE id=$1 AND owner_id=$2', [id, req.user.id]);
    await audit(req, 'vehicle.delete', 'vehicle', id);
    return res.json({ ok: true });
  }
  if (req.method === 'PATCH') {
    const b = req.body || {};
    const sets = []; const vals = [id, req.user.id];
    for (const k of DATE_FIELDS) if (k in b && /^\d{4}-\d{2}-\d{2}$/.test(b[k] || '')) { vals.push(b[k]); sets.push(`${k}=$${vals.length}`); }
    for (const k of EDIT_TEXT) if (k in b) { vals.push(String(b[k] || '').slice(0, 300)); sets.push(`${k}=$${vals.length}`); }
    if (b.odometer !== undefined && parseInt(b.odometer) >= 0) { vals.push(parseInt(b.odometer)); sets.push(`odometer=$${vals.length}`); }
    if (typeof b.verified === 'boolean') { vals.push(b.verified); sets.push(`verified=$${vals.length}`); }
    if (typeof b.follow_up === 'boolean') { vals.push(b.follow_up); sets.push(`follow_up=$${vals.length}`); }
    if (!sets.length) return res.status(400).json({ error: 'nothing to update' });
    await db.query(`UPDATE vehicles SET ${sets.join(', ')}, updated_at=now() WHERE id=$1 AND owner_id=$2`, vals);
    await audit(req, 'vehicle.update', 'vehicle', id, { fields: sets.length });
  }
  const v = (await db.query(`SELECT ${VEH_COLS} FROM vehicles WHERE id=$1`, [id])).rows[0];
  const docs = (await db.query("SELECT id, doc_type, filename, extracted, confidence, field_confidence, mismatches, status, created_at FROM documents WHERE vehicle_id=$1 ORDER BY created_at DESC", [id])).rows;
  const reports = (await db.query('SELECT id, audience, created_at FROM reports WHERE vehicle_id=$1 ORDER BY created_at DESC LIMIT 20', [id])).rows;
  res.json({ ...v, health: evaluate(v), documents: docs, reports });
}