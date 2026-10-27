import { db, auth } from 'hatchable';
import { getProfile, ROLES, audit } from 'lib/audit.js';

export const access = 'public';
export const methods = ['GET', 'POST'];

export default async function (req, res) {
  const user = await auth.getUser(req);
  if (!user) return res.json({ user: null });
  req.user = user;
  const profile = await getProfile(req);
  if (req.method === 'POST') {
    const role = ROLES.includes(req.body && req.body.role) ? req.body.role : profile.role;
    const org = String((req.body && req.body.org_name) || '').slice(0, 80) || null;
    const { rows } = await db.query(
      'UPDATE profiles SET role=$2, org_name=$3 WHERE user_id=$1 RETURNING user_id, email, role, org_name',
      [user.id, role, org]
    );
    await audit(req, 'profile.update', 'profile', user.id, { role });
    return res.json({ user: { id: user.id, email: user.email }, profile: rows[0] });
  }
  res.json({ user: { id: user.id, email: user.email }, profile });
}