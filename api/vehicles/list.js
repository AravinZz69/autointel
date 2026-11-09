import { db } from 'hatchable';
import { VEH_COLS, evaluate } from 'lib/rules.js';
import { scope } from 'lib/audit.js';
import { loadRules } from 'lib/settings.js';
import { startTrace } from 'lib/perf.js';

export const access = 'user';
export const methods = ['GET'];

export default async function (req, res) {
  const trace = startTrace(req, 'vehicles.list');
  const sc = await scope(req);
  const cfg = await loadRules(sc.id);
  const joins = `LEFT JOIN LATERAL (SELECT vehicle_type FROM fleet_vehicle_specs s WHERE s.vehicle_id=vehicles.id AND s.owner_id=vehicles.owner_id LIMIT 1) spec ON true
    LEFT JOIN (SELECT vehicle_id,count(*)::int AS pending FROM challans WHERE owner_id=$1 AND status='pending' GROUP BY vehicle_id) cp ON cp.vehicle_id=vehicles.id`;
  const columns = `SELECT ${VEH_COLS},COALESCE(cp.pending,0)::int AS challans_pending,spec.vehicle_type FROM vehicles ${joins}`;
  const paged = req.query.page === '1' || !!req.query.cursor_time || !!req.query.cursor_id;
  if (paged) {
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const cursorTime = req.query.cursor_time || null;
    const cursorId = req.query.cursor_id || null;
    if ((cursorTime && !/^\d{4}-\d{2}-\d{2}T/.test(cursorTime)) ||
        (cursorId && !/^[0-9a-f-]{36}$/i.test(cursorId)) ||
        (!!cursorTime !== !!cursorId)) {
      return res.status(400).json({ error: 'Invalid vehicle cursor.' });
    }
    const { rows } = await db.query(
      `${columns}
       WHERE vehicles.owner_id=$1 AND ($2::timestamptz IS NULL OR (vehicles.created_at,vehicles.id)<($2::timestamptz,$3::uuid))
       ORDER BY vehicles.created_at DESC,vehicles.id DESC LIMIT $4`,
      [sc.id, cursorTime, cursorId, limit + 1]
    );
    const hasMore = rows.length > limit;
    const pageRows = rows.slice(0, limit);
    const last = pageRows[pageRows.length - 1];
    trace.finish({ paged: true, records: pageRows.length, has_more: hasMore });
    return res.json({
      vehicles: pageRows.map(v => ({ ...v, health: evaluate(v, cfg) })),
      has_more: hasMore,
      next_cursor: hasMore && last ? { created_at: last.created_at, id: last.id } : null,
      source: 'database'
    });
  }
  const { rows } = await db.query(
    `${columns} WHERE vehicles.owner_id=$1 ORDER BY vehicles.created_at DESC,vehicles.id DESC LIMIT 500`,
    [sc.id]
  );
  trace.finish({ paged: false, records: rows.length });
  res.json(rows.map(v => ({ ...v, health: evaluate(v, cfg) })));
}