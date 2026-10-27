import { db } from 'hatchable';

export async function audit(req, action, entity, entityId, meta) {
  try {
    const ip = (req.headers && (req.headers['x-forwarded-for'] || req.headers['x-real-ip'])) || null;
    await db.query(
      'INSERT INTO audit_events (user_id, action, entity, entity_id, meta, ip) VALUES ($1,$2,$3,$4,$5,$6)',
      [req.user ? req.user.id : null, action, entity || null, entityId ? String(entityId) : null, JSON.stringify(meta || {}), ip]
    );
  } catch (e) { /* audit must never break the request */ }
}

export async function getProfile(req) {
  const { rows } = await db.query(
    'INSERT INTO profiles (user_id, email) VALUES ($1,$2) ON CONFLICT (user_id) DO UPDATE SET email = EXCLUDED.email RETURNING user_id, email, role, org_name',
    [req.user.id, req.user.email || null]
  );
  return rows[0];
}

export const ROLES = ['consumer', 'dealer', 'insurance', 'service'];