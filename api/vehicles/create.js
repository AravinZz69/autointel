import { db } from 'hatchable';
import { fetchVehicle, normalizeReg, REG_RE } from 'lib/provider.js';
import { insertVehicle } from 'lib/vehicles.js';
import { VEH_COLS } from 'lib/rules.js';
import { audit, scope, canWrite } from 'lib/audit.js';

export const access = 'user';
export const methods = ['POST'];

export default async function (req, res) {
  const sc = await scope(req);
  if (!canWrite(sc)) return res.status(403).json({ error: 'Your role in this workspace is read-only' });
  const b = req.body || {};
  if (Array.isArray(b.regs)) {
    const out = { added: 0, skipped: [], invalid: [], failed: [] };
    for (const raw of b.regs.slice(0, 50)) {
      const reg = normalizeReg(raw);
      if (!REG_RE.test(reg)) { out.invalid.push(String(raw).slice(0, 20)); continue; }
      try {
        const r = await fetchVehicle(reg);
        const id = await insertVehicle(sc, r.data, r);
        if (id) out.added++; else out.skipped.push(reg);
      } catch (e) { out.failed.push(reg); }
    }
    await audit(req, 'vehicle.bulk_add', 'vehicle', null, { added: out.added, failed: out.failed.length });
    return res.json(out);
  }
  const reg = normalizeReg(b.reg_no);
  if (!REG_RE.test(reg)) return res.status(400).json({ error: 'Invalid registration number' });
  let meta = {};
  if (b.source === 'synthetic') { try { meta = await fetchVehicle(reg); } catch (e) { meta = {}; } }
  const id = await insertVehicle(sc, { ...b, reg_no: reg }, meta);
  if (!id) return res.status(409).json({ error: 'This vehicle is already in this workspace' });
  await audit(req, 'vehicle.create', 'vehicle', id, { reg, workspace: sc.org ? 'org' : 'personal' });
  res.json((await db.query(`SELECT ${VEH_COLS} FROM vehicles WHERE id=$1`, [id])).rows[0]);
}