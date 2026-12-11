import pool from '../../config/db.js';
import { logAudit } from '../../utils/auditHelper.js';
import { badRequest, notFound, cleanText, toPositiveInt } from '../../utils/http.js';
import { refreshItemStatus } from '../../utils/stock.js';
import { openTicket } from './maintenance.service.js';

const COL = { review: 'review_qty', damaged: 'damaged_qty' };

const LIST_SQL = (where) => `
  SELECT t.*, i.name AS item_name, i.code AS item_code, i.location, i.review_qty, i.damaged_qty,
         ou.full_name AS opened_by_name, cu.full_name AS closed_by_name,
         l.student_id AS control_number, COALESCE(s.full_name, l.requester_name) AS student_name
    FROM maintenance_tickets t
    JOIN items i ON i.id = t.item_id
    LEFT JOIN users ou ON ou.id = t.opened_by
    LEFT JOIN users cu ON cu.id = t.closed_by
    LEFT JOIN loans l ON l.id = t.loan_id
    LEFT JOIN students s ON s.id = l.student_db_id
   WHERE ${where}`;

export const listTickets = async (req, res, next) => {
  try {
    const status = String(req.query.status || 'open');
    let where = `t.status = 'open' AND i.active`;
    if (status === 'closed') where = `t.status <> 'open'`;
    else if (status === 'all') where = 'TRUE';
    const itemId = toPositiveInt(req.query.item_id);
    const params = [];
    if (itemId) { where += ' AND t.item_id = $1'; params.push(itemId); }
    const order = status === 'open' ? 'ORDER BY t.opened_at ASC' : 'ORDER BY COALESCE(t.closed_at, t.opened_at) DESC LIMIT 300';
    const r = await pool.query(`${LIST_SQL(where)} ${order}`, params);
    res.json(r.rows);
  } catch (err) { next(err); }
};

export const summary = async (req, res, next) => {
  try {
    const r = await pool.query(`
      SELECT COALESCE(SUM(quantity) FILTER (WHERE kind = 'review'), 0)::int AS review,
             COALESCE(SUM(quantity) FILTER (WHERE kind = 'damaged'), 0)::int AS damaged,
             COUNT(*)::int AS tickets,
             MIN(opened_at) AS oldest
        FROM maintenance_tickets t JOIN items i ON i.id = t.item_id
       WHERE t.status = 'open' AND i.active`);
    res.json(r.rows[0]);
  } catch (err) { next(err); }
};

/** Reportar una pieza disponible que falla: sale de "disponible" a revisión o dañada. */
export const reportProblem = async (req, res, next) => {
  let client;
  try {
    const itemId = toPositiveInt(req.body.item_id);
    const quantity = toPositiveInt(req.body.quantity) || 1;
    const kind = req.body.kind === 'damaged' ? 'damaged' : 'review';
    const problem = cleanText(req.body.problem, 1000);
    if (!itemId) throw badRequest('Elige el artículo.');
    if (!problem) throw badRequest('Escribe qué le pasa.');
    client = await pool.connect();
    await client.query('BEGIN');
    const it = (await client.query('SELECT * FROM items WHERE id = $1 AND active FOR UPDATE', [itemId])).rows[0];
    if (!it) throw notFound('Artículo no encontrado.');
    if (it.available_qty < quantity) throw badRequest(`Solo hay ${it.available_qty} disponible(s) de "${it.name}" en el laboratorio.`);
    await client.query(`UPDATE items SET available_qty = available_qty - $1, ${COL[kind]} = ${COL[kind]} + $1 WHERE id = $2`, [quantity, itemId]);
    const t = await openTicket(client, { itemId, quantity, kind, problem, userId: req.user.id });
    await refreshItemStatus(client, itemId);
    await client.query('COMMIT');
    await logAudit(req.user.id, 'maintenance_report', 'item', itemId, { name: it.name, quantity, kind, problem });
    res.status(201).json(t);
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally { if (client) client.release(); }
};

/** Resolver un pendiente: reparada (vuelve a disponible), de baja, o pasa de revisión a dañada (o al revés). */
export const resolveTicket = async (req, res, next) => {
  let client;
  try {
    const id = toPositiveInt(req.params.id);
    const action = String(req.body.action || '');
    const resolution = cleanText(req.body.resolution, 1000);
    if (!['repaired', 'discarded', 'to_damaged', 'to_review'].includes(action)) throw badRequest('Acción inválida.');
    if (action === 'discarded' && req.user.role !== 'admin') throw badRequest('Solo un administrador puede dar de baja piezas.');
    if (action === 'discarded' && !resolution) throw badRequest('Escribe por qué se da de baja.');
    client = await pool.connect();
    await client.query('BEGIN');
    const t = (await client.query(`SELECT * FROM maintenance_tickets WHERE id = $1 AND status = 'open' FOR UPDATE`, [id])).rows[0];
    if (!t) throw notFound('Ese pendiente ya no está abierto.');
    const it = (await client.query('SELECT * FROM items WHERE id = $1 FOR UPDATE', [t.item_id])).rows[0];
    const from = COL[t.kind];
    // Si alguien movió unidades a mano, no se puede resolver más de lo que hay
    const qty = Math.min(t.quantity, it[from]);
    if (qty <= 0) throw badRequest(`"${it.name}" ya no tiene unidades ${t.kind === 'review' ? 'en revisión' : 'dañadas'}. Revisa el inventario.`);

    if (action === 'repaired') {
      await client.query(`UPDATE items SET ${from} = ${from} - $1, available_qty = available_qty + $1 WHERE id = $2`, [qty, it.id]);
    } else if (action === 'discarded') {
      await client.query(`UPDATE items SET ${from} = ${from} - $1, total_qty = total_qty - $1 WHERE id = $2`, [qty, it.id]);
    } else {
      const toKind = action === 'to_damaged' ? 'damaged' : 'review';
      if (toKind === t.kind) throw badRequest('Ya está así.');
      await client.query(`UPDATE items SET ${from} = ${from} - $1, ${COL[toKind]} = ${COL[toKind]} + $1 WHERE id = $2`, [qty, it.id]);
      await client.query(
        `UPDATE maintenance_tickets SET kind = $2, quantity = $3,
                problem = CONCAT_WS(E'\\n', NULLIF(problem, ''), NULLIF($4::text, '')) WHERE id = $1`,
        [id, toKind, qty, resolution]);
    }
    if (action === 'repaired' || action === 'discarded') {
      await client.query(
        `UPDATE maintenance_tickets SET status = $2, quantity = $3, resolution = $4, closed_by = $5, closed_at = NOW() WHERE id = $1`,
        [id, action, qty, resolution, req.user.id]);
    }
    await refreshItemStatus(client, it.id);
    await client.query('COMMIT');
    await logAudit(req.user.id, 'maintenance_resolve', 'item', it.id, { name: it.name, ticket: id, action, quantity: qty, resolution });
    res.json({ ok: true });
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally { if (client) client.release(); }
};

/** Agregar o cambiar la nota del problema (qué se revisó, qué falta). */
export const updateTicket = async (req, res, next) => {
  try {
    const id = toPositiveInt(req.params.id);
    const problem = cleanText(req.body.problem, 2000);
    const r = await pool.query(`UPDATE maintenance_tickets SET problem = $2 WHERE id = $1 AND status = 'open' RETURNING *`, [id, problem]);
    if (!r.rows.length) throw notFound('Ese pendiente ya no está abierto.');
    res.json(r.rows[0]);
  } catch (err) { next(err); }
};
