import { db, email } from 'hatchable';
import { VEH_COLS, evaluate } from 'lib/rules.js';

export const access = 'scheduler';
export const schedule = '0 3 * * *';

// Daily: email each owner a digest of items that newly crossed 30 / 7 / 1 day (or expired today). Dedupe via reminders table.
export default async function (req, res) {
  const { rows } = await db.query(`SELECT ${VEH_COLS}, (SELECT email FROM profiles p WHERE p.user_id = vehicles.owner_id) AS owner_email FROM vehicles LIMIT 5000`);
  const byOwner = new Map();
  for (const v of rows) {
    if (!v.owner_email) continue;
    for (const i of evaluate(v).items) {
      if (i.days === null) continue;
      const bucket = i.days < 0 ? (i.days === -1 ? 'expired' : null) : i.days <= 1 ? '1d' : i.days <= 7 ? '7d' : i.days <= 30 ? '30d' : null;
      if (!bucket) continue;
      const ins = await db.query('INSERT INTO reminders (vehicle_id, owner_id, kind, due_date) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id', [v.id, v.owner_id, i.key + ':' + bucket, i.date]);
      if (!ins.rows[0]) continue;
      if (!byOwner.has(v.owner_email)) byOwner.set(v.owner_email, []);
      byOwner.get(v.owner_email).push(`<li><b>${v.reg_no}</b> (${v.make} ${v.model}): ${i.label} ${i.days < 0 ? 'has expired' : 'expires in ' + i.days + ' day(s)'} (${i.date})</li>`);
    }
  }
  let sent = 0;
  for (const [to, items] of byOwner) {
    await email.send({ to, subject: 'AutoIntel: ' + items.length + ' vehicle reminder(s)', html: '<p>Hi, these vehicle items need your attention:</p><ul>' + items.join('') + '</ul><p>Open AutoIntel to review.</p>' });
    sent++;
  }
  res.json({ owners: sent });
}