import { db } from 'hatchable';
import { VEH_COLS, evaluate } from 'lib/rules.js';

export const access = 'user';
export const methods = ['GET'];

export default async function (req, res) {
  const { rows } = await db.query(`SELECT ${VEH_COLS} FROM vehicles WHERE owner_id = $1 ORDER BY created_at DESC LIMIT 500`, [req.user.id]);
  res.json(rows.map(v => ({ ...v, health: evaluate(v) })));
}