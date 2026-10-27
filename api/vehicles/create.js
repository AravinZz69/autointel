import { db } from 'hatchable';
import { getProvider, normalizeReg, REG_RE } from 'lib/provider.js';
import { VEH_COLS, DATE_FIELDS } from 'lib/rules.js';
import { audit } from 'lib/audit.js';

export const access = 'user';
export const methods = ['POST'];

const TEXT = ['make', 'model', 'variant', 'fuel', 'color', 'owner_name', 'insurance_provider', 'notes'];
const clean = (s) => (s === undefined || s === null || s === '' ? null : String(s).slice(0, 120));
const date = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? s : null);

async function insert(owner, d) {
  const vals = [owner, d.reg_no, ...TEXT.map(k => clean(d[k])), parseInt(d.mfg_year) || null, parseInt(d.odometer) || null, ...DATE_FIELDS.map(k => date(d[k])), d.source === 'synthetic' ? 'synthetic' : 'manual', false];
  const sql = `INSERT INTO vehicles (owner_id, reg_no, ${TEXT.join(', ')}, mfg_year, odometer, ${DATE_FIELDS.join(', ')}, source, verified)
    VALUES ($1,$2,${TEXT.map((_, i) => '$' + (i + 3)).join(',')},$${TEXT.length + 3},$${TEXT.length + 4},${DATE_FIELDS.map((_, i) => '$' + (i + TEXT.length + 5)).join(',')},$${TEXT.length + DATE_FIELDS.length + 5},$${TEXT.length + DATE_FIELDS.length + 6})
    ON CONFLICT (owner_id, reg_no) DO NOTHING RETURNING id`;
  const { rows } = await db.query(sql, vals);
  return rows[0] ? rows[0].id : null;
}

export default async function (req, res) {
  const b = req.body || {};
  // Bulk mode: list of registration numbers, filled by the provider gateway
  if (Array.isArray(b.regs)) {
    const out = { added: 0, skipped: [], invalid: [] };
    for (const raw of b.regs.slice(0, 50)) {
      const reg = normalizeReg(raw);
      if (!REG_RE.test(reg)) { out.invalid.push(String(raw).slice(0, 20)); continue; }
      const id = await insert(req.user.id, await getProvider().lookup(reg));
      if (id) out.added++; else out.skipped.push(reg);
    }
    await audit(req, 'vehicle.bulk_add', 'vehicle', null, { added: out.added });
    return res.json(out);
  }
  const reg = normalizeReg(b.reg_no);
  if (!REG_RE.test(reg)) return res.status(400).json({ error: 'Invalid registration number' });
  const id = await insert(req.user.id, { ...b, reg_no: reg });
  if (!id) return res.status(409).json({ error: 'This vehicle is already in your garage' });
  await audit(req, 'vehicle.create', 'vehicle', id, { reg });
  const { rows } = await db.query(`SELECT ${VEH_COLS} FROM vehicles WHERE id=$1`, [id]);
  res.json(rows[0]);
}