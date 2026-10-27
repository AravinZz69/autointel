import { db } from 'hatchable';
import { getProvider, normalizeReg, REG_RE } from 'lib/provider.js';
import { audit } from 'lib/audit.js';

export const access = 'user';
export const methods = ['POST'];

export default async function (req, res) {
  const reg = normalizeReg(req.body && req.body.reg);
  if (!REG_RE.test(reg)) return res.status(400).json({ error: 'Invalid registration number. Example: TS09AB1234' });
  const provider = getProvider();
  const started = Date.now();
  try {
    const data = await provider.lookup(reg);
    const retrievedAt = new Date().toISOString();
    const normalizedReg = normalizeReg(data.reg_no || reg);
    const issues = [];
    if (normalizedReg !== reg) issues.push('Registration number from provider does not match the requested number.');
    for (const key of ['make', 'model', 'fuel', 'mfg_year']) if (data[key] === null || data[key] === undefined || data[key] === '') issues.push('Missing field: ' + key);
    for (const key of ['rc_expiry', 'insurance_expiry', 'puc_expiry', 'fitness_expiry', 'road_tax_expiry']) {
      if (data[key] && !/^\d{4}-\d{2}-\d{2}$/.test(String(data[key]))) issues.push('Invalid date format: ' + key);
    }
    const latency = Date.now() - started;
    await db.query('INSERT INTO provider_logs (provider, reg_no, ok, latency_ms) VALUES ($1,$2,$3,$4)', [provider.name, reg, issues.length === 0, latency]);
    await audit(req, 'provider.lookup', 'vehicle', reg, { provider: provider.name, issue_count: issues.length, latency_ms: latency });
    return res.json({
      ...data,
      reg_no: reg,
      provider: provider.name,
      retrieved_at: retrievedAt,
      data_issues: issues,
      source: 'synthetic',
      verified: false,
      verification_note: 'Generated demo data; not an official or independently verified vehicle record.'
    });
  } catch (err) {
    const latency = Date.now() - started;
    try { await db.query('INSERT INTO provider_logs (provider, reg_no, ok, error, latency_ms) VALUES ($1,$2,false,$3,$4)', [provider.name, reg, String(err.message || err).slice(0, 180), latency]); } catch (_) {}
    console.error('Vehicle data provider failed', { provider: provider.name, latency_ms: latency });
    return res.status(502).json({ error: 'Vehicle data provider is temporarily unavailable. You can enter vehicle details manually.' });
  }
}