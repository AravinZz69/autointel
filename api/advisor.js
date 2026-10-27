import { db, ai } from 'hatchable';
import { VEH_COLS, evaluate } from 'lib/rules.js';
import { getProfile, audit } from 'lib/audit.js';
import { PERSONA, GROUNDING, slim, parseJson, aiError } from 'lib/advisor.js';

export const access = 'user';
export const methods = ['POST'];

export default async function (req, res) {
  const q = String((req.body && req.body.question) || '').trim().slice(0, 600);
  if (q.length < 3) return res.status(400).json({ error: 'Ask a question' });
  const profile = await getProfile(req);
  let facts;
  if (req.body.vehicle_id) {
    const r = await db.query(`SELECT ${VEH_COLS} FROM vehicles WHERE id=$1 AND owner_id=$2`, [req.body.vehicle_id, req.user.id]);
    if (!r.rows[0]) return res.status(404).json({ error: 'Vehicle not found' });
    facts = slim(r.rows[0], evaluate(r.rows[0]));
  } else {
    const r = await db.query(`SELECT ${VEH_COLS} FROM vehicles WHERE owner_id=$1 ORDER BY created_at DESC LIMIT 40`, [req.user.id]);
    facts = { fleet: r.rows.map(v => slim(v, evaluate(v))) };
  }
  facts.today = new Date().toISOString().slice(0, 10);
  try {
    const out = await ai.generateText({
      purpose: 'advisor', model: 'sonnet', userId: req.user.id, maxTokens: 1500,
      system: GROUNDING + ' ' + (PERSONA[profile.role] || PERSONA.consumer) + ' JSON shape: {"answer":string,"actions":[{"title":string,"due":string|null,"priority":"high"|"medium"|"low"}],"needs_verification":[string],"confidence":"high"|"medium"|"low"}',
      messages: [{ role: 'user', content: `<facts>${JSON.stringify(facts)}</facts>\n<question>${q}</question>` }],
    });
    if (out.finishReason === 'length') return res.status(502).json({ error: 'Answer was cut off. Try a narrower question.' });
    const j = parseJson(out.text) || { answer: out.text, actions: [], needs_verification: [], confidence: 'low' };
    await audit(req, 'ai.advisor', 'vehicle', req.body.vehicle_id || 'fleet', { role: profile.role });
    res.json(j);
  } catch (e) { aiError(res, e); }
}