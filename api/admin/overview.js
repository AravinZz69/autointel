import { db, ai } from 'hatchable';

export const access = 'admin';
export const methods = ['GET'];

export default async function (req, res) {
  const one = async (sql) => (await db.query(sql)).rows;
  const [totals] = await one("SELECT (SELECT count(*)::int FROM profiles) AS users, (SELECT count(*)::int FROM vehicles) AS vehicles, (SELECT count(*)::int FROM documents) AS documents, (SELECT count(*)::int FROM reports) AS reports");
  const roles = await one('SELECT role, count(*)::int AS n FROM profiles GROUP BY role ORDER BY n DESC');
  const actions = await one("SELECT action, count(*)::int AS n FROM audit_events WHERE created_at > now() - interval '7 days' GROUP BY action ORDER BY n DESC LIMIT 20");
  const recent = await one('SELECT id, user_id, action, entity, entity_id, meta, ip, created_at FROM audit_events ORDER BY id DESC LIMIT 50');
  let aiUsage = null;
  try { aiUsage = await ai.usage({ window: '7d' }); } catch (e) { aiUsage = null; }
  res.json({ totals, roles, actions, recent, aiUsage });
}