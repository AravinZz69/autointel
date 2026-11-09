export const DEFAULT_RULES = {
  due_soon_days: 30,
  required_documents: ['insurance','puc','rc','fitness','road_tax','permit'],
  penalties: { expired_critical: 30, expired_other: 15, due_soon: 8, unknown: 5, conflict: 3, blacklisted: 40 },
  service_km: 10000,
  service_months: 12,
  permit_expiry: null,
};
export const DATE_FIELDS = ['rc_expiry', 'insurance_expiry', 'puc_expiry', 'fitness_expiry', 'road_tax_expiry', 'permit_expiry'];
const D = (c) => `to_char(${c},'YYYY-MM-DD') AS ${c}`;
export const VEH_COLS = ['id', 'owner_id', 'reg_no', 'make', 'model', 'variant', 'fuel', 'color', 'mfg_year', 'owner_name', 'odometer', 'insurance_provider', 'financer', 'blacklisted', 'source', 'verified', 'notes', 'provider', 'retrieved_at', 'customer_name', 'customer_phone', 'follow_up', 'follow_up_note', 'data_issues', 'created_at', D('reg_date'), ...DATE_FIELDS.map(D)].join(', ');
export const REQUIRED = ['make', 'model', 'fuel', 'mfg_year', 'owner_name', 'odometer', 'insurance_provider', ...DATE_FIELDS];

const STATES = { AN: 'Andaman & Nicobar', AP: 'Andhra Pradesh', AR: 'Arunachal Pradesh', AS: 'Assam', BR: 'Bihar', CG: 'Chhattisgarh', CH: 'Chandigarh', DD: 'Daman & Diu', DL: 'Delhi', DN: 'Dadra & Nagar Haveli', GA: 'Goa', GJ: 'Gujarat', HP: 'Himachal Pradesh', HR: 'Haryana', JH: 'Jharkhand', JK: 'Jammu & Kashmir', KA: 'Karnataka', KL: 'Kerala', LA: 'Ladakh', LD: 'Lakshadweep', MH: 'Maharashtra', ML: 'Meghalaya', MN: 'Manipur', MP: 'Madhya Pradesh', MZ: 'Mizoram', NL: 'Nagaland', OD: 'Odisha', OR: 'Odisha', PB: 'Punjab', PY: 'Puducherry', RJ: 'Rajasthan', SK: 'Sikkim', TN: 'Tamil Nadu', TR: 'Tripura', TS: 'Telangana', UK: 'Uttarakhand', UP: 'Uttar Pradesh', WB: 'West Bengal' };
export function rtoInfo(reg) {
  const m = /^([A-Z]{2})([0-9]{1,2})/.exec(reg || '');
  return m ? { code: m[1] + m[2], state: STATES[m[1]] || m[1] } : null;
}
export function maskName(n) {
  return n ? String(n).split(' ').map((w) => (w.length <= 1 ? w : w[0] + '*'.repeat(Math.min(w.length - 1, 5)))).join(' ') : n;
}

export function daysUntil(d) {
  if (!d) return null;
  const t = new Date(String(d).slice(0, 10) + 'T00:00:00Z').getTime();
  const n = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z').getTime();
  return Math.round((t - n) / 86400000);
}

const ITEMS = [['insurance_expiry', 'Insurance', true, 'insurance'], ['puc_expiry', 'PUC certificate', true, 'puc'], ['rc_expiry', 'RC validity', false, 'rc'], ['fitness_expiry', 'Fitness certificate', false, 'fitness'], ['road_tax_expiry', 'Road tax', false, 'road_tax'], ['permit_expiry', 'Permit', false, 'permit']];

export function evaluate(v, cfg) {
  cfg = cfg || DEFAULT_RULES;
  const P = { ...DEFAULT_RULES.penalties, ...(cfg.penalties || {}) };
  const soon = cfg.due_soon_days || 30;
  const requiredDocs = Array.isArray(cfg.required_documents) ? cfg.required_documents : DEFAULT_RULES.required_documents;
  const activeItems = ITEMS.filter(([, , , code]) => requiredDocs.includes(code));
  const fieldByDoc = { insurance:'insurance_expiry', puc:'puc_expiry', rc:'rc_expiry', fitness:'fitness_expiry', road_tax:'road_tax_expiry', permit:'permit_expiry' };
  const requiredFields = ['make','model','fuel','mfg_year','owner_name','odometer','insurance_provider',...requiredDocs.map(x=>fieldByDoc[x]).filter(Boolean)];
  let score = 100;
  const items = [], flags = [];
  for (const [key, label, critical] of activeItems) {
    const days = daysUntil(v[key]);
    let status = 'valid';
    if (days === null) { status = 'unknown'; score -= P.unknown; flags.push(label + ': no date on record, verify manually'); }
    else if (days < 0) { status = 'expired'; score -= critical ? P.expired_critical : P.expired_other; flags.push(label + ' expired ' + Math.abs(days) + ' days ago'); }
    else if (days <= soon) { status = 'due_soon'; score -= P.due_soon; flags.push(label + ' expires in ' + days + ' days'); }
    items.push({ key, label, date: v[key] || null, days, status });
  }
  if (v.blacklisted) { score -= P.blacklisted; flags.push('Provider marks this vehicle as blacklisted'); }
  const issues = Array.isArray(v.data_issues) ? v.data_issues : [];
  score -= Math.min(issues.filter((i) => i.severity === 'conflict').length, 3) * P.conflict;
  issues.forEach((i) => flags.push(i.msg));
  if (!v.verified) flags.push('Data source is ' + (v.source || 'manual') + ' and not confirmed by a document');
  const missing = requiredFields.filter((k) => v[k] === null || v[k] === undefined || v[k] === '');
  score = Math.max(0, Math.round(score));
  return {
    score, grade: score >= 85 ? 'Healthy' : score >= 60 ? 'Needs attention' : 'At risk', items, flags, issues,
    completeness: { pct: requiredFields.length ? Math.round(((requiredFields.length - missing.length) / requiredFields.length) * 100) : 100, missing },
    age: v.mfg_year ? new Date().getFullYear() - v.mfg_year : null,
  };
}