import pool from '../../config/db.js';
import { toPositiveInt, toNonNegativeInt } from '../../utils/http.js';
import { EVENT_LABELS, SEVERITIES, VERDICTS } from '../../utils/securityEvents.js';

/** GET /api/security/events?severity=&type=&days=&limit=&offset= */
export const listEvents = async (req, res, next) => {
  try {
    const conds = [];
    const params = [];
    if (SEVERITIES.includes(req.query.severity)) { params.push(req.query.severity); conds.push(`e.severity = $${params.length}`); }
    if (EVENT_LABELS[req.query.type]) { params.push(req.query.type); conds.push(`e.type = $${params.length}`); }
    const days = Math.min(toPositiveInt(req.query.days) || 30, 365);
    params.push(days);
    conds.push(`e.created_at > NOW() - make_interval(days => $${params.length}::int)`);
    const where = `WHERE ${conds.join(' AND ')}`;
    const limit = Math.min(toPositiveInt(req.query.limit) || 100, 500);
    const offset = toNonNegativeInt(req.query.offset) || 0;
    const total = (await pool.query(`SELECT COUNT(*)::int AS n FROM security_events e ${where}`, params)).rows[0].n;
    const rows = (await pool.query(
      `SELECT e.id, e.type, e.severity, e.ip, e.method, e.path, e.detail, e.data, e.created_at,
              u.username, s.control_number
       FROM security_events e
       LEFT JOIN users u ON u.id = e.user_id
       LEFT JOIN students s ON s.id = e.student_id
       ${where} ORDER BY e.created_at DESC LIMIT ${limit} OFFSET ${offset}`, params)).rows;
    res.set('X-Total-Count', String(total));
    // Los eventos de antes del veredicto lo toman de su tipo
    res.json(rows.map((r) => ({
      ...r, label: EVENT_LABELS[r.type] || r.type,
      veredicto: { ...(VERDICTS[r.type] || {}), ...(r.data?.veredicto || {}) },
    })));
  } catch (err) { next(err); }
};

/** GET /api/security/summary: cuántos de cada tipo en los últimos 7 y 30 días */
export const summary = async (req, res, next) => {
  try {
    const r = await pool.query(
      `SELECT type,
              COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '7 days')::int AS week,
              COUNT(*)::int AS month,
              COUNT(*) FILTER (WHERE severity = 'alta')::int AS high,
              MAX(created_at) AS last
       FROM security_events WHERE created_at > NOW() - INTERVAL '30 days'
       GROUP BY type ORDER BY month DESC`);
    res.json({
      types: Object.entries(EVENT_LABELS).map(([type, label]) => ({ type, label })),
      counts: r.rows.map((x) => ({ ...x, label: EVENT_LABELS[x.type] || x.type, normal: !!VERDICTS[x.type]?.normal })),
    });
  } catch (err) { next(err); }
};
