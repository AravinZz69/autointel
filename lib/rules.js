// Rules engine: verified data in -> status, score, flags out. The LLM never decides these.
export const VEH_COLS = "id, owner_id, reg_no, make, model, variant, fuel, color, mfg_year, owner_name, odometer, insurance_provider, source, verified, notes, created_at, to_char(rc_expiry,'YYYY-MM-DD') AS rc_expiry, to_char(insurance_expiry,'YYYY-MM-DD') AS insurance_expiry, to_char(puc_expiry,'YYYY-MM-DD') AS puc_expiry, to_char(fitness_expiry,'YYYY-MM-DD') AS fitness_expiry, to_char(road_tax_expiry,'YYYY-MM-DD') AS road_tax_expiry";

export const DATE_FIELDS = ['rc_expiry', 'insurance_expiry', 'puc_expiry', 'fitness_expiry', 'road_tax_expiry'];

export function daysUntil(d) {
  if (!d) return null;
  const t = new Date(String(d).slice(0, 10) + 'T00:00:00Z').getTime();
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
  if (!v.verified) flags.push('Data source is ' + (v.source || 'manual') + ' and not independently verified');
  score = Math.max(0, score);
  const grade = score >= 85 ? 'Healthy' : score >= 60 ? 'Needs attention' : 'At risk';
  return { score, grade, items, flags };
}