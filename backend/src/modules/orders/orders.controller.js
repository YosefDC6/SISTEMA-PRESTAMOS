import pool from '../../config/db.js';
import { mailStudent } from '../students/accounts.controller.js';
import { T } from '../mail/templates.js';
import { checkAgainstReservations } from '../../utils/reservations.js';
import { logAudit } from '../../utils/auditHelper.js';
import {
  badRequest, notFound, cleanText, validateClassroom, parseItemList,
  parseOptionalDate, parsePagination, toPositiveInt, parseDueDate } from '../../utils/http.js';
import { checkSoon } from '../notifications/notifications.service.js';
import { notifyStudent } from '../students/studentNotifications.js';
import { lateInfo, blockedMessage } from '../../utils/lateness.js';
import { lockItemsForLoan, takeStock, resolveDueDate, overdueExpr } from '../../utils/stock.js';

const MAX_PENDING_ORDERS = parseInt(process.env.MAX_PENDING_ORDERS_PER_STUDENT, 10) || 3;
const ORDER_STATUSES = ['pending', 'approved', 'cancelled'];

// Columnas y agregados comunes para listar pedidos con sus artículos y préstamo.
const ORDER_SELECT = `
  o.id, o.status, o.classroom, o.classroom_description, o.observations,
  o.created_at, o.approved_at, o.cancel_reason, o.cancelled_at, o.cancelled_by_student,
  ua.full_name AS approved_by_name, uc.full_name AS cancelled_by_name,
  COALESCE(json_agg(json_build_object(
    'item_id', oi.item_id, 'item_name', i.name, 'item_code', i.code, 'quantity', oi.quantity
  ) ORDER BY i.name) FILTER (WHERE oi.id IS NOT NULL), '[]') AS items,
  CASE WHEN ln.id IS NULL THEN NULL ELSE json_build_object(
    'id', ln.id, 'status', ln.status, 'due_date', ln.due_date, 'is_overdue', ${overdueExpr('ln')}
  ) END AS loan`;

const ORDER_JOINS = `
  LEFT JOIN users ua ON o.approved_by = ua.id
  LEFT JOIN users uc ON o.cancelled_by = uc.id
  LEFT JOIN order_items oi ON o.id = oi.order_id
  LEFT JOIN items i ON oi.item_id = i.id
  LEFT JOIN LATERAL (
    SELECT id, status, due_date FROM loans WHERE order_id = o.id ORDER BY id LIMIT 1
  ) ln ON TRUE`;

const ORDER_GROUP = `GROUP BY o.id, ua.full_name, uc.full_name, ln.id, ln.status, ln.due_date`;

// ─── ESTUDIANTE: Crear pedido ────────────────────────────────────────
export const createOrder = async (req, res, next) => {
  let client;
  try {
    const studentId = req.user.id;
    const classroom = req.body.classroom;
    const classroom_description = validateClassroom(classroom, req.body.classroom_description);
    const observations = cleanText(req.body.observations, 2000);
    const items = parseItemList(req.body.items);

    // No se permiten pedidos nuevos si el estudiante tiene préstamos vencidos
    const overdue = await pool.query(
      `SELECT COUNT(*)::int AS n FROM loans l WHERE l.student_db_id = $1 AND ${overdueExpr('l')}`,
      [studentId]
    );
    if (overdue.rows[0].n > 0)
      throw badRequest('Tienes material con la fecha de devolución vencida. Devuélvelo en el laboratorio antes de hacer un pedido nuevo.');

    // Ni si junta varios retrasos seguidos (ver utils/lateness.js)
    const late = await lateInfo(pool, studentId);
    if (late.blocked_until) throw badRequest(blockedMessage(late));

    const pending = await pool.query(
      `SELECT COUNT(*)::int AS n FROM orders WHERE student_id = $1 AND status = 'pending'`,
      [studentId]
    );
    if (pending.rows[0].n >= MAX_PENDING_ORDERS)
      throw badRequest(`Ya tienes ${pending.rows[0].n} pedido(s) pendiente(s). Espera a que se atiendan o cancela alguno.`);

    client = await pool.connect();
    await client.query('BEGIN');

    for (const { item_id, quantity } of items) {
      const check = await client.query(
        'SELECT name, active, visible_to_students, lendable, available_qty FROM items WHERE id = $1',
        [item_id]
      );
      const it = check.rows[0];
      if (!it || !it.active) throw badRequest(`Artículo ${item_id} no encontrado o inactivo.`);
      if (it.visible_to_students === false || it.lendable === false) throw badRequest(`El artículo "${it.name}" no está disponible para estudiantes.`);
      if (quantity > it.available_qty)
        throw badRequest(`Solo hay ${it.available_qty} unidad(es) disponibles de "${it.name}".`);
    }

    const orderId = (await client.query(
      `INSERT INTO orders (student_id, classroom, classroom_description, observations)
       VALUES ($1,$2,$3,$4) RETURNING id`,
      [studentId, classroom, classroom_description, observations]
    )).rows[0].id;

    for (const { item_id, quantity } of items) {
      await client.query(
        'INSERT INTO order_items (order_id, item_id, quantity) VALUES ($1,$2,$3)',
        [orderId, item_id, quantity]
      );
    }

    await client.query('COMMIT');
    checkSoon();
    res.status(201).json({ id: orderId, message: 'Pedido creado correctamente.' });
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    if (client) client.release();
  }
};

// ─── ESTUDIANTE: Mis pedidos (una sola consulta, sin N+1) ─────────────
export const myOrders = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT ${ORDER_SELECT}
       FROM orders o ${ORDER_JOINS}
       WHERE o.student_id = $1
       ${ORDER_GROUP}
       ORDER BY o.created_at DESC`,
      [req.user.id]
    );
    res.json(result.rows);
  } catch (err) { next(err); }
};

// ─── ESTUDIANTE: Detalle de pedido propio ────────────────────────────
export const getMyOrder = async (req, res, next) => {
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Pedido no encontrado.');
    const result = await pool.query(
      `SELECT ${ORDER_SELECT}
       FROM orders o ${ORDER_JOINS}
       WHERE o.id = $1 AND o.student_id = $2
       ${ORDER_GROUP}`,
      [id, req.user.id]
    );
    if (!result.rows.length) throw notFound('Pedido no encontrado.');
    res.json(result.rows[0]);
  } catch (err) { next(err); }
};

// ─── ESTUDIANTE: Cancelar pedido propio (solo pendiente) ─────────────
export const cancelMyOrder = async (req, res, next) => {
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Pedido no encontrado.');
    const reason = cleanText(req.body?.reason, 500);
    const result = await pool.query(
      `UPDATE orders SET status = 'cancelled', cancelled_by_student = TRUE, cancelled_at = NOW(),
              cancel_reason = COALESCE($3, 'Cancelado por el estudiante')
       WHERE id = $1 AND student_id = $2 AND status = 'pending' RETURNING id`,
      [id, req.user.id, reason]
    );
    if (!result.rows.length)
      throw badRequest('Solo puedes cancelar tus pedidos que sigan pendientes.');
    await logAudit(null, 'student_cancel_order', 'order', id, {
      control_number: req.user.control_number, reason,
    });
    checkSoon();
    res.json({ message: 'Pedido cancelado.' });
  } catch (err) { next(err); }
};

// ─── ADMIN/AUX: Listar todos los pedidos ─────────────────────────────
export const listOrders = async (req, res, next) => {
  try {
    const { status, search, from, to } = req.query;
    const conditions = [];
    const params = [];
    let idx = 1;

    if (status) {
      if (!ORDER_STATUSES.includes(status)) throw badRequest('Estado inválido.');
      conditions.push(`o.status = $${idx}`); params.push(status); idx++;
    }
    if (search) {
      conditions.push(`(s.control_number ILIKE $${idx} OR s.full_name ILIKE $${idx})`);
      params.push(`%${search}%`); idx++;
    }
    if (from) { conditions.push(`o.created_at >= $${idx}`); params.push(parseOptionalDate(from, 'La fecha inicial')); idx++; }
    if (to) { conditions.push(`o.created_at <= $${idx}`); params.push(parseOptionalDate(to, 'La fecha final')); idx++; }

    const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';
    const page = parsePagination(req.query);
    let pageSql = '';
    if (page) {
      const total = await pool.query(
        `SELECT COUNT(*)::int AS n FROM orders o JOIN students s ON o.student_id = s.id ${where}`, params
      );
      res.set('X-Total-Count', String(total.rows[0].n));
      pageSql = `LIMIT ${page.limit} OFFSET ${page.offset}`;
    }

    const result = await pool.query(
      `SELECT ${ORDER_SELECT},
              s.id AS student_db_id, s.control_number, s.full_name AS student_name,
              s.career, s.group_name,
              (SELECT COUNT(*)::int FROM loans l2 WHERE l2.student_db_id = s.id AND ${overdueExpr('l2')}) AS student_overdue_loans
       FROM orders o
       JOIN students s ON o.student_id = s.id
       ${ORDER_JOINS}
       ${where}
       ${ORDER_GROUP}, s.id
       ORDER BY o.created_at DESC
       ${pageSql}`,
      params
    );
    res.json(result.rows);
  } catch (err) { next(err); }
};

// ─── ADMIN/AUX: Aprobar pedido → crear préstamo ───────────────────────
export const approveOrder = async (req, res, next) => {
  let client;
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Pedido no encontrado.');
    const staffId = req.user.id;
    const requestedDue = parseDueDate(req.body?.due_date);

    client = await pool.connect();
    await client.query('BEGIN');

    const order = (await client.query(
      `SELECT o.*, s.control_number, s.full_name AS student_name
       FROM orders o JOIN students s ON o.student_id = s.id
       WHERE o.id = $1 FOR UPDATE OF o`,
      [id]
    )).rows[0];
    if (!order) throw notFound('Pedido no encontrado.');
    if (order.status !== 'pending') throw badRequest(`El pedido ya está en estado "${order.status}".`);

    const items = (await client.query(
      'SELECT item_id, quantity FROM order_items WHERE order_id = $1',
      [id]
    )).rows;
    if (!items.length) throw badRequest('El pedido no tiene artículos.');

    const locked = await lockItemsForLoan(client, items);
    const dueDate = await resolveDueDate(client, requestedDue);
    await checkAgainstReservations(client, items, locked, dueDate);

    const loanId = (await client.query(
      `INSERT INTO loans (student_id, student_db_id, order_id, classroom, classroom_description, user_id, notes, due_date)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [order.control_number, order.student_id, order.id, order.classroom,
       order.classroom_description || null, staffId, order.observations || null, dueDate]
    )).rows[0].id;

    for (const { item_id, quantity } of items) {
      await client.query(
        'INSERT INTO loan_items (loan_id, item_id, quantity) VALUES ($1,$2,$3)',
        [loanId, item_id, quantity]
      );
      await takeStock(client, item_id, quantity);
    }

    await client.query(
      `UPDATE orders SET status = 'approved', approved_by = $1, approved_at = NOW() WHERE id = $2`,
      [staffId, id]
    );

    await client.query('COMMIT');
    await logAudit(staffId, 'approve_order', 'order', id, {
      loan_id: loanId, student: order.control_number, item_count: items.length,
    });
    await notifyApproved(order, items, dueDate).catch((e) => console.error('Aviso al alumno:', e.message));
    res.json({ message: 'Pedido aprobado. Préstamo creado correctamente.', loan_id: loanId, due_date: dueDate });
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    if (client) client.release();
  }
};

// Aviso al alumno: su pedido está listo para recoger
async function notifyApproved(order, items, dueDate) {
  const names = (await pool.query(
    'SELECT id, name FROM items WHERE id = ANY($1::int[])', [items.map((i) => i.item_id)])).rows;
  const byId = new Map(names.map((n) => [n.id, n.name]));
  const list = items.map((i) => `${i.quantity} × ${byId.get(i.item_id) || 'artículo'}`);
  const what = list.length > 3 ? `${list.slice(0, 3).join(', ')} y ${list.length - 3} más` : list.join(', ');
  const due = dueDate ? new Date(dueDate).toLocaleString('es-MX', {
    timeZone: process.env.TZ || 'America/Mexico_City', weekday: 'short', day: 'numeric', month: 'short',
    hour: '2-digit', minute: '2-digit',
  }) : null;
  await notifyStudent(order.student_id, {
    category: 'approved',
    title: `Tu pedido #${order.id} fue aprobado`,
    body: `Pasa al laboratorio por: ${what}.${due ? ` Devuélvelo a más tardar el ${due}.` : ''}`,
  });
  // También por correo (si están encendidos)
  await mailStudent(order.student_id, 'order_approved', (st, url) =>
    T.orderApproved({ name: st.full_name, id: order.id, items: list, due: dueDate, url }));
}

// ─── ADMIN/AUX: Cancelar / rechazar pedido ───────────────────────────
export const cancelOrder = async (req, res, next) => {
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Pedido no encontrado.');
    const reason = cleanText(req.body?.reason, 500);
    const result = await pool.query(
      `UPDATE orders SET status = 'cancelled', cancel_reason = $2, cancelled_by = $3, cancelled_at = NOW()
       WHERE id = $1 AND status = 'pending' RETURNING id, student_id`,
      [id, reason, req.user.id]
    );
    if (!result.rows.length) throw badRequest('Solo se pueden cancelar pedidos en estado pendiente.');

    await logAudit(req.user.id, 'cancel_order', 'order', id, { reason });
    await notifyStudent(result.rows[0].student_id, {
      category: 'rejected',
      title: `Tu pedido #${id} fue rechazado`,
      body: reason ? `Motivo: ${reason}` : 'Si tienes dudas, pregunta en el laboratorio.',
    }).catch((e) => console.error('Aviso al alumno:', e.message));
    mailStudent(result.rows[0].student_id, 'order_rejected', (st, url) =>
      T.orderRejected({ name: st.full_name, id, reason, url })).catch(() => {});
    res.json({ message: 'Pedido cancelado.' });
  } catch (err) { next(err); }
};
