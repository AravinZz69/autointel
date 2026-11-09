import { db } from 'hatchable';
import { DATE_FIELDS } from 'lib/rules.js';
import { validate } from 'lib/provider.js';

const TEXT = ['make', 'model', 'variant', 'fuel', 'color', 'owner_name', 'insurance_provider', 'financer', 'notes', 'customer_name', 'customer_phone'];
const DATES = ['reg_date', ...DATE_FIELDS];
const clean = (s) => (s === undefined || s === null || s === '' ? null : String(s).slice(0, 120));
const date = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? s : null);
const int = (s) => { const n = parseInt(s); return Number.isFinite(n) ? n : null; };

export async function insertVehicle(sc, d, meta) {
  meta = meta || {};
  const cols = ['owner_id', 'reg_no'], vals = [sc.id, d.reg_no];
  const add = (c, v) => { cols.push(c); vals.push(v); };
  TEXT.forEach((k) => add(k, clean(d[k])));
  add('mfg_year', int(d.mfg_year)); add('odometer', int(d.odometer));
  DATES.forEach((k) => add(k, date(d[k])));
  add('source', d.source === 'synthetic' ? 'synthetic' : 'manual'); add('verified', false); add('blacklisted', d.blacklisted === true || d.blacklisted === 'true');
  add('provider', meta.provider || null); add('retrieved_at', meta.retrieved_at || null);
  add('data_issues', JSON.stringify([...(meta.issues || []), ...validate({ ...d, mfg_year: int(d.mfg_year), odometer: int(d.odometer) })]));
  const sql = `INSERT INTO vehicles (${cols.join(',')}) VALUES (${cols.map((_, i) => '$' + (i + 1)).join(',')}) ON CONFLICT (owner_id, reg_no) DO NOTHING RETURNING id`;
  const r = await db.query(sql, vals);
  const id = r.rows[0] ? r.rows[0].id : null;
  if (id) for (const c of meta.challans || []) {
    await db.query("INSERT INTO challans (vehicle_id, owner_id, ref, offence, amount, issued_on, status, source) VALUES ($1,$2,$3,$4,$5,$6,'pending','synthetic')", [id, sc.id, c.ref, c.offence, c.amount, c.issued_on]);
  }
  return id;
}