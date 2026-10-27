import { db } from 'hatchable';
import { getProvider, normalizeReg, REG_RE } from 'lib/provider.js';
import { VEH_COLS, DATE_FIELDS } from 'lib/rules.js';
import { audit } from 'lib/audit.js';

export const access = 'user';
export const methods = ['POST'];

const TEXT = ['make', 'model', 'variant', 'fuel', 'color', 'owner_name', 'insurance_provider', 'notes'];
const clean = (s) => (s === undefined || s === null || s === '' ? null : String(s).slice(0, 120));
const date = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? s : null);

async function lookupData(reg) {
  const provider = getProvider();
  const started = Date.now();
  try {
    const data = await provider.lookup(reg);
    const issues = [];
    if (normalizeReg(data.reg_no || reg) !== reg) issues.push('Registration mismatch');
    for (const key of ['make', 'model', 'fuel', 'mfg_year']) if (data[key] === null || data[key] === undefined || data[key] === '') issues.push('Missing field: ' + key);
    const latency = Date.now() - started;
    await db.query('INSERT INTO provider_logs (provider, reg_no, ok, latency_ms) VALUES ($1,$2,$3,$4)', [provider.name, reg, issues.length === 0, latency]);
    return { ...data, provider: provider.name, retrieved_at: new Date().toISOString(), data_issues: issues };
  } catch (err) {
    try { await db.query('INSERT INTO provider_logs (provider, reg_no, ok, error, latency_ms) VALUES ($1,$2,false,$3,$4)', [provider.name, reg, String(err.message || err).slice(0, 180), Date.now() - started]); } catch (_) {}
    throw err;
  }
}

async function insert(owner, d) {
  const vals = [
    owner, d.reg_no, ...TEXT.map(k => clean(d[k])),
    parseInt(d.mfg_year) || null, parseInt(d.odometer) || null,
    ...DATE_FIELDS.map(k => date(d[k])),
    d.source === 'synthetic' ? 'synthetic' : 'manual', false,
    d.provider ? String(d.provider).slice(0, 80) : null,
    d.retrieved_at && !Number.isNaN(Date.parse(d.retrieved_at)) ? new Date(d.retrieved_at).toISOString() : null,
    JSON.stringify(Array.isArray(d.data_issues) ? d.data_issues.slice(0, 30) : [])
  ];
  const cols = ['owner_id', 'reg_no', ...TEXT, 'mfg_year', 'odometer', ...DATE_FIELDS, 'source', 'verified', 'provider', 'retrieved_at', 'data_issues'];
  const placeholders = vals.map((_, i) => '$' + (i + 1) + (i === vals.length - 1 ? '::jsonb' : ''));
  const sql = 'INSERT INTO vehicles (' + cols.join(', ') + ') VALUES (' + placeholders.join(', ') + ') ON CONFLICT (owner_id, reg_no) DO NOTHING RETURNING id';
  const { rows } = await db.query(sql, vals);
  return rows[0] ? rows[0].id : null;
}

export default async function (req, res) {
  const b = req.body || {};
  if (Array.isArray(b.regs)) {
    const out = { added: 0, skipped: [], invalid: [] };
    for (const raw of b.regs.slice(0, 50)) {
      const reg = normalizeReg(raw);
      if (!REG_RE.test(reg)) { out.invalid.push(String(raw).slice(0, 20)); continue; }
      try {
        const data = await lookupData(reg);
        data.source = 'synthetic';
        data.verified = false;
        const id = await insert(req.user.id, data);
        if (id) out.added++; else out.skipped.push(reg);
      } catch (_) {
        out.skipped.push(reg);
      }
    }
    await audit(req, 'vehicle.bulk_add', 'vehicle', null, { added: out.added });
    return res.json(out);
  }
  const reg = normalizeReg(b.reg_no);
  if (!REG_RE.test(reg)) return res.status(400).json({ error: 'Invalid registration number' });
  const payload = { ...b, reg_no: reg };
  if (payload.source === 'synthetic') {
    payload.provider = payload.provider || 'mock-provider';
    payload.retrieved_at = payload.retrieved_at || null;
    payload.verified = false;
  } else {
    payload.source = 'manual';
    payload.provider = null;
    payload.retrieved_at = null;
    payload.data_issues = [];
  }
  const id = await insert(req.user.id, payload);
  if (!id) return res.status(409).json({ error: 'This vehicle is already in your garage' });
  await audit(req, 'vehicle.create', 'vehicle', id, { reg, source: payload.source });
  const { rows } = await db.query('SELECT ' + VEH_COLS + ' FROM vehicles WHERE id=$1', [id]);
  return res.status(201).json(rows[0]);
}