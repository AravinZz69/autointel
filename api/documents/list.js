import { db } from 'hatchable';

export const access = 'user';
export const methods = ['GET'];

export default async function (req, res) {
  const { rows } = await db.query(`SELECT d.id, d.vehicle_id, d.doc_type, d.filename,
    d.extracted, d.confidence, d.field_confidence, d.mismatches, d.status, d.created_at, v.reg_no
    FROM documents d JOIN vehicles v ON v.id=d.vehicle_id
    WHERE d.owner_id=$1 AND v.owner_id=$1
    ORDER BY d.created_at DESC LIMIT 1000`, [req.user.id]);
  res.json({ documents: rows });
}