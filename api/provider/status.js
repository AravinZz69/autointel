import { db } from 'hatchable';

export const access = 'user';
export const methods = ['GET'];

export default async function (req, res) {
  const aggregates = (await db.query(`SELECT provider, count(*)::int AS requests,
    count(*) FILTER (WHERE ok)::int AS successful,
    max(created_at) AS last_retrieved,
    avg(latency_ms)::int AS avg_latency_ms
    FROM provider_logs GROUP BY provider ORDER BY provider`)).rows;
  const logs = (await db.query('SELECT provider, ok, latency_ms, created_at FROM provider_logs ORDER BY id DESC LIMIT 12')).rows;
  const names = new Set(aggregates.map(x => x.provider));
  const providers = aggregates.map(x => ({
    name: x.provider, mode: x.provider === 'mock-provider' ? 'synthetic' : 'authorised API',
    status: x.provider === 'mock-provider' ? 'demo' : 'connected',
    last_retrieved: x.last_retrieved, requests: x.requests, successful: x.successful,
    avg_latency_ms: x.avg_latency_ms
  }));
  if (!names.has('mock-provider')) providers.unshift({
    name: 'mock-provider', mode: 'synthetic', status: 'demo',
    last_retrieved: null, requests: 0, successful: 0, avg_latency_ms: null
  });
  res.json({ configured: false, providers, logs });
}