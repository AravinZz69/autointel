import { db } from 'hatchable';
import { VEH_COLS, maskName } from 'lib/rules.js';
import { audit, scope, aiLimited } from 'lib/audit.js';
import { loadRules } from 'lib/settings.js';
import { PERSONA, callAI, aiError } from 'lib/advisor.js';
import { factsFor } from 'lib/context.js';

export const access = 'user';
export const methods = ['GET', 'POST'];

export default async function (req, res) {
  const sc = await scope(req);
  if (req.method === 'GET') {
    const id = req.query.id;
    if (!/^[0-9a-f-]{36}$/.test(id || '')) return res.status(400).json({ error: 'bad id' });
    const r = (await db.query('SELECT id, vehicle_id, audience, content, share_token, created_at FROM reports WHERE id=$1 AND owner_id=$2', [id, sc.id])).rows[0];
    if (!r) return res.status(404).json({ error: 'Report not found' });
    await audit(req, 'report.view', 'report', id);
    return res.json(r);
  }
  const b = req.body || {};
  // Share / unshare via a private link token
  if (b.action === 'share') {
    const r = (await db.query('SELECT id, share_token FROM reports WHERE id=$1 AND owner_id=$2', [b.id, sc.id])).rows[0];
    if (!r) return res.status(404).json({ error: 'Report not found' });
    const token = r.share_token ? null : crypto.randomUUID().replace(/-/g, '');
    await db.query('UPDATE reports SET share_token=$2 WHERE id=$1', [r.id, token]);
    await audit(req, token ? 'report.share' : 'report.unshare', 'report', r.id);
    return res.json({ share_token: token });
  }
  const aud = ['owner', 'dealer', 'insurance', 'service'].includes(b.audience) ? b.audience : 'owner';
  const kind = b.kind === 'prepurchase' ? 'prepurchase' : 'report';
  const v = (await db.query(`SELECT ${VEH_COLS} FROM vehicles WHERE id=$1 AND owner_id=$2`, [b.vehicle_id, sc.id])).rows[0];
  if (!v) return res.status(404).json({ error: 'Vehicle not found' });
  if (await aiLimited(req)) return res.status(429).json({ error: 'Too many AI requests. Wait a minute and try again.' });
  const cfg = await loadRules(sc.id);
  const { facts, health, ins } = await factsFor(v, cfg);
  facts.report_audience = aud; facts.report_kind = kind;
  let r;
  try { r = await callAI({ purpose: 'report', key: 'report', persona: PERSONA[aud === 'owner' ? 'consumer' : aud], userId: req.user.id, maxTokens: 2000, userContent: `<facts>${JSON.stringify(facts)}</facts>` }); }
  catch (e) { return aiError(res, e); }
  const docs = (await db.query("SELECT doc_type, status FROM documents WHERE vehicle_id=$1 AND doc_type <> 'photo'", [v.id])).rows;
  const content = {
    kind, vehicle: facts, health, narrative: r.value, owner_masked: maskName(v.owner_name), insights_data: { mileage_kmpl: ins.mileage_kmpl, total_spend: ins.total_spend, service: ins.service.msg },
    sources: { data_source: v.source, provider: v.provider, retrieved_at: v.retrieved_at, documents: docs, ai_model: r.model, prompt_version: r.prompt_version },
    generated_at: new Date().toISOString(), disclaimer: 'Generated from user-provided or synthetic data. Not an official government record, inspection or valuation.',
  };
  const { rows } = await db.query('INSERT INTO reports (vehicle_id, owner_id, audience, content) VALUES ($1,$2,$3,$4) RETURNING id', [v.id, sc.id, aud, JSON.stringify(content)]);
  await audit(req, 'ai.report', 'report', rows[0].id, { audience: aud, kind, schema_ok: r.ok });
  res.json({ id: rows[0].id });
}