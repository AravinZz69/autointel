// Deterministic status engine: dates and data validation are evaluated here, never delegated to the LLM.
export const VEH_COLS = "id, owner_id, reg_no, make, model, variant, fuel, color, mfg_year, owner_name, odometer, insurance_provider, source, verified, notes, provider, to_char(retrieved_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS retrieved_at, data_issues, customer_name, customer_phone, follow_up, follow_up_note, created_at, updated_at, to_char(rc_expiry,'YYYY-MM-DD') AS rc_expiry, to_char(insurance_expiry,'YYYY-MM-DD') AS insurance_expiry, to_char(puc_expiry,'YYYY-MM-DD') AS puc_expiry, to_char(fitness_expiry,'YYYY-MM-DD') AS fitness_expiry, to_char(road_tax_expiry,'YYYY-MM-DD') AS road_tax_expiry";

export const DATE_FIELDS = ['rc_expiry', 'insurance_expiry', 'puc_expiry', 'fitness_expiry', 'road_tax_expiry'];

export function daysUntil(d) {
  if (!d) return null;
  const t = new Date(String(d).slice(0, 10) + 'T00:00:00Z').getTime();
  if (!Number.isFinite(t)) return null;
  const n = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z').getTime();
  return Math.round((t - n) / 86400000);
}

const ITEMS = [
  ['insurance_expiry', 'Insurance', true],
  ['puc_expiry', 'PUC certificate', true],
  ['rc_expiry', 'RC validity', false],
  ['fitness_expiry', 'Fitness certificate', false],
  ['road_tax_expiry', 'Road tax', false],
];

export function evaluate(v) {
  let score = 100;
  const items = [];
  const flags = [];
  for (const [key, label, critical] of ITEMS) {
    const days = daysUntil(v[key]);
    let status = 'valid';
    if (days === null) { status = 'unknown'; score -= 5; flags.push(label + ': no date on record, verify manually'); }
    else if (days < 0) { status = 'expired'; score -= critical ? 30 : 15; flags.push(label + ' expired ' + Math.abs(days) + ' days ago'); }
    else if (days <= 30) { status = 'due_soon'; score -= 8; flags.push(label + ' expires in ' + days + ' days'); }
    items.push({ key, label, date: v[key] || null, days, status });
  }
  const required = ['make', 'model', 'fuel', 'mfg_year'];
  for (const key of required) {
    if (v[key] === null || v[key] === undefined || v[key] === '') {
      score -= 3;
      flags.push('Missing vehicle field: ' + key);
    }
  }
  if (v.reg_no && !/^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$/.test(String(v.reg_no).replace(/[^A-Z0-9]/g, ''))) {
    score -= 10;
    flags.push('Registration format needs manual validation');
  }
  if (v.mfg_year && (Number(v.mfg_year) < 1950 || Number(v.mfg_year) > new Date().getUTCFullYear() + 1)) {
    score -= 8;
    flags.push('Manufacturing year is outside the expected range');
  }
  if (v.odometer != null && Number(v.odometer) < 0) {
    score -= 10;
    flags.push('Odometer value is invalid');
  }
  if (Array.isArray(v.data_issues)) for (const issue of v.data_issues.slice(0, 20)) flags.push('Provider validation: ' + String(issue).slice(0, 160));
  if (!v.verified) flags.push('Data source is ' + (v.source || 'manual') + ' and not independently verified');
  score = Math.max(0, Math.min(100, score));
  const grade = score >= 85 ? 'Healthy' : score >= 60 ? 'Needs attention' : 'At risk';
  return { score, grade, items, flags };
}