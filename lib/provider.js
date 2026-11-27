// Vehicle Data Provider Gateway: many providers, one normalised schema. Synthetic data only; swap in authorised APIs later.
import { db } from 'hatchable';
import { getSetting } from 'lib/settings.js';
import { DATE_FIELDS } from 'lib/rules.js';

export const REG_RE = /^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$/;
export const FUELS = ['Petrol', 'Diesel', 'Electric', 'CNG', 'LPG', 'Hybrid'];
export const normalizeReg = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
const CATALOG = [['Maruti Suzuki', 'Swift', 'VXi', 'Petrol'], ['Maruti Suzuki', 'Baleno', 'Delta', 'Petrol'], ['Hyundai', 'Creta', 'SX', 'Diesel'], ['Hyundai', 'i20', 'Sportz', 'Petrol'], ['Tata', 'Nexon', 'XZ+', 'Diesel'], ['Tata', 'Punch', 'Adventure', 'Petrol'], ['Mahindra', 'XUV700', 'AX5', 'Diesel'], ['Honda', 'City', 'V', 'Petrol'], ['Toyota', 'Innova Crysta', 'GX', 'Diesel'], ['Kia', 'Seltos', 'HTX', 'Petrol'], ['Tata', 'Nexon EV', 'Empowered', 'Electric'], ['Royal Enfield', 'Classic 350', 'Signals', 'Petrol']];
const COLORS = ['White', 'Silver', 'Grey', 'Black', 'Red', 'Blue'];
const INSURERS = ['ICICI Lombard', 'HDFC ERGO', 'Bajaj Allianz', 'New India Assurance', 'Tata AIG'];
const NAMES = ['Anil Sharma', 'Ravi Reddy', 'Kavya Iyer', 'Sana Khan', 'Mehul Patel', 'Priya Nair'];
const FINANCERS = ['HDFC Bank', 'SBI Card & Finance', 'Mahindra Finance'];
const OFFENCES = ['Over-speeding', 'Signal violation', 'No helmet / seatbelt', 'Wrong parking'];
const addDays = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

function truth(reg) {
  const h = hash(reg);
  const [make, model, variant, fuel] = CATALOG[h % CATALOG.length];
  const o = (n, s) => (h >>> n) % s;
  const year = 2012 + (h % 13);
  const challans = Array.from({ length: h % 3 }, (_, i) => ({ ref: 'CH' + String((h % 99999) + i * 7).padStart(5, '0'), offence: OFFENCES[(h >>> i) % 4], amount: [500, 1000, 1500, 2000][(h >>> (i + 1)) % 4], issued_on: addDays(-(((h >>> (i + 2)) % 300) + 5)), status: 'pending' }));
  return {
    make, model, variant, fuel, color: COLORS[o(3, 6)], mfg_year: year, owner_name: NAMES[o(5, 6)], odometer: 8000 + (h % 90000), insurance_provider: INSURERS[o(7, 5)],
    insurance_expiry: addDays(o(2, 420) - 60), puc_expiry: addDays(o(4, 300) - 45), rc_expiry: addDays(900 + o(6, 3000)), fitness_expiry: addDays(o(8, 1200) - 20), road_tax_expiry: addDays(200 + o(10, 2500)),
    reg_date: `${year}-${String(1 + o(3, 12)).padStart(2, '0')}-${String(1 + o(5, 28)).padStart(2, '0')}`,
    financer: h % 4 === 0 ? FINANCERS[h % 3] : null, blacklisted: h % 37 === 0, challans, h,
  };
}
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : null);

const providerA = {
  name: 'provider-a',
  async fetch(reg) {
    const t = truth(reg);
    if (t.h % 7 === 0) throw new Error('unavailable: upstream 503');
    return { registration: reg, manufacturer: t.make, model_name: t.model, variant_name: t.variant, fuel_type: t.fuel.toUpperCase(), colour: t.color, year_of_manufacture: t.mfg_year, registered_owner: t.owner_name, odometer_reading: t.odometer, insurer: t.insurance_provider, insurance_valid_upto: t.insurance_expiry, puc_valid_upto: t.puc_expiry, rc_valid_upto: t.rc_expiry, fitness_valid_upto: t.fitness_expiry, tax_valid_upto: t.road_tax_expiry, registration_date: t.reg_date, hypothecation: t.financer, blacklist_status: t.blacklisted ? 'BLACKLISTED' : 'CLEAR', pending_challans: t.challans };
  },
  normalize: (r) => ({ vehicle: { make: r.manufacturer, model: r.model_name, variant: r.variant_name, fuel: cap(r.fuel_type), color: r.colour, mfg_year: r.year_of_manufacture, owner_name: r.registered_owner, odometer: r.odometer_reading, insurance_provider: r.insurer, insurance_expiry: r.insurance_valid_upto, puc_expiry: r.puc_valid_upto, rc_expiry: r.rc_valid_upto, fitness_expiry: r.fitness_valid_upto, road_tax_expiry: r.tax_valid_upto, reg_date: r.registration_date, financer: r.hypothecation || null, blacklisted: r.blacklist_status === 'BLACKLISTED' }, challans: r.pending_challans || [] }),
};

const providerB = {
  name: 'provider-b',
  async fetch(reg) {
    const t = truth(reg);
    if (t.h % 11 === 0) throw new Error('not_found: record unavailable');
    const drift = t.h % 5 === 0;
    return { regNo: reg, vehicle: { make: t.make, model: t.model, variant: t.variant, fuel: t.fuel, color: drift ? 'Grey' : t.color, mfgYear: t.mfg_year, ownerName: t.owner_name }, usage: { odometerKm: drift ? t.odometer + 1200 : t.odometer }, compliance: { insurance: { company: t.insurance_provider, expiry: t.insurance_expiry }, puc: { expiry: t.puc_expiry }, rc: { expiry: t.rc_expiry }, fitness: { expiry: t.fitness_expiry }, roadTax: { expiry: t.road_tax_expiry } } };
  },
  normalize: (r) => ({ vehicle: { make: r.vehicle.make, model: r.vehicle.model, variant: r.vehicle.variant, fuel: cap(r.vehicle.fuel), color: r.vehicle.color, mfg_year: r.vehicle.mfgYear, owner_name: r.vehicle.ownerName, odometer: r.usage.odometerKm, insurance_provider: r.compliance.insurance.company, insurance_expiry: r.compliance.insurance.expiry, puc_expiry: r.compliance.puc.expiry, rc_expiry: r.compliance.rc.expiry, fitness_expiry: r.compliance.fitness.expiry, road_tax_expiry: r.compliance.roadTax.expiry }, challans: [] }),
};

export const PROVIDERS = { 'provider-a': providerA, 'provider-b': providerB };
const COMPARE = ['make', 'model', 'fuel', 'color', 'mfg_year', 'odometer', 'owner_name', 'insurance_provider', ...DATE_FIELDS];
const withTimeout = (promise, ms) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('timeout after ' + ms + 'ms')), ms);
  Promise.resolve(promise).then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
});

async function log(provider, reg, ok, error, ms) {
  try { await db.query('INSERT INTO provider_logs (provider, reg_no, ok, error, latency_ms) VALUES ($1,$2,$3,$4,$5)', [provider, reg, ok, error, ms]); } catch (e) { /* non-fatal */ }
}

export async function fetchVehicle(reg) {
  const order = await getSetting('providers', ['provider-a', 'provider-b']);
  const got = [], tried = [];
  for (const name of order) {
    const p = PROVIDERS[name];
    if (!p) continue;
    const t0 = Date.now();
    try {
      const raw = await withTimeout(p.fetch(reg), 3000);
      got.push({ name, ...p.normalize(raw) });
      tried.push({ provider: name, ok: true });
      await log(name, reg, true, null, Date.now() - t0);
    } catch (e) {
      const msg = String(e.message || e).slice(0, 120);
      tried.push({ provider: name, ok: false, error: msg });
      await log(name, reg, false, msg, Date.now() - t0);
    }
  }
  if (!got.length) { const err = new Error('No provider could return this vehicle (' + tried.map((t) => t.provider + ': ' + t.error).join('; ') + '). Enter details manually.'); err.status = 502; throw err; }
  const [first, ...rest] = got;
  const data = { ...first.vehicle };
  const issues = [];
  for (const r of rest) {
    for (const k of COMPARE) {
      const a = first.vehicle[k], b = r.vehicle[k];
      if (a != null && b != null && String(a) !== String(b)) issues.push({ field: k, severity: 'conflict', msg: `Providers disagree on ${k}: ${first.name} says "${a}", ${r.name} says "${b}"` });
    }
    for (const k of Object.keys(r.vehicle)) if (data[k] == null && r.vehicle[k] != null) data[k] = r.vehicle[k];
  }
  return { data: { ...data, reg_no: reg, source: 'synthetic' }, challans: first.challans, provider: first.name, retrieved_at: new Date().toISOString(), tried, issues };
}

export function validate(v) {
  const out = [], y = new Date().getFullYear();
  if (v.mfg_year && (v.mfg_year < 1980 || v.mfg_year > y + 1)) out.push({ field: 'mfg_year', severity: 'error', msg: 'Manufacturing year ' + v.mfg_year + ' is outside the valid range' });
  if (v.odometer !== null && v.odometer !== undefined && (v.odometer < 0 || v.odometer > 1500000)) out.push({ field: 'odometer', severity: 'error', msg: 'Odometer reading looks implausible' });
  if (v.fuel && !FUELS.includes(v.fuel)) out.push({ field: 'fuel', severity: 'warning', msg: 'Unrecognised fuel type: ' + v.fuel });
  if (v.mfg_year && v.rc_expiry && Number(String(v.rc_expiry).slice(0, 4)) < v.mfg_year) out.push({ field: 'rc_expiry', severity: 'error', msg: 'RC validity ends before the manufacture year' });
  if (v.reg_date && v.mfg_year && Number(String(v.reg_date).slice(0, 4)) < v.mfg_year) out.push({ field: 'reg_date', severity: 'error', msg: 'Registration date is before the manufacture year' });
  if (v.insurance_expiry && !v.insurance_provider) out.push({ field: 'insurance_provider', severity: 'warning', msg: 'Insurance date present but insurer is missing' });
  return out;
}