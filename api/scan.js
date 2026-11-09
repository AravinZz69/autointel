import { db, storage } from 'hatchable';
import { callAI, aiError } from 'lib/advisor.js';
import { audit, scope, canWrite, aiLimited } from 'lib/audit.js';

export const access = 'user';
export const methods = ['POST'];

function b64(buf) {
  const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}
function sniff(buf) {
  const hex = Array.from(new Uint8Array(buf.slice(0, 12))).map((x) => x.toString(16).padStart(2, '0')).join('');
  if (hex.startsWith('89504e47')) return 'image/png';
  if (hex.startsWith('ffd8ff')) return 'image/jpeg';
  if (hex.startsWith('52494646') && hex.slice(16, 24) === '57454250') return 'image/webp';
  return null;
}

// AI photo condition scan: indicative visual findings only, never a mechanical inspection.
export default async function (req, res) {
  const sc = await scope(req);
  if (!canWrite(sc)) return res.status(403).json({ error: 'Your role in this workspace is read-only' });
  const f = (req.files || [])[0];
  const vid = req.body && req.body.vehicle_id;
  if (!f || !vid) return res.status(400).json({ error: 'photo and vehicle_id required' });
  if (f.buffer.length > 5 * 1024 * 1024) return res.status(413).json({ error: 'Photo too large (max 5 MB)' });
  const real = sniff(f.buffer);
  if (!real) return res.status(415).json({ error: 'Upload a PNG, JPG or WEBP photo' });
  const v = (await db.query('SELECT id FROM vehicles WHERE id=$1 AND owner_id=$2', [vid, sc.id])).rows[0];
  if (!v) return res.status(404).json({ error: 'Vehicle not found' });
  if (await aiLimited(req)) return res.status(429).json({ error: 'Too many AI requests. Wait a minute.' });
  let r;
  try {
    r = await callAI({ purpose: 'photo-scan', key: 'scan', userId: req.user.id, maxTokens: 1200, userContent: [{ type: 'image', image: `data:${real};base64,${b64(f.buffer)}` }, { type: 'text', text: 'Assess the visible condition of this vehicle.' }] });
  } catch (e) { return aiError(res, e); }
  const key = `docs/${sc.id}/${crypto.randomUUID()}`;
  await storage.put(key, f.buffer, real);
  const out = { ...r.value, disclaimer: 'Indicative AI reading of one photo. Not a mechanical inspection or repair quote.' };
  const { rows } = await db.query("INSERT INTO documents (vehicle_id, owner_id, doc_type, filename, file_key, content_type, extracted, status) VALUES ($1,$2,'photo',$3,$4,$5,$6,'scan') RETURNING id", [vid, sc.id, String(f.filename || 'photo').slice(0, 120), key, real, JSON.stringify(out)]);
  await audit(req, 'ai.scan', 'document', rows[0].id, { findings: (out.findings || []).length });
  res.json({ id: rows[0].id, ...out });
}