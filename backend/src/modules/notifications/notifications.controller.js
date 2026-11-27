import pool from '../../config/db.js';
import { CATEGORIES, badges } from './notifications.service.js';
import { toPositiveInt } from '../../utils/http.js';

const LABELS = Object.fromEntries(Object.entries(CATEGORIES).map(([k, v]) => [k, v.label]));

// GET /api/notifications?limit=30 → avisos de la persona y cuántos no ha leído
export const listNotifications = async (req, res, next) => {
  try {
    const limit = Math.min(50, toPositiveInt(req.query.limit) || 30);
    const [items, unread] = await Promise.all([
      pool.query(
        `SELECT id, category, title, body, url, is_read, created_at
           FROM notifications WHERE user_id = $1 ORDER BY id DESC LIMIT $2`, [req.user.id, limit]),
      pool.query(
        'SELECT COUNT(*)::int AS n, MAX(id) AS last FROM notifications WHERE user_id = $1 AND NOT is_read',
        [req.user.id]),
    ]);
    res.set('Cache-Control', 'no-store');
    res.json({
      unread: unread.rows[0].n,
      last_id: Number(unread.rows[0].last) || 0,
      items: items.rows.map((n) => ({ ...n, id: Number(n.id) })),
      categories: LABELS,
    });
  } catch (err) { next(err); }
};

// POST /api/notifications/read  { ids: [..] } o { all: true }
export const markRead = async (req, res, next) => {
  try {
    if (req.body?.all === true) {
      await pool.query('UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND NOT is_read', [req.user.id]);
    } else {
      const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).map(toPositiveInt).filter(Boolean).slice(0, 200);
      if (ids.length) {
        await pool.query('UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND id = ANY($2::bigint[])',
          [req.user.id, ids]);
      }
    }
    res.json({ ok: true });
  } catch (err) { next(err); }
};

// GET /api/notifications/badges → puntitos del menú
export const getBadges = async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json(await badges(req.user.role));
  } catch (err) { next(err); }
};
