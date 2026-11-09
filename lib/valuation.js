// Indicative resale estimate. Heuristic depreciation, NOT a market quote.
const PRICE = { Swift: 650000, Baleno: 700000, Creta: 1300000, i20: 750000, Nexon: 1000000, Punch: 700000, XUV700: 1700000, City: 1250000, 'Innova Crysta': 2100000, Seltos: 1250000, 'Nexon EV': 1500000, 'Classic 350': 200000 };

export function estimateValue(v) {
  if (!v.mfg_year) return null;
  const age = Math.max(0, new Date().getFullYear() - v.mfg_year);
  const base = PRICE[v.model] || 900000;
  let val = base * Math.pow(0.88, age);
  if (v.odometer != null) val -= (v.odometer - age * 10000) * (base > 500000 ? 1.5 : 0.4);
  if (v.blacklisted) val *= 0.5;
  val = Math.max(base * 0.12, val);
  const r = (n) => Math.round(n / 1000) * 1000;
  return { low: r(val * 0.92), mid: r(val), high: r(val * 1.08), basis: 'Heuristic from age, odometer and typical new price. Not a market quote.' };
}