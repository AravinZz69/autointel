import { db } from 'hatchable';
import { VEH_COLS, evaluate } from 'lib/rules.js';
import { scope } from 'lib/audit.js';
import { loadRules } from 'lib/settings.js';

export const access = 'user';
export const methods = ['GET'];

export default async function (req, res) {
  const sc = await scope(req);
  const cfg = await loadRules(sc.id);
  const { rows } = await db.query(`SELECT ${VEH_COLS}, (SELECT count(*)::int FROM challans c WHERE c.vehicle_id = vehicles.id AND c.status='pending') AS challans_pending FROM vehicles WHERE owner_id = $1 ORDER BY created_at DESC LIMIT 500`, [sc.id]);
  res.json(rows.map((v) => ({ ...v, health: evaluate(v, cfg) })));
}