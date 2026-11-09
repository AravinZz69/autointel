import { db, auth } from 'hatchable';
import { getProfile, scope, ROLES, audit } from 'lib/audit.js';

export const access = 'public';
export const methods = ['GET', 'POST'];

export default async function (req, res) {
  const user = await auth.getUser(req);
  if (!user) return res.json({ user: null });
  req.user = user;
  if (req.method === 'POST') {
    await getProfile(req);
    const b = req.body || {};
    const role = ROLES.includes(b.role) ? b.role : null;
    const org = String(b.org_name || '').slice(0, 80) || null;
    await db.query('UPDATE profiles SET role=COALESCE($2, role), org_name=$3 WHERE user_id=$1', [user.id, role, org]);
    await audit(req, 'profile.update', 'profile', user.id, { role });
  }
  const sc = await scope(req);
  const p = (await getProfile(req));
  const ws = (await db.query('SELECT o.id, o.name, m.role FROM org_members m JOIN orgs o ON o.id=m.org_id WHERE m.user_id=$1 ORDER BY o.name', [user.id])).rows;
  const act = sc.org ? ws.find((w) => w.id === sc.org) : null;
  res.json({
    user: { id: user.id, email: user.email },
    profile: { role: p.role, org_name: p.org_name, prefs: p.prefs || {} },
    workspaces: ws,
    active: sc.org ? { id: sc.org, name: act ? act.name : 'Organisation', role: sc.role } : { id: null, name: 'Personal', role: 'admin' },
  });
}