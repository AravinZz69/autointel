import { db } from 'hatchable';
import { audit, scope, canWrite } from 'lib/audit.js';

export const access = 'user';
export const methods = ['PATCH'];

// Challan tracking only. AutoIntel never processes payments; pay on the official portal, then mark it here.
export default async function (req, res) {
  const sc = await scope(req);
  if (!canWrite(sc)) return res.status(403).json({ error: 'Your role in this workspace is read-only' });
  const { id, status } = req.body || {};
  if (!['pending', 'paid', 'disputed'].includes(status)) return res.status(400).json({ error: 'bad status' });
  const r = await db.query('UPDATE challans SET status=$3 WHERE id=$1 AND owner_id=$2 RETURNING id', [id, sc.id, status]);
  if (!r.rows[0]) return res.status(404).json({ error: 'Challan not found' });
  await audit(req, 'challan.update', 'challan', id, { status });
  res.json({ ok: true });
}