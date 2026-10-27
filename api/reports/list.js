import { db } from 'hatchable';

export const access = 'user';
export const methods = ['GET'];

export default async function (req, res) {
  const { rows } = await db.query(`SELECT r.id, r.vehicle_id, r.audience, r.created_at,
    v.reg_no, v.make, v.model
    FROM reports r JOIN vehicles v ON v.id=r.vehicle_id
    WHERE r.owner_id=$1 AND v.owner_id=$1
    ORDER BY r.created_at DESC LIMIT 500`, [req.user.id]);
  res.json({ reports: rows });
}