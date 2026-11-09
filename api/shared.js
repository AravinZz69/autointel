import { db } from 'hatchable';

export const access = 'public';
export const methods = ['GET'];

// Read-only public view of a report the owner chose to share. Token is unguessable; owner can revoke any time.
export default async function (req, res) {
  const t = String(req.query.t || '');
  if (!/^[0-9a-f]{32}$/.test(t)) return res.status(400).json({ error: 'bad link' });
  const r = (await db.query('SELECT audience, content, created_at FROM reports WHERE share_token=$1', [t])).rows[0];
  if (!r) return res.status(404).json({ error: 'This link is invalid or sharing was turned off.' });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ audience: r.audience, content: r.content, created_at: r.created_at });
}