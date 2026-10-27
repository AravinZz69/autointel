import { db } from 'hatchable';
import { VEH_COLS, evaluate } from 'lib/rules.js';

export const access = 'user';
export const methods = ['GET'];

export default async function (req, res) {
  const { rows } = await db.query(`SELECT ${VEH_COLS} FROM vehicles WHERE owner_id=$1 LIMIT 500`, [req.user.id]);
  const counts = { total: rows.length, expired: 0, due_soon: 0, healthy: 0 };
  let sum = 0;
  const upcoming = [];
  for (const v of rows) {
    const h = evaluate(v);
    sum += h.score;
    if (h.items.some(i => i.status === 'expired')) counts.expired++;
    else if (h.items.some(i => i.status === 'due_soon')) counts.due_soon++;
    else counts.healthy++;
    for (const i of h.items) if (i.days !== null && i.days <= 60) upcoming.push({ vehicle_id: v.id, reg_no: v.reg_no, label: v.make + ' ' + v.model, item: i.label, date: i.date, days: i.days, status: i.status });
  }
  upcoming.sort((a, b) => a.days - b.days);
  const docs = (await db.query("SELECT count(*)::int AS n FROM documents WHERE owner_id=$1 AND status IN ('pending','needs_manual')", [req.user.id])).rows[0].n;
  res.json({ counts, avg_score: rows.length ? Math.round(sum / rows.length) : null, upcoming: upcoming.slice(0, 12), docs_to_review: docs });
}