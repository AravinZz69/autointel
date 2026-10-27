import { db, ai } from 'hatchable';
import { VEH_COLS, evaluate } from 'lib/rules.js';
import { getProfile, audit } from 'lib/audit.js';
import { PERSONA, GROUNDING, slim, parseJson, aiError } from 'lib/advisor.js';

export const access = 'user';
export const methods = ['GET', 'POST'];

export default async function (req, res) {
  if (req.method === 'GET') {
    const id = req.query.id;
    if (!/^[0-9a-f-]{36}$/.test(id || '')) return res.status(400).json({ error: 'bad id' });
    const r = (await db.query('SELECT id, vehicle_id, audience, content, created_at FROM reports WHERE id=$1 AND owner_id=$2', [id, req.user.id])).rows[0];
    if (!r) return res.status(404).json({ error: 'Report not found' });
    await audit(req, 'report.view', 'report', id);
    return res.json(r);
  }
  const { vehicle_id, audience } = req.body || {};
  const aud = ['owner', 'dealer', 'insurance', 'service'].includes(audience) ? audience : 'owner';
  const v = (await db.query(`SELECT ${VEH_COLS} FROM vehicles WHERE id=$1 AND owner_id=$2`, [vehicle_id, req.user.id])).rows[0];
  if (!v) return res.status(404).json({ error: 'Vehicle not found' });
  const health = evaluate(v);
  const profile = await getProfile(req);
  const facts = { ...slim(v, health), today: new Date().toISOString().slice(0, 10), report_audience: aud };
  let narrative;
  try {
    const out = await ai.generateText({
      purpose: 'report', model: 'sonnet', userId: req.user.id, maxTokens: 1800,
      system: GROUNDING + ' ' + (PERSONA[aud === 'owner' ? 'consumer' : aud] || PERSONA[profile.role]) + ' Write a vehicle report. JSON shape: {"summary":string,"plain_language":string,"checklist":[string],"needs_verification":[string]}. summary: 3 sentences max. checklist: 4-8 concrete items based only on the facts.',
      messages: [{ role: 'user', content: `<facts>${JSON.stringify(facts)}</facts>` }],
    });
    if (out.finishReason === 'length') return res.status(502).json({ error: 'Report was cut off, please retry.' });
    narrative = parseJson(out.text);
    if (!narrative) return res.status(502).json({ error: 'AI returned an unreadable report, please retry.' });
  } catch (e) { return aiError(res, e); }
  const content = { vehicle: slim(v, health), health, narrative, generated_at: new Date().toISOString(), disclaimer: 'Generated from user-provided or synthetic data. Not an official government record.' };
  const { rows } = await db.query('INSERT INTO reports (vehicle_id, owner_id, audience, content) VALUES ($1,$2,$3,$4) RETURNING id', [vehicle_id, req.user.id, aud, JSON.stringify(content)]);
  await audit(req, 'report.create', 'report', rows[0].id, { audience: aud });
  res.json({ id: rows[0].id });
}