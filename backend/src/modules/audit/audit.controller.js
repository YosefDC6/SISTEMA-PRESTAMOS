import pool from '../../config/db.js';
import { parseOptionalDate, toPositiveInt, toNonNegativeInt, badRequest } from '../../utils/http.js';

export const listAudit = async (req, res, next) => {
  try {
    const { user_id, action, entity_type, from, to } = req.query;
    const conditions = [];
    const params = [];
    let idx = 1;

    if (user_id) {
      const uid = toPositiveInt(user_id);
      if (!uid) throw badRequest('Usuario inválido.');
      conditions.push(`a.user_id = $${idx}`); params.push(uid); idx++;
    }
    if (action) { conditions.push(`a.action ILIKE $${idx}`); params.push(`%${action}%`); idx++; }
    if (entity_type) { conditions.push(`a.entity_type = $${idx}`); params.push(entity_type); idx++; }
    if (from) { conditions.push(`a.created_at >= $${idx}`); params.push(parseOptionalDate(from, 'La fecha inicial')); idx++; }
    if (to) { conditions.push(`a.created_at <= $${idx}`); params.push(parseOptionalDate(to, 'La fecha final')); idx++; }

    const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';
    const limit = Math.min(toPositiveInt(req.query.limit) || 100, 500);
    const offset = toNonNegativeInt(req.query.offset) || 0;

    const total = await pool.query(`SELECT COUNT(*)::int AS n FROM audit_log a ${where}`, params);
    res.set('X-Total-Count', String(total.rows[0].n));

    const result = await pool.query(
      `SELECT a.*, u.full_name AS user_name, u.username
       FROM audit_log a LEFT JOIN users u ON a.user_id = u.id
       ${where} ORDER BY a.created_at DESC LIMIT ${limit} OFFSET ${offset}`,
      params
    );
    res.json(result.rows);
  } catch (err) { next(err); }
};
