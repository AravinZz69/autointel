import { db } from 'hatchable';
import { audit, scope, canWrite } from 'lib/audit.js';

export const access = 'user';
export const methods = ['POST', 'DELETE'];

const KINDS = ['service', 'fuel', 'expense', 'odometer'];

export default async function (req, res) {
  const sc = await scope(req);
  if (!canWrite(sc)) return res.status(403).json({ error: 'Your role in this workspace is read-only' });
  if (req.method === 'DELETE') {
    const id = req.query.id;
    if (!/^[0-9a-f-]{36}$/.test(id || '')) return res.status(400).json({ error: 'bad id' });
    await db.query('DELETE FROM vehicle_logs WHERE id=$1 AND owner_id=$2', [id, sc.id]);
    await audit(req, 'log.delete', 'log', id);
    return res.json({ ok: true });
  }
  const b = req.body || {};
  if (!KINDS.includes(b.kind)) return res.status(400).json({ error: 'kind must be service, fuel, expense or odometer' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.log_date || '')) return res.status(400).json({ error: 'Valid date required' });
  const v = (await db.query('SELECT id, odometer FROM vehicles WHERE id=$1 AND owner_id=$2', [b.vehicle_id, sc.id])).rows[0];
  if (!v) return res.status(404).json({ error: 'Vehicle not found' });
  const num = (x, max) => { const n = Number(x); return Number.isFinite(n) && n >= 0 && n <= max ? n : null; };
  const odo = b.odometer === '' || b.odometer == null ? null : num(b.odometer, 1500000);
  const amount = b.amount === '' || b.amount == null ? null : num(b.amount, 10000000);
  const litres = b.litres === '' || b.litres == null ? null : num(b.litres, 2000);
  if (b.kind === 'fuel' && (!litres || odo === null)) return res.status(400).json({ error: 'Fuel entries need litres and odometer to compute mileage' });
  const r = await db.query('INSERT INTO vehicle_logs (vehicle_id, owner_id, kind, log_date, odometer, amount, litres, place, note) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id', [b.vehicle_id, sc.id, b.kind, b.log_date, odo, amount, litres, String(b.place || '').slice(0, 80) || null, String(b.note || '').slice(0, 300) || null]);
  if (odo !== null && (v.odometer === null || odo > v.odometer)) await db.query('UPDATE vehicles SET odometer=$2, updated_at=now() WHERE id=$1', [b.vehicle_id, odo]);
  await audit(req, 'log.create', 'log', r.rows[0].id, { kind: b.kind });
  res.json({ id: r.rows[0].id });
}