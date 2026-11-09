import { ai } from 'hatchable';
import { getSetting } from 'lib/settings.js';
import { getPrompt, conform, SPECS } from 'lib/prompts.js';
import { rtoInfo } from 'lib/rules.js';

export const PERSONA = {
  consumer: 'The reader is a private vehicle owner. Use simple, friendly language and avoid jargon.',
  dealer: 'The reader is a used-car dealer. Be concise and practical. Highlight items needing manual verification before purchase or sale.',
  insurance: 'The reader is an insurance agent. Focus on policy validity, renewal timing and risk indicators.',
  service: 'The reader runs a service centre. Focus on follow-ups, renewals and maintenance timing.',
};
export const MODELS = ['sonnet', 'haiku', 'opus', 'gpt', 'gpt-mini', 'gemini'];

export function slim(v, h, extra) {
  extra = extra || {};
  const rto = rtoInfo(v.reg_no);
  return {
    reg_no: v.reg_no, registered_in: rto ? rto.state : null, make: v.make, model: v.model, variant: v.variant, fuel: v.fuel, year: v.mfg_year, age_years: h.age, odometer_km: v.odometer,
    data_source: v.source, data_provider: v.provider || null, retrieved_at: v.retrieved_at || null, verified_by_document: !!v.verified, insurance_provider: v.insurance_provider,
    has_financer_hypothecation: !!v.financer, blacklisted: !!v.blacklisted, health_score: h.score, grade: h.grade, data_completeness_pct: h.completeness.pct,
    checks: h.items.map((i) => ({ item: i.label, expires: i.date, days_left: i.days, status: i.status })),
    flags: h.flags, pending_challans: extra.challans != null ? extra.challans : 'not available',
    odometer_anomalies: extra.anomalies || [], service_status: extra.service ? extra.service.msg : 'not available',
    resale_estimate_inr: extra.value ? { low: extra.value.low, high: extra.value.high, note: 'heuristic estimate, not a market quote' } : 'not available',
    not_available: ['accident history', 'market price quote', 'ownership chain', 'OEM service history'],
  };
}

export function parseJson(text) {
  const m = String(text || '').match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch (e) { return null; }
}

export function aiError(res, e) {
  if (e && e.truncated) return res.status(502).json({ error: 'The answer was cut off. Try a narrower request.' });
  const msg = String((e && e.message) || e || 'AI error');
  if (/spend_limit/.test(msg + JSON.stringify((e && e.error_code) || ''))) return res.status(429).json({ error: 'Daily AI limit reached. Try again tomorrow.' });
  if (/setup_required|412/.test(msg)) return res.status(412).json({ error: 'AI is not configured yet. The owner must add a provider key on the Setup page.' });
  return res.status(502).json({ error: 'AI request failed: ' + msg.slice(0, 160) });
}

// Central orchestrator: versioned prompt + switchable model + JSON schema validation (one retry on bad JSON).
export async function callAI({ purpose, key, persona, userContent, userId, maxTokens }) {
  const model = await getSetting('ai_model', 'sonnet');
  const p = await getPrompt(key);
  let j = null, raw = '';
  for (let attempt = 0; attempt < 2 && !j; attempt++) {
    const out = await ai.generateText({ purpose, model, userId, maxTokens: maxTokens || 1500, system: p.body + ' ' + (persona || ''), messages: [{ role: 'user', content: userContent }] });
    if (out.finishReason === 'length') { const e = new Error('truncated'); e.truncated = true; throw e; }
    raw = out.text; j = parseJson(raw);
  }
  const c = conform(j, SPECS[key]);
  return { value: c.value, ok: !!j && c.ok, errors: c.errors, model, prompt_version: p.version, raw };
}