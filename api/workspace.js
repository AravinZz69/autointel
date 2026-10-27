import { db } from 'hatchable';

export const access = 'user';
export const methods = ['GET', 'POST'];

async function memberships(user) {
  // Bind an invited email to its authenticated account on first access.
  await db.query('UPDATE org_members SET user_id=$1 WHERE user_id IS NULL AND lower(email)=lower($2)', [user.id, user.email]);
  return (await db.query(`SELECT o.id, o.name, o.plan, o.created_by, o.created_at,
    m.role AS member_role, m.email AS member_email
    FROM org_members m JOIN orgs o ON o.id=m.org_id
    WHERE m.user_id=$1 OR lower(m.email)=lower($2)
    ORDER BY o.created_at DESC`, [user.id, user.email])).rows;
}

export default async function (req, res) {
  const user = req.user;
  if (req.method === 'GET') {
    const orgs = await memberships(user);
    const profile = (await db.query('SELECT active_org FROM profiles WHERE user_id=$1', [user.id])).rows[0];
    const chosen = orgs.find(o => o.id === profile?.active_org) || orgs[0] || null;
    let members = [];
    if (chosen) members = (await db.query(`SELECT email, role, created_at,
      CASE WHEN user_id IS NULL THEN 'pending' ELSE 'active' END AS membership_status
      FROM org_members WHERE org_id=$1 ORDER BY created_at ASC`, [chosen.id])).rows;
    return res.json({ organisations: orgs, organisation: chosen, members,
      note: chosen ? 'Membership is tracked for this workspace. Vehicle/document routes remain owner-scoped until tenant scoping is enabled.' : 'Create a workspace to start organising your business team.' });
  }

  const b = req.body || {};
  const action = String(b.action || 'create');
  if (action === 'create') {
    const name = String(b.name || '').trim().slice(0, 100);
    if (name.length < 2) return res.status(400).json({ error: 'Workspace name must be at least 2 characters.' });
    const org = (await db.query('INSERT INTO orgs (name, created_by, plan) VALUES ($1,$2,$3) RETURNING id, name, plan, created_by, created_at', [name, user.id, 'free'])).rows[0];
    await db.query('INSERT INTO org_members (org_id, email, user_id, role) VALUES ($1,$2,$3,$4) ON CONFLICT (org_id,email) DO NOTHING', [org.id, user.email, user.id, 'owner']);
    await db.query('UPDATE profiles SET active_org=$2 WHERE user_id=$1', [user.id, org.id]);
    return res.status(201).json({ organisation: org, member_role: 'owner', note: 'Workspace created. Core vehicle records remain scoped to their owner until tenant-level access enforcement is enabled.' });
  }

  if (action === 'invite') {
    const orgId = String(b.org_id || '');
    const email = String(b.email || '').trim().toLowerCase().slice(0, 254);
    const role = ['admin', 'member'].includes(b.role) ? b.role : 'member';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
    const org = (await db.query('SELECT id, created_by FROM orgs WHERE id=$1', [orgId])).rows[0];
    if (!org) return res.status(404).json({ error: 'Workspace not found.' });
    const allowed = org.created_by === user.id || (await db.query("SELECT 1 FROM org_members WHERE org_id=$1 AND user_id=$2 AND role IN ('owner','admin')", [orgId, user.id])).rows.length > 0;
    if (!allowed) return res.status(403).json({ error: 'Only workspace owners or admins can manage members.' });
    if (email === String(user.email).toLowerCase()) return res.status(400).json({ error: 'You are already a workspace member.' });
    const row = await db.query('INSERT INTO org_members (org_id,email,user_id,role) VALUES ($1,$2,NULL,$3) ON CONFLICT (org_id,email) DO UPDATE SET role=EXCLUDED.role RETURNING email, role, created_at', [orgId, email, role]);
    return res.json({ member: row.rows[0], note: 'Member staged in the workspace roster. An invitation email is not sent by this action; share your sign-in link separately.' });
  }

  if (action === 'switch') {
    const orgId = String(b.org_id || '');
    const available = await db.query('SELECT 1 FROM org_members WHERE org_id=$1 AND (user_id=$2 OR lower(email)=lower($3))', [orgId, user.id, user.email]);
    if (!available.rows.length) return res.status(403).json({ error: 'You are not a member of that workspace.' });
    await db.query('UPDATE profiles SET active_org=$2 WHERE user_id=$1', [user.id, orgId]);
    return res.json({ ok: true, active_org: orgId });
  }
  return res.status(400).json({ error: 'Unsupported workspace action.' });
}