import pool from '../../config/db.js';
import { logAudit } from '../../utils/auditHelper.js';
import {
  HttpError, badRequest, notFound, cleanText, toPositiveInt, toNonNegativeInt,
} from '../../utils/http.js';
import { refreshItemStatus, overdueExpr } from '../../utils/stock.js';
import { storeImage, deleteStoredImage } from '../../utils/images.js';
import {
  readImportRequest, activeCategoryIds, rowNumber, parseYesNo, parseQty, checkCategory,
  nextCodeNumber, formatCode,
  hasValue,
} from '../../utils/importer.js';

const ITEM_STATUSES = ['available', 'loaned', 'review', 'out_of_service'];

// Unidades prestadas en este momento (préstamos abiertos)
const LOANED_SUBQUERY = `(
  SELECT COALESCE(SUM(li.quantity - li.returned_qty), 0)::int
  FROM loan_items li JOIN loans l ON l.id = li.loan_id
  WHERE li.item_id = i.id AND l.status <> 'returned'
)`;

export const listItems = async (req, res, next) => {
  try {
    const { search, category, status, lowStock } = req.query;
    const conditions = ['i.active = TRUE'];
    const params = [];
    let idx = 1;

    if (search) {
      conditions.push(`(i.name ILIKE $${idx} OR i.code ILIKE $${idx})`);
      params.push(`%${search}%`); idx++;
    }
    if (category) {
      const c = toPositiveInt(category);
      if (!c) throw badRequest('Categoría inválida.');
      conditions.push(`i.category_id = $${idx}`); params.push(c); idx++;
    }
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

    res.json({ item, stats, loans });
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
  };
}

export const createItem = async (req, res, next) => {
  try {
    const d = readItemBody(req.body);
    const image_url = await storeImage(req.body.image_url, 'items');

    const dup = await pool.query(`SELECT id, active, image_url FROM items WHERE code = $1`, [d.code]);
    if (dup.rows.length > 0) {
      if (dup.rows[0].active) {
        await deleteStoredImage(image_url);
        throw new HttpError(409, `El código "${d.code}" ya está en uso. Por favor elige otro.`);
      }
      // El artículo estaba dado de baja: se reactiva con los datos nuevos
      const existingId = dup.rows[0].id;
      const result = await pool.query(
        `UPDATE items SET active = TRUE, name = $1, category_id = $2, description = $3, model = $4, image_url = $5,
                total_qty = $6, available_qty = $6, review_qty = 0, damaged_qty = 0, min_stock = $7,
                observations = $8, visible_to_students = $9, status = 'available'
         WHERE id = $10 RETURNING *`,
        [d.name, d.category_id, d.description, d.model, image_url, d.total_qty, d.min_stock,
         d.observations, d.visible_to_students, existingId]
      );
      if (dup.rows[0].image_url !== image_url) await deleteStoredImage(dup.rows[0].image_url);
      await logAudit(req.user.id, 'reactivate_item', 'item', existingId, { code: d.code, name: d.name, total_qty: d.total_qty });
      return res.status(201).json(result.rows[0]);
    }

    const result = await pool.query(
      `INSERT INTO items (code, name, category_id, description, model, image_url, total_qty, available_qty, min_stock, observations, visible_to_students)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$7,$8,$9,$10) RETURNING *`,
      [d.code, d.name, d.category_id, d.description, d.model, image_url, d.total_qty, d.min_stock, d.observations, d.visible_to_students]
    );
    await logAudit(req.user.id, 'create_item', 'item', result.rows[0].id, { code: d.code, name: d.name, total_qty: d.total_qty });
    res.status(201).json(result.rows[0]);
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
      `UPDATE items SET code=$1, name=$2, category_id=$3, description=$4, model=$5, image_url=$6,
       total_qty=$7, available_qty=$8, min_stock=$9, observations=$10, visible_to_students=$11
       WHERE id=$12 RETURNING *`,
      [d.code, d.name, d.category_id, d.description, d.model, image_url,
       d.total_qty, newAvailable, d.min_stock, d.observations, d.visible_to_students, id]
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
      FROM items WHERE active = TRUE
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
      WHERE i.status = 'available' AND i.active = TRUE AND i.available_qty > 0
      ORDER BY i.name
      LIMIT 20
    `);

    const lowStockItems = await pool.query(`
      SELECT id, name, code, available_qty, min_stock, total_qty
      FROM items
      WHERE active = TRUE AND min_stock > 0 AND available_qty <= min_stock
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

    res.json({
      stats: {
        ...stats,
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
    const conditions = ['i.active = TRUE', 'i.visible_to_students = TRUE'];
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
      `SELECT i.id, i.name, i.description, i.model, i.image_url, i.available_qty, i.status,
              c.id AS category_id, c.name AS category_name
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
 * Importa artículos al inventario de PRÉSTAMOS desde un CSV/Excel ya leído
 * por el navegador. body: { rows: [{ _row, code, name, category_id, model,
 * description, total_qty, min_stock, observations, visible_to_students }],
 * mode: 'skip' | 'update' }.
 *  - Código vacío → se genera ITEM-###.
 *  - Código existente activo → se omite (mode 'skip') o se actualiza ('update').
 *  - Código de un artículo dado de baja → se reactiva con los datos del archivo.
 *  - Solo se aceptan categorías existentes y activas.
 * Las filas con error se reportan y no detienen las demás.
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
    const result = { created: 0, updated: 0, reactivated: 0, skipped: 0, errors: [] };

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i] || {};
      const row = rowNumber(r, i);
      try {
        const name = cleanText(r.name, 255);
        if (!name) throw badRequest('Falta el nombre.');
        const category_id = checkCategory(r.category_id, catIds);
        const total_qty = parseQty(r.total_qty, 'La cantidad');
        const min_stock = parseQty(r.min_stock, 'El stock mínimo', 0);
        const d = {
          name, category_id, total_qty, min_stock,
          description: cleanText(r.description, 2000),
          model: cleanText(r.model, 100),
          observations: cleanText(r.observations, 2000),
          visible_to_students: parseYesNo(r.visible_to_students, true),
        };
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
              `INSERT INTO items (code, name, category_id, description, model, total_qty, available_qty, min_stock, observations, visible_to_students)
               VALUES ($1,$2,$3,$4,$5,$6,$6,$7,$8,$9)`,
              [code, d.name, d.category_id, d.description, d.model, d.total_qty, d.min_stock, d.observations, d.visible_to_students]
            );
            result.created++;
          } else if (!cur.active) {
            await client.query(
              `UPDATE items SET active = TRUE, name=$1, category_id=$2, description=$3, model=$4,
                      total_qty=$5, available_qty=$5, review_qty=0, damaged_qty=0, min_stock=$6,
                      observations=$7, visible_to_students=$8, status='available'
               WHERE id=$9`,
              [d.name, d.category_id, d.description, d.model, d.total_qty, d.min_stock, d.observations, d.visible_to_students, cur.id]
            );
            result.reactivated++;
          } else if (mode === 'update') {
            // Celdas vacías conservan lo que ya estaba
            if (!hasValue(r.min_stock)) d.min_stock = cur.min_stock;
            if (!hasValue(r.visible_to_students)) d.visible_to_students = cur.visible_to_students;
            if (!hasValue(r.category_id)) d.category_id = cur.category_id;
            const outOfStock = cur.total_qty - cur.available_qty;
            if (d.total_qty < outOfStock)
              throw badRequest(`"${code}": la cantidad no puede ser menor a ${outOfStock} (unidades prestadas, en revisión o dañadas).`);
            await client.query(
              `UPDATE items SET name=$1, category_id=$2, description=COALESCE($3, description), model=COALESCE($4, model),
                      total_qty=$5, available_qty=$6, min_stock=$7, observations=COALESCE($8, observations),
                      visible_to_students=$9
               WHERE id=$10`,
              [d.name, d.category_id, d.description, d.model, d.total_qty, d.total_qty - outOfStock,
               d.min_stock, d.observations, d.visible_to_students, cur.id]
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
