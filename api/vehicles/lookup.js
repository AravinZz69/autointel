import { fetchVehicle, normalizeReg, REG_RE, validate } from 'lib/provider.js';
import { rtoInfo, maskName } from 'lib/rules.js';
import { audit } from 'lib/audit.js';

export const access = 'user';
export const methods = ['POST'];

export default async function (req, res) {
  const reg = normalizeReg(req.body && req.body.reg);
  if (!REG_RE.test(reg)) return res.status(400).json({ error: 'Invalid registration number. Example: TS09AB1234' });
  try {
    const r = await fetchVehicle(reg);
    await audit(req, 'provider.lookup', 'vehicle', reg, { provider: r.provider, tried: r.tried.length });
    res.json({ ...r.data, owner_masked: maskName(r.data.owner_name), rto: rtoInfo(reg), provider: r.provider, retrieved_at: r.retrieved_at, tried: r.tried, challans: r.challans, issues: [...r.issues, ...validate(r.data)] });
  } catch (e) {
    await audit(req, 'provider.lookup_failed', 'vehicle', reg, { error: String(e.message).slice(0, 200) });
    res.status(e.status || 500).json({ error: e.message });
  }
}