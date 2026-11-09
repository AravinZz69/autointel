// Derive mileage, spend, odometer anomalies and service-due from the user's logs.
export function analyzeLogs(v, logs, cfg) {
  const odo = logs.filter((l) => l.odometer != null).sort((a, b) => (a.log_date < b.log_date ? -1 : a.log_date > b.log_date ? 1 : 0));
  const anomalies = [];
  for (let i = 1; i < odo.length; i++) if (odo[i].odometer < odo[i - 1].odometer) anomalies.push(`Odometer fell from ${odo[i - 1].odometer} km (${odo[i - 1].log_date}) to ${odo[i].odometer} km (${odo[i].log_date}). Possible tampering or entry error.`);
  const maxOdo = odo.length ? Math.max(...odo.map((l) => l.odometer)) : null;
  if (maxOdo !== null && v.odometer != null && v.odometer < maxOdo) anomalies.push(`Vehicle odometer (${v.odometer} km) is lower than a logged reading (${maxOdo} km).`);
  const fuel = odo.filter((l) => l.kind === 'fuel' && l.litres > 0);
  const eff = [];
  for (let i = 1; i < fuel.length; i++) { const km = fuel[i].odometer - fuel[i - 1].odometer; if (km > 0) eff.push(km / Number(fuel[i].litres)); }
  const mileage = eff.length ? Math.round((eff.reduce((a, b) => a + b, 0) / eff.length) * 10) / 10 : null;
  const byKind = {}, byMonth = {};
  let total = 0;
  for (const l of logs) {
    const a = Number(l.amount) || 0; total += a;
    byKind[l.kind] = (byKind[l.kind] || 0) + a;
    const m = String(l.log_date).slice(0, 7); byMonth[m] = (byMonth[m] || 0) + a;
  }
  const months = Object.keys(byMonth).sort().slice(-6).map((m) => ({ month: m, amount: Math.round(byMonth[m]) }));
  const span = odo.length > 1 ? odo[odo.length - 1].odometer - odo[0].odometer : 0;
  const lastService = logs.filter((l) => l.kind === 'service').sort((a, b) => (a.log_date < b.log_date ? 1 : -1))[0];
  let service = { status: 'unknown', msg: 'No service record yet. Log a service to get reminders.' };
  if (lastService) {
    const cur = Math.max(v.odometer || 0, maxOdo || 0);
    const kmSince = lastService.odometer != null ? cur - lastService.odometer : null;
    const mSince = Math.floor((Date.now() - new Date(lastService.log_date + 'T00:00:00Z').getTime()) / (30.4 * 86400000));
    const due = (kmSince !== null && kmSince >= cfg.service_km) || mSince >= cfg.service_months;
    service = { status: due ? 'due' : 'ok', msg: due ? `Service due: ${kmSince !== null ? kmSince + ' km' : ''} ${mSince} months since last service (${lastService.log_date}).` : `Last service ${lastService.log_date}. Next due around ${cfg.service_km} km or ${cfg.service_months} months.`, last: lastService.log_date };
  }
  return { anomalies, mileage_kmpl: mileage, total_spend: Math.round(total), by_kind: byKind, months, cost_per_km: span > 0 ? Math.round((total / span) * 100) / 100 : null, service };
}