// Vehicle Data Provider Gateway. Swap `providers` entries for authorised APIs later; callers never change.
// Only synthetic data is generated here. No scraping, no government-portal access.
export const REG_RE = /^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$/;

export function normalizeReg(s) {
  return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function hash(s) {
  let h = 2166136261;
  for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

const CATALOG = [
  ['Maruti Suzuki', 'Swift', 'VXi', 'Petrol'], ['Maruti Suzuki', 'Baleno', 'Delta', 'Petrol'],
  ['Hyundai', 'Creta', 'SX', 'Diesel'], ['Hyundai', 'i20', 'Sportz', 'Petrol'],
  ['Tata', 'Nexon', 'XZ+', 'Diesel'], ['Tata', 'Punch', 'Adventure', 'Petrol'],
  ['Mahindra', 'XUV700', 'AX5', 'Diesel'], ['Honda', 'City', 'V', 'Petrol'],
  ['Toyota', 'Innova Crysta', 'GX', 'Diesel'], ['Kia', 'Seltos', 'HTX', 'Petrol'],
  ['Tata', 'Nexon EV', 'Empowered', 'Electric'], ['Royal Enfield', 'Classic 350', 'Signals', 'Petrol'],
];
const COLORS = ['White', 'Silver', 'Grey', 'Black', 'Red', 'Blue'];
const INSURERS = ['ICICI Lombard', 'HDFC ERGO', 'Bajaj Allianz', 'New India Assurance', 'Tata AIG'];
const NAMES = ['A. Sharma', 'R. Reddy', 'K. Iyer', 'S. Khan', 'M. Patel', 'P. Nair'];

function addDays(n) {
  return new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
}

const mock = {
  name: 'mock-provider',
  async lookup(reg) {
    const h = hash(reg);
    const [make, model, variant, fuel] = CATALOG[h % CATALOG.length];
    const year = 2012 + (h % 13);
    const offs = (n, spread) => ((h >>> n) % spread);
    return {
      reg_no: reg, make, model, variant, fuel,
      color: COLORS[(h >>> 3) % COLORS.length],
      mfg_year: year,
      owner_name: NAMES[(h >>> 5) % NAMES.length],
      odometer: 8000 + (h % 90000),
      insurance_provider: INSURERS[(h >>> 7) % INSURERS.length],
      insurance_expiry: addDays(offs(2, 420) - 60),
      puc_expiry: addDays(offs(4, 300) - 45),
      rc_expiry: addDays(900 + offs(6, 3000)),
      fitness_expiry: addDays(offs(8, 1200) - 20),
      road_tax_expiry: addDays(200 + offs(10, 2500)),
      source: 'synthetic',
      verified: false,
    };
  },
};

export const providers = { mock };
export function getProvider() { return providers.mock; }