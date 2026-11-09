import { db } from 'hatchable';
import { VEH_COLS, evaluate } from 'lib/rules.js';
import { scope } from 'lib/audit.js';
import { loadRules } from 'lib/settings.js';
import { estimateValue } from 'lib/valuation.js';

export const access = 'user';
export const methods = ['GET'];

export default async function (req, res) {
  const ids = String(req.query.ids || '').split(',').filter((x) => /^[0-9a-f-]{36}$/.test(x)).slice(0, 4);
  if (ids.length < 2) return res.status(400).json({ error: 'Pick 2 to 4 vehicles' });
  const sc = await scope(req);
  const cfg = await loadRules(sc.id);
  const out = [];
  for (const id of ids) {
    const v = (await db.query(`SELECT ${VEH_COLS} FROM vehicles WHERE id=$1 AND owner_id=$2`, [id, sc.id])).rows[0];
    if (!v) continue;
    const spend = (await db.query('SELECT COALESCE(sum(amount),0)::int AS total FROM vehicle_logs WHERE vehicle_id=$1', [id])).rows[0].total;
    const ch = (await db.query("SELECT count(*)::int AS n FROM challans WHERE vehicle_id=$1 AND status='pending'", [id])).rows[0].n;
    out.push({ ...v, health: evaluate(v, cfg), value: estimateValue(v), spend_total: spend, challans_pending: ch });
  }
  res.json(out);
}