import { db } from 'hatchable';
import { VEH_COLS, evaluate } from 'lib/rules.js';
import { scope } from 'lib/audit.js';
import { loadRules } from 'lib/settings.js';

export const access = 'user';
export const methods = ['GET'];

export default async function (req, res) {
  const sc = await scope(req);
  const cfg = await loadRules();
  const { rows } = await db.query(`SELECT ${VEH_COLS} FROM vehicles WHERE owner_id=$1 LIMIT 500`, [sc.id]);
  const counts = { total: rows.length, expired: 0, due_soon: 0, healthy: 0 };
  let sum = 0, comp = 0;
  const upcoming = [];
  for (const v of rows) {
    const h = evaluate(v, cfg);
    sum += h.score; comp += h.completeness.pct;
    if (h.items.some((i) => i.status === 'expired')) counts.expired++;
    else if (h.items.some((i) => i.status === 'due_soon')) counts.due_soon++;
    else counts.healthy++;
    for (const i of h.items) if (i.days !== null && i.days <= 60) upcoming.push({ vehicle_id: v.id, reg_no: v.reg_no, label: v.make + ' ' + v.model, item: i.label, date: i.date, days: i.days, status: i.status });
  }
  upcoming.sort((a, b) => a.days - b.days);
  const q = async (sql) => (await db.query(sql, [sc.id])).rows[0].n;
  const docs = await q("SELECT count(*)::int AS n FROM documents WHERE owner_id=$1 AND status IN ('pending','needs_manual')");
  const challans = await q("SELECT count(*)::int AS n FROM challans WHERE owner_id=$1 AND status='pending'");
  const followups = await q('SELECT count(*)::int AS n FROM vehicles WHERE owner_id=$1 AND follow_up = true');
  res.json({ counts, avg_score: rows.length ? Math.round(sum / rows.length) : null, avg_completeness: rows.length ? Math.round(comp / rows.length) : null, upcoming: upcoming.slice(0, 12), docs_to_review: docs, challans_pending: challans, follow_ups: followups, workspace: sc.org ? 'org' : 'personal' });
}