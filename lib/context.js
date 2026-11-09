import { db } from 'hatchable';
import { evaluate } from 'lib/rules.js';
import { analyzeLogs } from 'lib/insights.js';
import { estimateValue } from 'lib/valuation.js';
import { slim } from 'lib/advisor.js';

// Build the verified fact sheet the AI is allowed to see for one vehicle.
export async function factsFor(v, cfg) {
  const [logs, ch] = await Promise.all([
    db.query("SELECT kind, to_char(log_date,'YYYY-MM-DD') AS log_date, odometer, amount, litres FROM vehicle_logs WHERE vehicle_id=$1 ORDER BY log_date DESC LIMIT 300", [v.id]),
    db.query("SELECT count(*)::int AS n FROM challans WHERE vehicle_id=$1 AND status='pending'", [v.id]),
  ]);
  const health = evaluate(v, cfg);
  const ins = analyzeLogs(v, logs.rows, cfg);
  ins.anomalies.forEach((a) => health.flags.push(a));
  const facts = slim(v, health, { challans: ch.rows[0].n, anomalies: ins.anomalies, service: ins.service, value: estimateValue(v) });
  facts.today = new Date().toISOString().slice(0, 10);
  return { facts, health, ins };
}