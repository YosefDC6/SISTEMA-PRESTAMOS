import pool from '../../config/db.js';
import { consumeTickets } from '../maintenance/maintenance.service.js';
import { logAudit } from '../../utils/auditHelper.js';
import {
  HttpError, badRequest, notFound, cleanText, toPositiveInt, toNonNegativeInt,
} from '../../utils/http.js';
import { refreshItemStatus, overdueExpr, LAB_TZ } from '../../utils/stock.js';
import { storeImage, deleteStoredImage } from '../../utils/images.js';
import {
  readImportRequest, activeCategoryIds, rowNumber, parseYesNo, parseQty, checkCategory,
  nextCodeNumber, formatCode, parseCondition, parseDateOnly,
  hasValue,
} from '../../utils/importer.js';

const ITEM_STATUSES = ['available', 'loaned', 'review', 'out_of_service'];

// Datos de inventario (marca, serie, ubicación…). Se guardan igual en el alta,
// la edición y la importación.
const EXTRA_FIELDS = ['brand', 'serial_number', 'inventory_number', 'location', 'responsible', 'acquired_at', 'condition'];

function readExtra(body) {
  const condition = hasValue(body.condition) ? parseCondition(body.condition) : 'good';
  if (!condition) throw badRequest('Estado físico no reconocido (usa Bueno, Regular, Dañado o De baja).');
  return {
    brand: cleanText(body.brand, 100),
    serial_number: cleanText(body.serial_number, 150),
    inventory_number: cleanText(body.inventory_number, 100),
    location: cleanText(body.location, 150),
    responsible: cleanText(body.responsible, 150),
    acquired_at: parseDateOnly(body.acquired_at),
    condition,
  };
}

// Unidades prestadas en este momento (préstamos abiertos)
const LOANED_SUBQUERY = `(
  SELECT COALESCE(SUM(li.quantity - li.returned_qty), 0)::int
  FROM loan_items li JOIN loans l ON l.id = li.loan_id
  WHERE li.item_id = i.id AND l.status <> 'returned'
)`;

export const listItems = async (req, res, next) => {
  try {
    const { search, category, status, lowStock, lendable } = req.query;
    const conditions = ['i.active = TRUE'];
    const params = [];
    let idx = 1;

    if (search) {
      conditions.push(`(i.name ILIKE $${idx} OR i.code ILIKE $${idx} OR i.brand ILIKE $${idx} OR i.model ILIKE $${idx}
        OR i.serial_number ILIKE $${idx} OR i.inventory_number ILIKE $${idx} OR i.general_code ILIKE $${idx}
        OR i.location ILIKE $${idx})`);
      params.push(`%${String(search).slice(0, 100)}%`); idx++;
    }
    if (category) {
      const c = toPositiveInt(category);
      if (!c) throw badRequest('Categoría inválida.');
      conditions.push(`i.category_id = $${idx}`); params.push(c); idx++;
    }
    if (lendable === 'true') conditions.push('i.lendable = TRUE');
    if (lendable === 'false') conditions.push('i.lendable = FALSE');
    if (status) {
      if (!ITEM_STATUSES.includes(status)) throw badRequest('Estado inválido.');
      conditions.push(`i.status = $${idx}`); params.push(status); idx++;
    }
    if (lowStock === 'true') conditions.push(`i.min_stock > 0 AND i.available_qty <= i.min_stock`);

    const result = await pool.query(
      `SELECT i.*, c.name AS category_name, ${LOANED_SUBQUERY} AS loaned_qty
       FROM items i
       LEFT JOIN categories c ON i.category_id = c.id
       WHERE ${conditions.join(' AND ')}
       ORDER BY i.name ASC`,
      params
    );
    res.json(result.rows);
  } catch (err) { next(err); }
};

export const getItem = async (req, res, next) => {
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Artículo no encontrado.');
    const result = await pool.query(
      `SELECT i.*, c.name AS category_name, ${LOANED_SUBQUERY} AS loaned_qty
       FROM items i LEFT JOIN categories c ON i.category_id = c.id WHERE i.id = $1`,
      [id]
    );
    if (!result.rows.length) throw notFound('Artículo no encontrado.');
    res.json(result.rows[0]);
  } catch (err) { next(err); }
};

/**
 * Historial de un artículo: cada préstamo (quién, cuándo, cuánto) con sus
 * devoluciones (cuándo, cuánto y en qué estado regresó, quién lo recibió).
 */
export const getItemHistory = async (req, res, next) => {
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Artículo no encontrado.');
    const item = (await pool.query(
      'SELECT id, code, name, total_qty, available_qty, review_qty, damaged_qty FROM items WHERE id = $1', [id]
    )).rows[0];
    if (!item) throw notFound('Artículo no encontrado.');

    const loans = (await pool.query(
      `SELECT l.id AS loan_id, l.created_at, l.due_date, l.status, l.classroom, l.classroom_description,
              l.student_id AS control_number, COALESCE(s.full_name, l.requester_name) AS student_name, u.full_name AS lent_by,
              ${overdueExpr('l')} AS is_overdue,
              li.quantity, li.returned_qty,
              COALESCE((
                SELECT json_agg(json_build_object(
                         'date', r.created_at, 'quantity', ri.quantity_returned, 'condition', ri.condition,
                         'notes', r.notes, 'received_by', ru.full_name) ORDER BY r.created_at)
                FROM return_items ri
                JOIN returns r ON r.id = ri.return_id
                LEFT JOIN users ru ON ru.id = r.user_id
                WHERE ri.loan_item_id = li.id
              ), '[]') AS returns
       FROM loan_items li
       JOIN loans l ON l.id = li.loan_id
       LEFT JOIN students s ON s.id = l.student_db_id OR (l.student_db_id IS NULL AND s.control_number = l.student_id)
       LEFT JOIN users u ON u.id = l.user_id
       WHERE li.item_id = $1
       ORDER BY l.created_at DESC
       LIMIT 300`,
      [id]
    )).rows;

    const stats = (await pool.query(
      `SELECT COUNT(DISTINCT li.loan_id)::int AS times,
              COALESCE(SUM(li.quantity), 0)::int AS units,
              COUNT(DISTINCT l.student_id)::int AS students,
              COALESCE((SELECT SUM(ri.quantity_returned) FROM return_items ri
                        WHERE ri.item_id = $1 AND ri.condition IN ('damaged', 'incomplete')), 0)::int AS damaged_units,
              MAX(l.created_at) AS last_loan
       FROM loan_items li JOIN loans l ON l.id = li.loan_id
       WHERE li.item_id = $1`,
      [id]
    )).rows[0];

    // Lo demás que le ha pasado: mantenimiento, conteos, reservas y cambios en el inventario
    const maintenance = (await pool.query(
      `SELECT t.id, t.quantity, t.kind, t.problem, t.status, t.resolution, t.opened_at, t.closed_at, t.source, t.loan_id,
              ou.full_name AS opened_by, cu.full_name AS closed_by
         FROM maintenance_tickets t LEFT JOIN users ou ON ou.id = t.opened_by LEFT JOIN users cu ON cu.id = t.closed_by
        WHERE t.item_id = $1 ORDER BY t.opened_at DESC LIMIT 100`, [id])).rows;
    const counts = (await pool.query(
      `SELECT c.id, c.closed_at, c.applied_at, cl.expected_qty, cl.counted_qty, u.full_name AS by_name
         FROM inventory_count_lines cl JOIN inventory_counts c ON c.id = cl.count_id
         LEFT JOIN users u ON u.id = c.closed_by
        WHERE cl.item_id = $1 AND c.status = 'closed' ORDER BY c.closed_at DESC LIMIT 30`, [id])).rows;
    const changes = (await pool.query(
      `SELECT a.created_at, a.action, a.detail, u.full_name AS by_name
         FROM audit_log a LEFT JOIN users u ON u.id = a.user_id
        WHERE a.entity_type = 'item' AND a.entity_id = $1 ORDER BY a.created_at DESC LIMIT 100`, [id])).rows;
    const reservations = (await pool.query(
      `SELECT r.id, r.requester, r.starts_at, r.ends_at, r.status, ri.quantity
         FROM reservation_items ri JOIN reservations r ON r.id = ri.reservation_id
        WHERE ri.item_id = $1 AND r.status IN ('pending','confirmed') AND r.ends_at > NOW()
        ORDER BY r.starts_at LIMIT 20`, [id])).rows;

    res.json({ item, stats, loans, maintenance, counts, changes, reservations });
  } catch (err) { next(err); }
};

export const getNextCode = async (req, res, next) => {
  try {
    // Considera también artículos dados de baja para no repetir códigos
    const result = await pool.query(
      `SELECT COALESCE(MAX((regexp_match(code, '(\\d+)$'))[1]::bigint), 0) AS max_num FROM items`
    );
    const nextNum = Number(result.rows[0].max_num) + 1;
    res.json({ next_code: `ITEM-${String(nextNum).padStart(3, '0')}` });
  } catch (err) { next(err); }
};

export const checkCode = async (req, res, next) => {
  try {
    const code = cleanText(req.query.code, 100);
    if (!code) throw badRequest('Código requerido.');
    const excludeId = toPositiveInt(req.query.excludeId);

    const params = [code];
    let query = `SELECT id, name, active FROM items WHERE code = $1`;
    if (excludeId) { query += ` AND id != $2`; params.push(excludeId); }
    const result = await pool.query(query, params);
    const exists = result.rows.length > 0;
    res.json({ exists, isInactive: exists ? !result.rows[0].active : false, item: exists ? result.rows[0] : null });
  } catch (err) { next(err); }
};

function readItemBody(body) {
  const code = cleanText(body.code, 100);
  const name = cleanText(body.name, 255);
  const total_qty = toNonNegativeInt(body.total_qty);
  const min_stock = body.min_stock === undefined || body.min_stock === '' ? 0 : toNonNegativeInt(body.min_stock);
  if (!code || !name) throw badRequest('Código y nombre son requeridos.');
  if (total_qty === null) throw badRequest('La cantidad total debe ser un número entero mayor o igual a 0.');
  if (min_stock === null) throw badRequest('El stock mínimo debe ser un número entero mayor o igual a 0.');
  const category_id = body.category_id ? toPositiveInt(body.category_id) : null;
  if (body.category_id && !category_id) throw badRequest('Categoría inválida.');
  return {
    code, name, total_qty, min_stock, category_id,
    description: cleanText(body.description, 2000),
    model: cleanText(body.model, 100),
    observations: cleanText(body.observations, 2000),
    visible_to_students: body.visible_to_students !== false,
    lendable: body.lendable !== false,
    ...readExtra(body),
  };
}

const COLS = ['name', 'category_id', 'description', 'model', 'min_stock', 'observations', 'visible_to_students', 'lendable', ...EXTRA_FIELDS];

export const createItem = async (req, res, next) => {
  try {
    const d = readItemBody(req.body);
    const image_url = await storeImage(req.body.image_url, 'items');
    const vals = COLS.map((c) => d[c]);

    const dup = await pool.query('SELECT id, active, image_url FROM items WHERE code = $1', [d.code]);
    if (dup.rows.length > 0) {
      if (dup.rows[0].active) {
        await deleteStoredImage(image_url);
        throw new HttpError(409, `El código "${d.code}" ya está en uso. Por favor elige otro.`);
      }
      // Estaba dado de baja: se reactiva con los datos nuevos
      const existingId = dup.rows[0].id;
      const result = await pool.query(
        `UPDATE items SET ${COLS.map((c, k) => `${c}=$${k + 1}`).join(', ')}, active = TRUE, image_url = $${COLS.length + 1},
                total_qty = $${COLS.length + 2}, available_qty = $${COLS.length + 2}, review_qty = 0, damaged_qty = 0, status = 'available'
         WHERE id = $${COLS.length + 3} RETURNING *`,
        [...vals, image_url, d.total_qty, existingId]
      );
      if (dup.rows[0].image_url !== image_url) await deleteStoredImage(dup.rows[0].image_url);
      await logAudit(req.user.id, 'reactivate_item', 'item', existingId, { code: d.code, name: d.name, total_qty: d.total_qty });
      return res.status(201).json(result.rows[0]);
    }

    const result = await pool.query(
      `INSERT INTO items (code, image_url, total_qty, available_qty, ${COLS.join(', ')})
       VALUES ($1, $2, $3, $3, ${COLS.map((_, k) => `$${k + 4}`).join(', ')}) RETURNING *`,
      [d.code, image_url, d.total_qty, ...vals]
    );
    await logAudit(req.user.id, 'create_item', 'item', result.rows[0].id, { code: d.code, name: d.name, total_qty: d.total_qty, lendable: d.lendable });
    res.status(201).json(result.rows[0]);
  } catch (err) { next(err); }
};

/** Marca o desmarca "Se presta". Al marcarlo, el artículo aparece en el catálogo de los alumnos. */
export const setLendable = async (req, res, next) => {
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Artículo no encontrado.');
    if (typeof req.body?.lendable !== 'boolean') throw badRequest('Indica si se presta (sí o no).');
    const on = req.body.lendable;
    const r = await pool.query(
      `UPDATE items SET lendable = $2::boolean,
              visible_to_students = CASE WHEN $2::boolean THEN TRUE ELSE visible_to_students END
        WHERE id = $1 AND active = TRUE RETURNING id, name, lendable`, [id, on]);
    if (!r.rows.length) throw notFound('Artículo no encontrado.');
    await logAudit(req.user.id, on ? 'item_lendable_on' : 'item_lendable_off', 'item', id, { name: r.rows[0].name });
    res.json(r.rows[0]);
  } catch (err) { next(err); }
};

export const updateItem = async (req, res, next) => {
  let client;
  let newImage = null;
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Artículo no encontrado.');
    const d = readItemBody(req.body);

    client = await pool.connect();
    await client.query('BEGIN');
    const cur = (await client.query('SELECT * FROM items WHERE id = $1 FOR UPDATE', [id])).rows[0];
    if (!cur) throw notFound('Artículo no encontrado.');

    if (d.code !== cur.code) {
      const dup = await client.query(`SELECT id, active FROM items WHERE code = $1 AND id != $2`, [d.code, id]);
      if (dup.rows.length > 0) {
        throw new HttpError(409, dup.rows[0].active
          ? `El código "${d.code}" ya está en uso. Por favor elige otro.`
          : `El código "${d.code}" pertenece a un artículo dado de baja. Por favor usa otro.`);
      }
    }

    // Unidades fuera del almacén: prestadas + en revisión + dañadas.
    const outOfStock = cur.total_qty - cur.available_qty;
    if (d.total_qty < outOfStock)
      throw badRequest(`No puedes dejar el total en ${d.total_qty}: hay ${outOfStock} unidad(es) prestadas, en revisión o dañadas. El mínimo es ${outOfStock}.`);
    const newAvailable = d.total_qty - outOfStock;

    let image_url = cur.image_url;
    if (req.body.image_url !== undefined) {
      image_url = await storeImage(req.body.image_url, 'items');
      if (image_url !== cur.image_url) newImage = image_url;
    }

    const result = await client.query(
      `UPDATE items SET code=$1, image_url=$2, total_qty=$3, available_qty=$4,
              ${COLS.map((c, k) => `${c}=$${k + 5}`).join(', ')}
       WHERE id=$${COLS.length + 5} RETURNING *`,
      [d.code, image_url, d.total_qty, newAvailable, ...COLS.map((c) => d[c]), id]
    );
    await refreshItemStatus(client, id);
    await client.query('COMMIT');

    if (newImage) await deleteStoredImage(cur.image_url);
    await logAudit(req.user.id, 'update_item', 'item', id, { code: d.code, name: d.name, total_qty: d.total_qty });
    const fresh = await pool.query('SELECT * FROM items WHERE id = $1', [id]);
    res.json(fresh.rows[0] || result.rows[0]);
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    if (newImage) await deleteStoredImage(newImage);
    next(err);
  } finally {
    if (client) client.release();
  }
};

export const changeItemStatus = async (req, res, next) => {
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Artículo no encontrado.');
    const { status } = req.body;
    if (!ITEM_STATUSES.includes(status)) throw badRequest('Estado inválido.');

    const result = await pool.query(
      'UPDATE items SET status=$1 WHERE id=$2 AND active=TRUE RETURNING *',
      [status, id]
    );
    if (!result.rows.length) throw notFound('Artículo no encontrado.');
    // 'available' / 'loaned' se recalculan con base en las cantidades reales
    if (status === 'available' || status === 'loaned') await refreshItemStatus(pool, id);
    await logAudit(req.user.id, 'change_item_status', 'item', id, { status });
    const fresh = await pool.query('SELECT * FROM items WHERE id = $1', [id]);
    res.json(fresh.rows[0]);
  } catch (err) { next(err); }
};

/**
 * Mueve unidades entre "en revisión", "dañadas", "disponibles" o las da de baja.
 * body: { from: 'review'|'damaged', to: 'available'|'review'|'damaged'|'discard', quantity }
 */
export const moveUnits = async (req, res, next) => {
  let client;
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Artículo no encontrado.');
    const { from, to } = req.body;
    const quantity = toPositiveInt(req.body.quantity);
    const COL = { review: 'review_qty', damaged: 'damaged_qty' };
    if (!COL[from]) throw badRequest('Origen inválido (review o damaged).');
    if (!['available', 'review', 'damaged', 'discard'].includes(to) || to === from) throw badRequest('Destino inválido.');
    if (!quantity) throw badRequest('La cantidad debe ser un entero mayor a 0.');

    client = await pool.connect();
    await client.query('BEGIN');
    const it = (await client.query('SELECT * FROM items WHERE id = $1 AND active = TRUE FOR UPDATE', [id])).rows[0];
    if (!it) throw notFound('Artículo no encontrado.');
    if (it[COL[from]] < quantity)
      throw badRequest(`Solo hay ${it[COL[from]]} unidad(es) ${from === 'review' ? 'en revisión' : 'dañadas'}.`);

    const fromCol = COL[from];
    if (to === 'available') {
      await client.query(`UPDATE items SET ${fromCol} = ${fromCol} - $1, available_qty = available_qty + $1 WHERE id = $2`, [quantity, id]);
    } else if (to === 'discard') {
      await client.query(`UPDATE items SET ${fromCol} = ${fromCol} - $1, total_qty = total_qty - $1 WHERE id = $2`, [quantity, id]);
    } else {
      const toCol = COL[to];
      await client.query(`UPDATE items SET ${fromCol} = ${fromCol} - $1, ${toCol} = ${toCol} + $1 WHERE id = $2`, [quantity, id]);
    }
    // Los pendientes de mantenimiento se cierran o cambian de tipo igual
    const note = cleanText(req.body.resolution, 1000);
    if (to === 'available') await consumeTickets(client, id, from, quantity, { status: 'repaired', resolution: note, userId: req.user.id });
    else if (to === 'discard') await consumeTickets(client, id, from, quantity, { status: 'discarded', resolution: note, userId: req.user.id });
    else await consumeTickets(client, id, from, quantity, { status: 'moved', toKind: to, resolution: note, userId: req.user.id });
    await refreshItemStatus(client, id);
    await client.query('COMMIT');

    await logAudit(req.user.id, 'move_item_units', 'item', id, { name: it.name, from, to, quantity });
    const fresh = await pool.query('SELECT * FROM items WHERE id = $1', [id]);
    res.json(fresh.rows[0]);
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    if (client) client.release();
  }
};

export const deleteItem = async (req, res, next) => {
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Artículo no encontrado.');
    const loaned = await pool.query(
      `SELECT COALESCE(SUM(li.quantity - li.returned_qty),0)::int AS n
       FROM loan_items li JOIN loans l ON l.id = li.loan_id
       WHERE li.item_id = $1 AND l.status <> 'returned'`,
      [id]
    );
    if (loaned.rows[0].n > 0)
      throw badRequest(`No puedes dar de baja este artículo: tiene ${loaned.rows[0].n} unidad(es) prestadas.`);

    const result = await pool.query('UPDATE items SET active=FALSE WHERE id=$1 RETURNING id, name', [id]);
    if (!result.rows.length) throw notFound('Artículo no encontrado.');
    await logAudit(req.user.id, 'delete_item', 'item', id, { name: result.rows[0].name });
    res.json({ message: 'Artículo dado de baja correctamente.' });
  } catch (err) { next(err); }
};

export const getDashboardStats = async (req, res, next) => {
  try {
    const stats = (await pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE status = 'available') AS available,
        COUNT(*) FILTER (WHERE status = 'loaned') AS loaned,
        COUNT(*) FILTER (WHERE status = 'review') AS review,
        COUNT(*) FILTER (WHERE status = 'out_of_service') AS out_of_service,
        COUNT(*) FILTER (WHERE min_stock > 0 AND available_qty <= min_stock) AS low_stock,
        COALESCE(SUM(review_qty), 0)::int AS review_units,
        COALESCE(SUM(damaged_qty), 0)::int AS damaged_units
      FROM items WHERE active = TRUE AND lendable = TRUE
    `)).rows[0];

    const loanCounts = (await pool.query(`
      SELECT COUNT(*) FILTER (WHERE status IN ('active','partial'))::int AS open_loans,
             COUNT(*) FILTER (WHERE ${overdueExpr('loans')})::int AS overdue_loans
      FROM loans
    `)).rows[0];

    const pendingOrders = (await pool.query(
      `SELECT COUNT(*)::int AS n FROM orders WHERE status = 'pending'`
    )).rows[0].n;

    const loaned = await pool.query(`
      SELECT i.id, i.name, i.code, i.available_qty, i.total_qty,
             SUM(li.quantity - li.returned_qty)::int AS currently_loaned
      FROM loan_items li
      JOIN loans l ON li.loan_id = l.id
      JOIN items i ON li.item_id = i.id
      WHERE l.status IN ('active','partial') AND (li.quantity - li.returned_qty) > 0
      GROUP BY i.id, i.name, i.code, i.available_qty, i.total_qty
      ORDER BY i.name
    `);

    const available = await pool.query(`
      SELECT i.id, i.name, i.code, i.available_qty, c.name AS category_name
      FROM items i
      LEFT JOIN categories c ON i.category_id = c.id
      WHERE i.status = 'available' AND i.active = TRUE AND i.lendable = TRUE AND i.available_qty > 0
      ORDER BY i.name
      LIMIT 20
    `);

    const lowStockItems = await pool.query(`
      SELECT id, name, code, available_qty, min_stock, total_qty
      FROM items
      WHERE active = TRUE AND lendable = TRUE AND min_stock > 0 AND available_qty <= min_stock
      ORDER BY (available_qty::float / NULLIF(min_stock, 0)) ASC, name
      LIMIT 20
    `);

    const openLoansDetail = await pool.query(`
      SELECT l.id, l.student_id, l.classroom, l.classroom_description, l.created_at, l.due_date, l.status,
             ${overdueExpr('l')} AS is_overdue,
             u.full_name AS user_name, COALESCE(s.full_name, l.requester_name) AS student_name,
             COUNT(li.id)::int AS item_count
      FROM loans l
      LEFT JOIN users u ON l.user_id = u.id
      LEFT JOIN students s ON l.student_db_id = s.id
      LEFT JOIN loan_items li ON l.id = li.loan_id
      WHERE l.status IN ('active','partial')
      GROUP BY l.id, u.full_name, s.full_name
      ORDER BY ${overdueExpr('l')} DESC, l.due_date ASC NULLS LAST, l.created_at DESC
      LIMIT 10
    `);

    // La bitácora reciente solo se envía a administradores
    let recentAudit = { rows: [] };
    if (req.user.role === 'admin') {
      recentAudit = await pool.query(`
        SELECT a.*, u.full_name AS user_name
        FROM audit_log a
        LEFT JOIN users u ON a.user_id = u.id
        ORDER BY a.created_at DESC
        LIMIT 10
      `);
    }

    const pendingResets = (await pool.query(
      `SELECT COUNT(*)::int AS count FROM students WHERE reset_password_requested = TRUE`
    )).rows[0].count;
    const pendingStudents = (await pool.query(
      `SELECT COUNT(*)::int AS count FROM students WHERE status = 'pending'`
    )).rows[0].count;

    // Para avisar en Inicio si hace días que no hay copia de seguridad
    let lastBackupAt = null;
    if (req.user.role === 'admin') {
      lastBackupAt = (await pool.query(
        `SELECT MAX(created_at) AS at FROM audit_log WHERE action IN ('BACKUP_DB', 'BACKUP_DB_AUTO')`
      )).rows[0].at;
    }

    // Reservas de hoy, reservas por confirmar y piezas en mantenimiento
    const extra = (await pool.query(
      `SELECT (SELECT COUNT(*)::int FROM reservations WHERE status = 'confirmed'
                 AND (starts_at AT TIME ZONE $1)::date = (NOW() AT TIME ZONE $1)::date AND ends_at > NOW()) AS reservations_today,
              (SELECT COUNT(*)::int FROM reservations WHERE status = 'pending' AND ends_at > NOW()) AS reservations_pending,
              (SELECT COALESCE(SUM(t.quantity), 0)::int FROM maintenance_tickets t JOIN items i ON i.id = t.item_id
                WHERE t.status = 'open' AND i.active) AS maintenance_open`, [LAB_TZ])).rows[0];

    res.json({
      stats: {
        ...stats,
        ...extra,
        last_backup_at: lastBackupAt,
        active_loans: loanCounts.open_loans,
        overdue_loans: loanCounts.overdue_loans,
        pending_orders: pendingOrders,
        pending_resets: pendingResets,
        pending_students: pendingStudents,
      },
      loaned_items: loaned.rows,
      available_items: available.rows,
      low_stock_items: lowStockItems.rows,
      active_loans: openLoansDetail.rows,
      recent_activity: recentAudit.rows,
    });
  } catch (err) { next(err); }
};

export const getCatalog = async (req, res, next) => {
  try {
    const { search, category } = req.query;
    const conditions = ['i.active = TRUE', 'i.lendable = TRUE', 'i.visible_to_students = TRUE'];
    const params = [];
    let idx = 1;

    if (search) {
      conditions.push(`(i.name ILIKE $${idx} OR i.description ILIKE $${idx})`);
      params.push(`%${String(search).slice(0, 100)}%`); idx++;
    }
    if (category) {
      const c = toPositiveInt(category);
      if (!c) throw badRequest('Categoría inválida.');
      conditions.push(`i.category_id = $${idx}`); params.push(c); idx++;
    }

    const result = await pool.query(
      `SELECT i.id, i.name, i.description, i.model, i.image_url, i.status,
              c.id AS category_id, c.name AS category_name,
              -- Lo apartado en reservas de las próximas horas no se ofrece
              GREATEST(i.available_qty - COALESCE((
                SELECT SUM(ri.quantity) FROM reservation_items ri JOIN reservations r ON r.id = ri.reservation_id
                 WHERE ri.item_id = i.id AND r.status IN ('pending','confirmed')
                   AND r.starts_at < NOW() + INTERVAL '4 hours' AND r.ends_at > NOW()), 0), 0)::int AS available_qty,
              -- Cuándo regresa la próxima pieza prestada (para "se libera a las…")
              (SELECT MIN(l.due_date) FROM loan_items li JOIN loans l ON l.id = li.loan_id
                WHERE li.item_id = i.id AND l.status <> 'returned' AND li.quantity > li.returned_qty
                  AND l.due_date > NOW()) AS next_return_at,
              (SELECT COALESCE(SUM(li.quantity - li.returned_qty), 0)::int FROM loan_items li JOIN loans l ON l.id = li.loan_id
                WHERE li.item_id = i.id AND l.status <> 'returned') AS on_loan_qty
       FROM items i
       LEFT JOIN categories c ON i.category_id = c.id
       WHERE ${conditions.join(' AND ')}
       ORDER BY i.name ASC`,
      params
    );
    res.json(result.rows);
  } catch (err) { next(err); }
};

/**
 * Importación desde Excel/CSV (el navegador manda las filas ya revisadas).
 * "Se presta" vacío = no (en "Actualizar", vacío conserva lo que tenía).
 */
export const importItems = async (req, res, next) => {
  let client;
  try {
    const { rows, mode } = readImportRequest(req.body);
    client = await pool.connect();
    await client.query('BEGIN');
    const catIds = await activeCategoryIds(client);
    let nextNum = await nextCodeNumber(client, 'items', 'ITEM');
    const seen = new Set();
    const result = { created: 0, updated: 0, reactivated: 0, skipped: 0, lendable: 0, errors: [] };

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i] || {};
      const row = rowNumber(r, i);
      try {
        const name = cleanText(r.name, 255);
        if (!name) throw badRequest('Falta el nombre.');
        const d = {
          name,
          category_id: checkCategory(r.category_id, catIds, false),
          description: cleanText(r.description, 2000),
          model: cleanText(r.model, 100),
          min_stock: parseQty(r.min_stock, 'El stock mínimo', 0),
          observations: cleanText(r.observations, 2000),
          lendable: parseYesNo(r.lendable, false),
          ...readExtra(r),
        };
        d.visible_to_students = hasValue(r.visible_to_students) ? parseYesNo(r.visible_to_students, true) : d.lendable;
        const total_qty = parseQty(r.total_qty, 'La cantidad', 1);
        let code = cleanText(r.code, 100);
        if (!code) code = formatCode('ITEM', nextNum++);
        const key = code.toUpperCase();
        if (seen.has(key)) throw badRequest(`El código "${code}" está repetido en el archivo.`);
        seen.add(key);

        await client.query('SAVEPOINT fila');
        try {
          const cur = (await client.query('SELECT * FROM items WHERE code = $1 FOR UPDATE', [code])).rows[0];
          if (!cur) {
            await client.query(
              `INSERT INTO items (code, total_qty, available_qty, ${COLS.join(', ')})
               VALUES ($1, $2, $2, ${COLS.map((_, k) => `$${k + 3}`).join(', ')})`,
              [code, total_qty, ...COLS.map((c) => d[c])]
            );
            result.created++;
            if (d.lendable) result.lendable++;
          } else if (!cur.active) {
            await client.query(
              `UPDATE items SET ${COLS.map((c, k) => `${c}=$${k + 1}`).join(', ')}, active = TRUE,
                      total_qty = $${COLS.length + 1}, available_qty = $${COLS.length + 1}, review_qty = 0, damaged_qty = 0, status = 'available'
               WHERE id = $${COLS.length + 2}`,
              [...COLS.map((c) => d[c]), total_qty, cur.id]
            );
            result.reactivated++;
            if (d.lendable) result.lendable++;
          } else if (mode === 'update') {
            // Celdas vacías conservan lo que ya estaba
            for (const c of COLS) {
              if (!hasValue(r[c]) && !(c === 'visible_to_students' && hasValue(r.lendable))) d[c] = cur[c];
            }
            const qty = hasValue(r.total_qty) ? total_qty : cur.total_qty;
            const outOfStock = cur.total_qty - cur.available_qty;
            if (qty < outOfStock)
              throw badRequest(`"${code}": la cantidad no puede ser menor a ${outOfStock} (unidades prestadas, en revisión o dañadas).`);
            await client.query(
              `UPDATE items SET ${COLS.map((c, k) => `${c}=$${k + 1}`).join(', ')},
                      total_qty = $${COLS.length + 1}, available_qty = $${COLS.length + 2}
               WHERE id = $${COLS.length + 3}`,
              [...COLS.map((c) => d[c]), qty, qty - outOfStock, cur.id]
            );
            await refreshItemStatus(client, cur.id);
            result.updated++;
          } else {
            result.skipped++;
          }
          await client.query('RELEASE SAVEPOINT fila');
        } catch (e) {
          await client.query('ROLLBACK TO SAVEPOINT fila');
          throw e;
        }
      } catch (e) {
        if (!(e instanceof HttpError) && !/^[0-9A-Z]{5}$/.test(e.code || '')) throw e; // solo errores de datos (SQLSTATE)
        result.errors.push({ row, error: e instanceof HttpError ? e.message : 'Dato inválido para la base de datos.' });
      }
    }

    await client.query('COMMIT');
    await logAudit(req.user.id, 'import_items', 'item', null, {
      created: result.created, updated: result.updated, reactivated: result.reactivated,
      skipped: result.skipped, errors: result.errors.length,
    });
    res.json(result);
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    if (client) client.release();
  }
};
