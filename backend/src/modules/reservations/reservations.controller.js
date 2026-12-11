// Reservas de material para otra fecha (prácticas, clases).
//   - El personal las crea ya confirmadas (para un profesor o alumno).
//   - Un alumno la pide desde el portal: queda pendiente hasta que el personal la confirme.
//   - El día de la práctica, "Entregar" crea el préstamo con esas piezas.
import pool from '../../config/db.js';
import { logAudit } from '../../utils/auditHelper.js';
import { badRequest, notFound, cleanText, toPositiveInt, validateClassroom, parseItemList, parseOptionalDate } from '../../utils/http.js';
import { lockItemsForLoan, takeStock, LAB_TZ } from '../../utils/stock.js';
import { availabilityFor, assertAvailable } from '../../utils/reservations.js';
import { lateInfo, blockedMessage } from '../../utils/lateness.js';
import { createNotifications } from '../notifications/notifications.service.js';
import { notifyStudent } from '../students/studentNotifications.js';

const MAX_DAYS_AHEAD = 60;
const MAX_HOURS = 7 * 24;

const fmt = (d) => new Date(d).toLocaleString('es-MX', { timeZone: LAB_TZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function readWindow(body) {
  const starts = parseOptionalDate(body.starts_at, 'La fecha de inicio');
  const ends = parseOptionalDate(body.ends_at, 'La fecha de fin');
  if (!starts || !ends) throw badRequest('Indica cuándo empieza y cuándo termina la reserva.');
  if (starts.getTime() < Date.now() - 5 * 60000) throw badRequest('La reserva debe empezar a partir de ahora.');
  if (ends <= starts) throw badRequest('La hora de fin debe ser después de la de inicio.');
  if (starts.getTime() > Date.now() + MAX_DAYS_AHEAD * 86400000) throw badRequest(`Solo se puede reservar con ${MAX_DAYS_AHEAD} días de anticipación como máximo.`);
  if (ends - starts > MAX_HOURS * 3600000) throw badRequest('Una reserva no puede durar más de 7 días.');
  return { starts, ends };
}

const SELECT = `
  SELECT r.*, cu.full_name AS created_by_name, du.full_name AS decided_by_name, s.full_name AS student_name,
         COALESCE(json_agg(json_build_object('item_id', ri.item_id, 'name', i.name, 'code', i.code, 'quantity', ri.quantity)
                  ORDER BY i.name) FILTER (WHERE ri.item_id IS NOT NULL), '[]') AS items
    FROM reservations r
    LEFT JOIN reservation_items ri ON ri.reservation_id = r.id
    LEFT JOIN items i ON i.id = ri.item_id
    LEFT JOIN users cu ON cu.id = r.created_by
    LEFT JOIN users du ON du.id = r.decided_by
    LEFT JOIN students s ON s.id = r.student_db_id`;

async function getOne(db, id) {
  return (await db.query(`${SELECT} WHERE r.id = $1 GROUP BY r.id, cu.full_name, du.full_name, s.full_name`, [id])).rows[0];
}

async function insertReservation(client, d, items) {
  const id = (await client.query(
    `INSERT INTO reservations (student_db_id, requester, control_number, classroom, classroom_description,
                               starts_at, ends_at, status, notes, created_by, decided_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
    [d.student_db_id, d.requester, d.control_number, d.classroom, d.classroom_description,
     d.starts, d.ends, d.status, d.notes, d.created_by, d.decided_by])).rows[0].id;
  for (const it of items) {
    await client.query('INSERT INTO reservation_items (reservation_id, item_id, quantity) VALUES ($1,$2,$3)', [id, it.item_id, it.quantity]);
  }
  return id;
}

// ── Personal ─────────────────────────────────────────────────────────
export const listReservations = async (req, res, next) => {
  try {
    const status = String(req.query.status || 'upcoming');
    let where = `r.status IN ('pending','confirmed') AND r.ends_at > NOW()`;
    if (status === 'past') where = `(r.status IN ('delivered','rejected','cancelled') OR r.ends_at <= NOW())`;
    const order = status === 'past' ? 'ORDER BY r.starts_at DESC LIMIT 200' : 'ORDER BY r.starts_at ASC';
    const r = await pool.query(`${SELECT} WHERE ${where} GROUP BY r.id, cu.full_name, du.full_name, s.full_name ${order}`);
    res.json(r.rows);
  } catch (err) { next(err); }
};

/** ¿Alcanza? Para avisar mientras se arma la reserva (sin guardar nada). */
export const checkAvailability = async (req, res, next) => {
  try {
    const { starts, ends } = readWindow(req.body);
    const items = parseItemList(req.body.items);
    const avail = await availabilityFor(pool, items, starts, ends, toPositiveInt(req.body.exclude_id));
    res.json([...avail.entries()].map(([item_id, a]) => ({ item_id, ...a, ok: a.requested <= a.can })));
  } catch (err) { next(err); }
};

export const createReservation = async (req, res, next) => {
  let client;
  try {
    const { starts, ends } = readWindow(req.body);
    const items = parseItemList(req.body.items);
    const requester = cleanText(req.body.requester, 255);
    const control = cleanText(req.body.control_number, 50);
    if (!requester && !control) throw badRequest('Escribe quién la pide (nombre del profesor o número de control).');
    const classroom = req.body.classroom || 'A';
    const classroom_description = validateClassroom(classroom, req.body.classroom_description);
    client = await pool.connect();
    await client.query('BEGIN');
    // Una reserva a la vez: se bloquean los artículos para que dos no tomen lo mismo
    for (const it of [...items].sort((a, b) => a.item_id - b.item_id)) await client.query('SELECT id FROM items WHERE id = $1 FOR UPDATE', [it.item_id]);
    assertAvailable(await availabilityFor(client, items, starts, ends));
    const st = control ? (await client.query('SELECT id, full_name FROM students WHERE control_number = $1', [control])).rows[0] : null;
    const id = await insertReservation(client, {
      student_db_id: st?.id || null, requester: requester || st?.full_name || control, control_number: control || null,
      classroom, classroom_description, starts, ends, status: 'confirmed', notes: cleanText(req.body.notes, 1000),
      created_by: req.user.id, decided_by: req.user.id,
    }, items);
    await client.query('COMMIT');
    await logAudit(req.user.id, 'create_reservation', 'reservation', id, { requester: requester || control, starts_at: starts, items: items.length });
    res.status(201).json(await getOne(pool, id));
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally { if (client) client.release(); }
};

/** Confirmar, rechazar o cancelar. */
export const decideReservation = async (req, res, next) => {
  let client;
  try {
    const id = toPositiveInt(req.params.id);
    const action = String(req.body.action || '');
    if (!['confirm', 'reject', 'cancel'].includes(action)) throw badRequest('Acción inválida.');
    const reason = cleanText(req.body.reason, 500);
    if (action === 'reject' && !reason) throw badRequest('Escribe el motivo para que el alumno lo vea.');
    client = await pool.connect();
    await client.query('BEGIN');
    const r = (await client.query('SELECT * FROM reservations WHERE id = $1 FOR UPDATE', [id])).rows[0];
    if (!r) throw notFound('Reserva no encontrada.');
    if (!['pending', 'confirmed'].includes(r.status)) throw badRequest('Esta reserva ya no está activa.');
    if (action === 'confirm' && r.status !== 'pending') throw badRequest('Ya está confirmada.');
    if (action === 'confirm') {
      const items = (await client.query('SELECT item_id, quantity FROM reservation_items WHERE reservation_id = $1', [id])).rows;
      assertAvailable(await availabilityFor(client, items, r.starts_at, r.ends_at, id));
    }
    const status = { confirm: 'confirmed', reject: 'rejected', cancel: 'cancelled' }[action];
    await client.query('UPDATE reservations SET status = $2, decided_by = $3, reject_reason = $4 WHERE id = $1', [id, status, req.user.id, reason]);
    await client.query('COMMIT');
    if (r.student_db_id && action !== 'cancel') {
      await notifyStudent(r.student_db_id, action === 'confirm'
        ? { category: 'approved', title: 'Tu reserva quedó confirmada', body: `Para el ${fmt(r.starts_at)}. Pasa por el material a esa hora.`, url: '/student/orders' }
        : { category: 'rejected', title: 'No se pudo apartar tu reserva', body: reason, url: '/student/orders' }).catch(() => {});
    }
    await logAudit(req.user.id, `reservation_${action}`, 'reservation', id, { reason });
    res.json(await getOne(pool, id));
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally { if (client) client.release(); }
};

/** Entregar: crea el préstamo con las piezas apartadas (vence cuando termina la reserva). */
export const deliverReservation = async (req, res, next) => {
  let client;
  try {
    const id = toPositiveInt(req.params.id);
    client = await pool.connect();
    await client.query('BEGIN');
    const r = (await client.query('SELECT * FROM reservations WHERE id = $1 FOR UPDATE', [id])).rows[0];
    if (!r) throw notFound('Reserva no encontrada.');
    if (r.status !== 'confirmed') throw badRequest(r.status === 'pending' ? 'Primero confirma la reserva.' : 'Esta reserva ya no está activa.');
    if (new Date(r.starts_at).getTime() - Date.now() > 12 * 3600000) throw badRequest('Todavía falta mucho para la reserva: se entrega el mismo día.');
    if (new Date(r.ends_at) <= new Date()) throw badRequest('La reserva ya terminó. Registra un préstamo normal.');
    const items = (await client.query('SELECT item_id, quantity FROM reservation_items WHERE reservation_id = $1', [id])).rows;
    await lockItemsForLoan(client, items);
    const control = r.control_number || '';
    const loanId = (await client.query(
      `INSERT INTO loans (student_id, student_db_id, requester_name, classroom, classroom_description, user_id, notes, due_date)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [control || r.requester.slice(0, 50), r.student_db_id, r.student_db_id ? null : r.requester, r.classroom,
       r.classroom_description, req.user.id, [`Reserva #${id}`, r.notes].filter(Boolean).join(' · '), r.ends_at])).rows[0].id;
    for (const { item_id, quantity } of items) {
      await client.query('INSERT INTO loan_items (loan_id, item_id, quantity) VALUES ($1,$2,$3)', [loanId, item_id, quantity]);
      await takeStock(client, item_id, quantity);
    }
    await client.query(`UPDATE reservations SET status = 'delivered', loan_id = $2 WHERE id = $1`, [id, loanId]);
    await client.query('COMMIT');
    await logAudit(req.user.id, 'reservation_deliver', 'reservation', id, { loan_id: loanId });
    res.json({ loan_id: loanId });
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally { if (client) client.release(); }
};

// ── Alumno (portal) ─────────────────────────────────────────────────
export const myReservations = async (req, res, next) => {
  try {
    const r = await pool.query(
      `${SELECT} WHERE r.student_db_id = $1 AND r.created_at > NOW() - INTERVAL '120 days'
       GROUP BY r.id, cu.full_name, du.full_name, s.full_name ORDER BY r.starts_at DESC LIMIT 50`, [req.user.id]);
    res.json(r.rows);
  } catch (err) { next(err); }
};

export const requestReservation = async (req, res, next) => {
  let client;
  try {
    const { starts, ends } = readWindow(req.body);
    if (starts.getTime() < Date.now() + 2 * 3600000) throw badRequest('Para hoy mismo haz un pedido normal. Las reservas son para otro día o con al menos 2 horas de anticipación.');
    const items = parseItemList(req.body.items);
    const classroom = req.body.classroom;
    const classroom_description = validateClassroom(classroom, req.body.classroom_description);
    const late = await lateInfo(pool, req.user.id);
    if (late.blocked_until) throw badRequest(blockedMessage(late));
    const open = (await pool.query(`SELECT COUNT(*)::int AS n FROM reservations WHERE student_db_id = $1 AND status IN ('pending','confirmed') AND ends_at > NOW()`, [req.user.id])).rows[0].n;
    if (open >= 3) throw badRequest('Ya tienes 3 reservas activas. Espera a que pasen o cancela alguna.');
    // Solo lo que el alumno puede ver en el catálogo
    const visible = (await pool.query('SELECT id FROM items WHERE id = ANY($1::int[]) AND active AND lendable AND visible_to_students', [items.map((i) => i.item_id)])).rows.length;
    if (visible !== items.length) throw badRequest('Algún artículo ya no está disponible en el catálogo.');
    client = await pool.connect();
    await client.query('BEGIN');
    for (const it of [...items].sort((a, b) => a.item_id - b.item_id)) await client.query('SELECT id FROM items WHERE id = $1 FOR UPDATE', [it.item_id]);
    assertAvailable(await availabilityFor(client, items, starts, ends));
    const id = await insertReservation(client, {
      student_db_id: req.user.id, requester: req.user.full_name, control_number: req.user.control_number,
      classroom, classroom_description, starts, ends, status: 'pending', notes: cleanText(req.body.notes, 1000),
      created_by: null, decided_by: null,
    }, items);
    await client.query('COMMIT');
    await createNotifications([{ category: 'orders', url: '/reservations', title: `${req.user.full_name} pidió una reserva`, body: `Para el ${fmt(starts)}` }]).catch(() => {});
    res.status(201).json(await getOne(pool, id));
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally { if (client) client.release(); }
};

export const cancelMyReservation = async (req, res, next) => {
  try {
    const id = toPositiveInt(req.params.id);
    const r = await pool.query(
      `UPDATE reservations SET status = 'cancelled' WHERE id = $1 AND student_db_id = $2 AND status IN ('pending','confirmed') RETURNING id`,
      [id, req.user.id]);
    if (!r.rows.length) throw badRequest('Esa reserva ya no se puede cancelar.');
    res.json({ ok: true });
  } catch (err) { next(err); }
};
