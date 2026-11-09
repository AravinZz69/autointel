import { db } from 'hatchable';
import { VEH_COLS, evaluate } from 'lib/rules.js';
import { scope, audit, aiLimited } from 'lib/audit.js';
import { loadRules } from 'lib/settings.js';
import { PERSONA, callAI, aiError, slim } from 'lib/advisor.js';
import { factsFor } from 'lib/context.js';

export const access = 'user';
export const methods = ['POST'];

export default async function (req, res) {
  const q = String((req.body && req.body.question) || '').trim().slice(0, 600);
  if (q.length < 3) return res.status(400).json({ error: 'Ask a question' });
  if (await aiLimited(req)) return res.status(429).json({ error: 'Too many AI requests. Wait a minute and try again.' });
  const sc = await scope(req);
  const cfg = await loadRules(sc.id);
  let facts;
  if (req.body.vehicle_id) {
    const v = (await db.query(`SELECT ${VEH_COLS} FROM vehicles WHERE id=$1 AND owner_id=$2`, [req.body.vehicle_id, sc.id])).rows[0];
    if (!v) return res.status(404).json({ error: 'Vehicle not found' });
    facts = (await factsFor(v, cfg)).facts;
  } else {
    const r = await db.query(`SELECT ${VEH_COLS} FROM vehicles WHERE owner_id=$1 ORDER BY created_at DESC LIMIT 40`, [sc.id]);
    facts = { fleet: r.rows.map((v) => slim(v, evaluate(v, cfg))), today: new Date().toISOString().slice(0, 10) };
  }
  try {
    const r = await callAI({ purpose: 'advisor', key: 'advisor', persona: PERSONA[sc.profile.role] || PERSONA.consumer, userId: req.user.id, maxTokens: 1500, userContent: `<facts>${JSON.stringify(facts)}</facts>\n<question>${q}</question>` });
    await audit(req, 'ai.advisor', 'vehicle', req.body.vehicle_id || 'fleet', { role: sc.profile.role, model: r.model, prompt_version: r.prompt_version, schema_ok: r.ok });
    res.json(r.value);
  } catch (e) { aiError(res, e); }
}