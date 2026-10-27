import { getProvider, normalizeReg, REG_RE } from 'lib/provider.js';
import { audit } from 'lib/audit.js';

export const access = 'user';
export const methods = ['POST'];

export default async function (req, res) {
  const reg = normalizeReg(req.body && req.body.reg);
  if (!REG_RE.test(reg)) return res.status(400).json({ error: 'Invalid registration number. Example: TS09AB1234' });
  const data = await getProvider().lookup(reg);
  await audit(req, 'provider.lookup', 'vehicle', reg, { provider: getProvider().name });
  res.json(data);
}