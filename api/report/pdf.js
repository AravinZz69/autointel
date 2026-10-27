import { db } from 'hatchable';

export const access = 'user';
export const methods = ['GET'];

function ascii(s) {
  return String(s == null ? '' : s).normalize('NFKD').replace(/[^\x20-\x7E]/g, '?');
}
function wrap(s, width) {
  const words = ascii(s).split(/\s+/); const out = []; let line = '';
  for (const word of words) {
    if (word.length > width) {
      if (line) out.push(line);
      line = '';
      for (let i = 0; i < word.length; i += width) out.push(word.slice(i, i + width));
      continue;
    }
    if ((line + ' ' + word).trim().length > width) { out.push(line); line = word; }
    else line = (line + ' ' + word).trim();
  }
  if (line) out.push(line);
  return out;
}
function pdfFor(lines) {
  const pages = [];
  for (let i = 0; i < lines.length; i += 48) pages.push(lines.slice(i, i + 48));
  if (!pages.length) pages.push(['AutoIntel vehicle report']);
  const objects = [];
  const catalogId = 1, pagesId = 2, fontId = 3;
  objects[catalogId] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[fontId] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  const pageIds = pages.map((_, i) => 4 + i * 2);
  objects[pagesId] = '<< /Type /Pages /Kids [' + pageIds.map(id => id + ' 0 R').join(' ') + '] /Count ' + pages.length + ' >>';
  pages.forEach((page, i) => {
    const pid = 4 + i * 2, cid = pid + 1;
    const commands = ['BT', '/F1 10 Tf', '48 790 Td', '14 TL'];
    page.forEach((line, j) => {
      const safe = ascii(line).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
      if (j) commands.push('T*');
      commands.push('(' + safe + ') Tj');
    });
    commands.push('ET');
    const stream = commands.join('\n');
    objects[pid] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ' + cid + ' 0 R >>';
    objects[cid] = '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream';
  });
  let doc = '%PDF-1.4\n%AutoIntel\n'; const offsets = [0];
  for (let i = 1; i < objects.length; i++) { offsets[i] = doc.length; doc += i + ' 0 obj\n' + objects[i] + '\nendobj\n'; }
  const xref = doc.length;
  doc += 'xref\n0 ' + objects.length + '\n0000000000 65535 f \n';
  for (let i = 1; i < objects.length; i++) doc += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  doc += 'trailer\n<< /Size ' + objects.length + ' /Root ' + catalogId + ' 0 R >>\nstartxref\n' + xref + '\n%%EOF';
  return doc;
}

export default async function (req, res) {
  const id = String(req.query.id || '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'A valid report id is required.' });
  const row = (await db.query('SELECT id, vehicle_id, audience, content, created_at FROM reports WHERE id=$1 AND owner_id=$2', [id, req.user.id])).rows[0];
  if (!row) return res.status(404).json({ error: 'Report not found.' });
  let c = row.content;
  if (typeof c === 'string') { try { c = JSON.parse(c); } catch (_) { c = {}; } }
  const v = c.vehicle || {}, h = c.health || {}, n = c.narrative || {};
  const lines = [
    'AUTOINTEL | VEHICLE INTELLIGENCE REPORT',
    'Audience: ' + row.audience,
    'Generated at: ' + new Date(row.created_at).toISOString(),
    '',
    'VEHICLE PROFILE',
    'Registration: ' + (v.reg_no || 'Not provided'),
    'Vehicle: ' + [v.make, v.model, v.variant].filter(Boolean).join(' '),
    'Fuel / year: ' + [v.fuel, v.year || v.mfg_year].filter(Boolean).join(' / '),
    'Data source: ' + (v.data_source || v.source || 'User-provided'),
    'Verification: ' + (v.verified ? 'Verified from confirmed documents' : 'Not independently verified'),
    '',
    'SUMMARY',
    n.summary || 'No summary available.',
    '',
    'IN PLAIN LANGUAGE',
    n.plain_language || 'No explanation available.',
    '',
    'COMPLIANCE STATUS'
  ];
  (h.items || []).forEach(i => lines.push((i.label || i.key) + ': ' + (i.date || 'No date recorded') + ' | ' + (i.status || 'unknown') + (i.days == null ? '' : ' | ' + i.days + ' days')));
  lines.push('', 'RECOMMENDED CHECKLIST');
  (n.checklist || []).forEach((x, i) => lines.push((i + 1) + '. ' + x));
  lines.push('', 'NEEDS MANUAL VERIFICATION');
  (n.needs_verification || []).forEach(x => lines.push('- ' + x));
  lines.push('', c.disclaimer || 'This report is based on available saved data and is not an official government record.');
  const wrapped = lines.flatMap(line => line === '' ? [''] : wrap(line, 92));
  const output = pdfFor(wrapped);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="AutoIntel-' + ascii(v.reg_no || 'vehicle').replace(/[^A-Za-z0-9-]/g, '') + '-report.pdf"');
  res.setHeader('Cache-Control', 'private, no-store');
  return res.send(output);
}