import { db, storage } from 'hatchable';
import { audit } from 'lib/audit.js';

export const access = 'user';
export const methods = ['GET', 'DELETE'];

export default async function (req, res) {
  const id = req.query.id;
  if (!/^[0-9a-f-]{36}$/.test(id || '')) return res.status(400).json({ error: 'bad id' });
  const d = (await db.query('SELECT id, file_key, content_type, filename FROM documents WHERE id=$1 AND owner_id=$2', [id, req.user.id])).rows[0];
  if (!d) return res.status(404).json({ error: 'Not found' });
  if (req.method === 'DELETE') {
    await storage.del(d.file_key);
    await db.query('DELETE FROM documents WHERE id=$1', [id]);
    await audit(req, 'document.delete', 'document', id);
    return res.json({ ok: true });
  }
  const f = await storage.get(d.file_key);
  await audit(req, 'document.view', 'document', id);
  res.setHeader('Content-Type', d.content_type || f.contentType || 'application/octet-stream');
  res.setHeader('Content-Disposition', 'inline; filename="' + String(d.filename || 'document').replace(/[^\w.\-]/g, '_') + '"');
  res.send(f.buffer);
}