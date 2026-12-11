import pool from '../../config/db.js';
import { checkAgainstReservations } from '../../utils/reservations.js';
import { logAudit } from '../../utils/auditHelper.js';
import {
  badRequest, notFound, cleanText, validateClassroom, parseItemList,
  parseOptionalDate, parsePagination, toPositiveInt, parseDueDate } from '../../utils/http.js';
import {
  lockItemsForLoan, takeStock, giveBackStock, resolveDueDate, overdueExpr,
} from '../../utils/stock.js';

const LOAN_STATUSES = ['active', 'partial', 'returned'];

export const listLoans = async (req, res, next) => {
  try {
    const { status, student_id, from, to, overdue } = req.query;
    const conditions = [];
    const params = [];
    let idx = 1;

    // status: active | partial | returned | open (active + partial)
    if (status === 'open') {
      conditions.push(`l.status IN ('active','partial')`);
    } else if (status) {
      if (!LOAN_STATUSES.includes(status)) throw badRequest('Estado inválido.');
      conditions.push(`l.status = $${idx}`); params.push(status); idx++;
    }
    if (overdue === 'true') conditions.push(overdueExpr('l'));
    if (student_id) { conditions.push(`(l.student_id ILIKE $${idx} OR l.requester_name ILIKE $${idx} OR s.full_name ILIKE $${idx})`); params.push(`%${student_id}%`); idx++; }
    if (from) { conditions.push(`l.created_at >= $${idx}`); params.push(parseOptionalDate(from, 'La fecha inicial')); idx++; }
    if (to) { conditions.push(`l.created_at <= $${idx}`); params.push(parseOptionalDate(to, 'La fecha final')); idx++; }

    const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';
    const page = parsePagination(req.query);
    let pageSql = '';
    if (page) {
      const total = await pool.query(`SELECT COUNT(*)::int AS n FROM loans l LEFT JOIN students s ON l.student_db_id = s.id ${where}`, params);
      res.set('X-Total-Count', String(total.rows[0].n));
      pageSql = `LIMIT ${page.limit} OFFSET ${page.offset}`;
    }

    const result = await pool.query(
      `SELECT l.*, u.full_name AS user_name, COALESCE(s.full_name, l.requester_name) AS student_name,
              COALESCE(s.career, l.requester_career) AS career,
              ${overdueExpr('l')} AS is_overdue,
              COUNT(li.id)::int AS item_count,
              COALESCE(SUM(li.quantity), 0)::int AS total_items,
              COALESCE(SUM(li.quantity - li.returned_qty), 0)::int AS pending_items,
              COALESCE(json_agg(json_build_object('name', i.name, 'quantity', li.quantity,
                                                  'pending', li.quantity - li.returned_qty, 'code', i.code,
                                                  'alt', json_build_array(i.general_code, i.inventory_number)) ORDER BY i.name)
                       FILTER (WHERE li.id IS NOT NULL), '[]') AS items
       FROM loans l
       LEFT JOIN users u ON l.user_id = u.id
       LEFT JOIN students s ON l.student_db_id = s.id
       LEFT JOIN loan_items li ON l.id = li.loan_id
       LEFT JOIN items i ON i.id = li.item_id
       ${where}
       GROUP BY l.id, u.full_name, s.full_name, s.career
       ORDER BY l.created_at DESC
       ${pageSql}`,
      params
    );
    res.json(result.rows);
  } catch (err) { next(err); }
};

export const getLoan = async (req, res, next) => {
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Préstamo no encontrado.');

    const loan = await pool.query(
      `SELECT l.*, u.full_name AS user_name, COALESCE(s.full_name, l.requester_name) AS student_name,
              ${overdueExpr('l')} AS is_overdue
       FROM loans l
       LEFT JOIN users u ON l.user_id = u.id
       LEFT JOIN students s ON l.student_db_id = s.id
       WHERE l.id = $1`,
      [id]
    );
    if (!loan.rows.length) throw notFound('Préstamo no encontrado.');

    const items = await pool.query(
      `SELECT li.*, i.name AS item_name, i.code AS item_code, i.general_code, i.inventory_number
       FROM loan_items li JOIN items i ON li.item_id = i.id
       WHERE li.loan_id = $1 ORDER BY i.name`,
      [id]
    );

    const returnHistory = await pool.query(
      `SELECT r.*, u.full_name AS user_name,
              COALESCE(json_agg(json_build_object(
                'item_name', i.name, 'quantity_returned', ri.quantity_returned, 'condition', ri.condition
              ) ORDER BY i.name) FILTER (WHERE ri.id IS NOT NULL), '[]') AS items
       FROM returns r
       LEFT JOIN users u ON r.user_id = u.id
       LEFT JOIN return_items ri ON ri.return_id = r.id
       LEFT JOIN items i ON ri.item_id = i.id
       WHERE r.loan_id = $1
       GROUP BY r.id, u.full_name
       ORDER BY r.created_at DESC`,
      [id]
    );

    res.json({ ...loan.rows[0], items: items.rows, return_history: returnHistory.rows });
  } catch (err) { next(err); }
};

async function findStudentDbId(client, controlNumber) {
  const r = await client.query('SELECT id FROM students WHERE control_number = $1', [controlNumber]);
  return r.rows[0]?.id ?? null;
}

export const createLoan = async (req, res, next) => {
  let client;
  try {
    const student_id = cleanText(req.body.student_id, 50);
    if (!student_id) throw badRequest('El número de control es requerido.');
    const classroom = req.body.classroom;
    const classroom_description = validateClassroom(classroom, req.body.classroom_description);
    const notes = cleanText(req.body.notes, 2000);
    const items = parseItemList(req.body.items);
    const requestedDue = parseDueDate(req.body.due_date);

    client = await pool.connect();
    await client.query('BEGIN');

    const locked = await lockItemsForLoan(client, items);
    const dueDate = await resolveDueDate(client, requestedDue);
    await checkAgainstReservations(client, items, locked, dueDate);
    const studentDbId = await findStudentDbId(client, student_id);

    const loanResult = await client.query(
      `INSERT INTO loans (student_id, student_db_id, classroom, classroom_description, user_id, notes, due_date)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [student_id, studentDbId, classroom, classroom_description, req.user.id, notes, dueDate]
    );
    const loanId = loanResult.rows[0].id;

    for (const { item_id, quantity } of items) {
      await client.query(
        'INSERT INTO loan_items (loan_id, item_id, quantity) VALUES ($1,$2,$3)',
        [loanId, item_id, quantity]
      );
      await takeStock(client, item_id, quantity);
    }

    await client.query('COMMIT');
    await logAudit(req.user.id, 'create_loan', 'loan', loanId, { student_id, classroom, item_count: items.length });
    res.status(201).json({ id: loanId, due_date: dueDate, message: 'Préstamo registrado correctamente.' });
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    if (client) client.release();
  }
};

export const updateLoan = async (req, res, next) => {
  let client;
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Préstamo no encontrado.');
    const student_id = cleanText(req.body.student_id, 50);
    if (!student_id) throw badRequest('El número de control es requerido.');
    const classroom = req.body.classroom;
    const classroom_description = validateClassroom(classroom, req.body.classroom_description);
    const notes = cleanText(req.body.notes, 2000);
    const items = parseItemList(req.body.items);
    const dueProvided = Object.prototype.hasOwnProperty.call(req.body, 'due_date');
    const newDue = parseOptionalDate(req.body.due_date, 'La fecha límite');

    client = await pool.connect();
    await client.query('BEGIN');

    // 1. El préstamo existe
    const loanCheck = await client.query('SELECT id, created_at, due_date FROM loans WHERE id = $1 FOR UPDATE', [id]);
    if (!loanCheck.rows.length) throw notFound('Préstamo no encontrado.');
    if (newDue && newDue < loanCheck.rows[0].created_at)
      throw badRequest('La fecha límite no puede ser anterior a la fecha del préstamo.');
    // Si la cambian, no puede quedar en el pasado (dejarla igual sí se permite)
    const oldDue = loanCheck.rows[0].due_date;
    if (newDue && (!oldDue || Math.abs(newDue - new Date(oldDue)) > 60 * 1000)) parseDueDate(newDue.toISOString());

    // 2. Artículos actuales
    const currentItems = (await client.query(
      'SELECT id, item_id, quantity, returned_qty FROM loan_items WHERE loan_id = $1 FOR UPDATE',
      [id]
    )).rows;
    const currentMap = new Map(currentItems.map(i => [i.item_id, i]));
    const newMap = new Map(items.map(i => [i.item_id, i]));

    // 3. Validar reglas y juntar los aumentos para verificar stock en bloque
    const increases = [];
    for (const { item_id, quantity } of items) {
      const cur = currentMap.get(item_id);
      if (!cur) {
        increases.push({ item_id, quantity });
      } else if (quantity > cur.quantity) {
        increases.push({ item_id, quantity: quantity - cur.quantity });
      } else if (quantity < cur.returned_qty) {
        throw badRequest(`No puedes reducir la cantidad por debajo de las devoluciones ya registradas (${cur.returned_qty}).`);
      }
    }
    for (const cur of currentItems) {
      if (!newMap.has(cur.item_id) && cur.returned_qty > 0)
        throw badRequest(`No puedes eliminar un artículo que ya tiene devoluciones registradas. Reduce su cantidad a ${cur.returned_qty}.`);
    }
    if (increases.length) await lockItemsForLoan(client, increases);

    // 4. Aplicar cambios
    for (const { item_id, quantity } of items) {
      const cur = currentMap.get(item_id);
      if (!cur) {
        await client.query(
          'INSERT INTO loan_items (loan_id, item_id, quantity, returned_qty) VALUES ($1,$2,$3,0)',
          [id, item_id, quantity]
        );
        await takeStock(client, item_id, quantity);
        continue;
      }
      const diff = quantity - cur.quantity;
      if (diff === 0) continue;
      await client.query('UPDATE loan_items SET quantity = $1 WHERE id = $2', [quantity, cur.id]);
      if (diff > 0) await takeStock(client, item_id, diff);
      else await giveBackStock(client, item_id, -diff);
    }
    for (const cur of currentItems) {
      if (newMap.has(cur.item_id)) continue;
      await client.query('DELETE FROM loan_items WHERE id = $1', [cur.id]);
      await giveBackStock(client, cur.item_id, cur.quantity);
    }

    // 5. Datos generales
    const studentDbId = await findStudentDbId(client, student_id);
    await client.query(
      `UPDATE loans SET student_id = $1, student_db_id = $2, classroom = $3,
              classroom_description = $4, notes = $5
              ${dueProvided ? ', due_date = $7' : ''}
       WHERE id = $6`,
      dueProvided
        ? [student_id, studentDbId, classroom, classroom_description, notes, id, newDue]
        : [student_id, studentDbId, classroom, classroom_description, notes, id]
    );

    // 6. Recalcular estado
    const st = (await client.query(
      'SELECT COALESCE(SUM(quantity),0)::int AS total, COALESCE(SUM(returned_qty),0)::int AS returned FROM loan_items WHERE loan_id = $1',
      [id]
    )).rows[0];
    const newStatus = st.total > 0 && st.total === st.returned ? 'returned' : st.returned > 0 ? 'partial' : 'active';
    await client.query('UPDATE loans SET status = $1 WHERE id = $2', [newStatus, id]);

    await client.query('COMMIT');
    await logAudit(req.user.id, 'update_loan', 'loan', id, { student_id, classroom, item_count: items.length });
    res.json({ id, message: 'Préstamo modificado correctamente.', status: newStatus });
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    if (client) client.release();
  }
};
