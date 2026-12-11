// Conteo físico del inventario.
// "Debería haber" = piezas que el sistema tiene en el laboratorio:
//   disponibles + en revisión + dañadas (lo prestado no cuenta).
// Mientras el conteo está abierto se calcula al momento; al cerrarlo se guarda.
import pool from '../../config/db.js';
import { logAudit } from '../../utils/auditHelper.js';
import { HttpError, badRequest, notFound, toPositiveInt, cleanText } from '../../utils/http.js';
import { refreshItemStatus } from '../../utils/stock.js';

const IN_LAB = '(i.available_qty + i.review_qty + i.damaged_qty)';
const OUT_ON_LOAN = `(
  SELECT COALESCE(SUM(li.quantity - li.returned_qty), 0)::int
  FROM loan_items li JOIN loans l ON l.id = li.loan_id
  WHERE li.item_id = i.id AND l.status <> 'returned'
)`;

async function getCountRow(client, id) {
  const c = (await client.query(
    `SELECT c.*, cat.name AS category_name, u1.full_name AS started_by_name, u2.full_name AS closed_by_name
       FROM inventory_counts c
       LEFT JOIN categories cat ON cat.id = c.category_id
       LEFT JOIN users u1 ON u1.id = c.started_by
       LEFT JOIN users u2 ON u2.id = c.closed_by
      WHERE c.id = $1`, [id])).rows[0];
  if (!c) throw notFound('Conteo no encontrado.');
  return c;
}

/** Renglones: todos los artículos del alcance, contados o no. */
async function getLines(client, count) {
  const params = [count.id];
  let scope = 'i.active = TRUE';
  if (count.category_id) { scope += ' AND i.category_id = $2'; params.push(count.category_id); }
  const closed = count.status === 'closed';
  const rows = (await client.query(
    `SELECT i.id AS item_id, i.code, i.name, i.location, i.lendable, c.name AS category_name,
            COALESCE(l.counted_qty, 0) AS counted_qty, (l.item_id IS NOT NULL) AS counted,
            ${closed ? 'l.expected_qty' : IN_LAB} AS expected_qty,
            ${OUT_ON_LOAN} AS on_loan, i.total_qty
       FROM items i
       LEFT JOIN categories c ON c.id = i.category_id
       LEFT JOIN inventory_count_lines l ON l.item_id = i.id AND l.count_id = $1
      WHERE ${closed ? 'l.item_id IS NOT NULL' : scope}
      ORDER BY c.name NULLS LAST, i.name`, params)).rows;
  return rows.map((r) => ({ ...r, expected_qty: r.expected_qty ?? 0, diff: r.counted_qty - (r.expected_qty ?? 0) }));
}

export const listCounts = async (req, res, next) => {
  try {
    const r = await pool.query(
      `SELECT c.id, c.status, c.started_at, c.closed_at, c.applied_at, cat.name AS category_name,
              u.full_name AS started_by_name,
              (SELECT COUNT(*) FROM inventory_count_lines WHERE count_id = c.id)::int AS lines,
              (SELECT COUNT(*) FROM inventory_count_lines WHERE count_id = c.id AND expected_qty IS NOT NULL AND counted_qty <> expected_qty)::int AS differences
         FROM inventory_counts c
         LEFT JOIN categories cat ON cat.id = c.category_id
         LEFT JOIN users u ON u.id = c.started_by
        ORDER BY c.started_at DESC LIMIT 50`);
    res.json(r.rows);
  } catch (err) { next(err); }
};

export const getCount = async (req, res, next) => {
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Conteo no encontrado.');
    const count = await getCountRow(pool, id);
    res.json({ ...count, lines: await getLines(pool, count) });
  } catch (err) { next(err); }
};

export const startCount = async (req, res, next) => {
  try {
    const category_id = req.body?.category_id ? toPositiveInt(req.body.category_id) : null;
    if (req.body?.category_id && !category_id) throw badRequest('Categoría inválida.');
    const open = (await pool.query("SELECT id FROM inventory_counts WHERE status = 'open'")).rows[0];
    if (open) throw new HttpError(409, `Ya hay un conteo abierto (#${open.id}). Termínalo antes de empezar otro.`);
    const r = await pool.query(
      'INSERT INTO inventory_counts (category_id, notes, started_by) VALUES ($1, $2, $3) RETURNING id',
      [category_id, cleanText(req.body?.notes, 1000), req.user.id]);
    await logAudit(req.user.id, 'start_count', 'inventory_count', r.rows[0].id, { category_id });
    res.status(201).json({ id: r.rows[0].id });
  } catch (err) {
    if (err.code === '23505') return next(new HttpError(409, 'Ya hay un conteo abierto.'));
    next(err);
  }
};

async function openCount(id) {
  const c = await getCountRow(pool, id);
  if (c.status !== 'open') throw badRequest('Este conteo ya está cerrado.');
  return c;
}

/** Escanear: suma 1 (o "add") al artículo con ese código. */
export const scan = async (req, res, next) => {
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Conteo no encontrado.');
    const count = await openCount(id);
    const code = String(req.body?.code || '').trim().replace(/^\*|\*$/g, '');
    if (!code) throw badRequest('Escanea o escribe un código.');
    const add = Math.max(1, Math.min(1000, toPositiveInt(req.body?.add) || 1));
    const it = (await pool.query(
      `SELECT id, name, code, category_id FROM items
        WHERE active = TRUE AND (UPPER(code) = UPPER($1) OR UPPER(general_code) = UPPER($1) OR UPPER(inventory_number) = UPPER($1))
        ORDER BY (UPPER(code) = UPPER($1)) DESC LIMIT 1`, [code])).rows[0];
    if (!it) throw notFound(`No hay ningún artículo con el código «${code}».`);
    if (count.category_id && it.category_id !== count.category_id)
      throw badRequest(`«${it.name}» no es de la categoría de este conteo.`);
    const r = await pool.query(
      `INSERT INTO inventory_count_lines (count_id, item_id, counted_qty, updated_by)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (count_id, item_id) DO UPDATE
         SET counted_qty = inventory_count_lines.counted_qty + EXCLUDED.counted_qty, updated_by = EXCLUDED.updated_by, updated_at = NOW()
       RETURNING counted_qty`, [id, it.id, add, req.user.id]);
    const expected = (await pool.query(`SELECT ${IN_LAB} AS e FROM items i WHERE i.id = $1`, [it.id])).rows[0].e;
    res.json({ item_id: it.id, name: it.name, code: it.code, counted_qty: r.rows[0].counted_qty, expected_qty: expected });
  } catch (err) { next(err); }
};

/** Poner a mano lo contado de un artículo. */
export const setLine = async (req, res, next) => {
  try {
    const id = toPositiveInt(req.params.id);
    const itemId = toPositiveInt(req.params.itemId);
    if (!id || !itemId) throw notFound('Conteo no encontrado.');
    await openCount(id);
    const qty = Number(req.body?.counted_qty);
    if (!Number.isInteger(qty) || qty < 0 || qty > 100000) throw badRequest('La cantidad contada no es válida.');
    const ok = (await pool.query('SELECT 1 FROM items WHERE id = $1 AND active = TRUE', [itemId])).rows.length;
    if (!ok) throw notFound('Artículo no encontrado.');
    await pool.query(
      `INSERT INTO inventory_count_lines (count_id, item_id, counted_qty, updated_by) VALUES ($1, $2, $3, $4)
       ON CONFLICT (count_id, item_id) DO UPDATE SET counted_qty = EXCLUDED.counted_qty, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
      [id, itemId, qty, req.user.id]);
    res.json({ item_id: itemId, counted_qty: qty });
  } catch (err) { next(err); }
};

/** Terminar: guarda lo que debía haber; lo no contado queda en 0. */
export const closeCount = async (req, res, next) => {
  let client;
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Conteo no encontrado.');
    client = await pool.connect();
    await client.query('BEGIN');
    const count = await getCountRow(client, id);
    if (count.status !== 'open') throw badRequest('Este conteo ya está cerrado.');
    const params = [id];
    let scope = 'i.active = TRUE';
    if (count.category_id) { scope += ' AND i.category_id = $2'; params.push(count.category_id); }
    // Lo que no se contó entra con 0
    await client.query(
      `INSERT INTO inventory_count_lines (count_id, item_id, counted_qty)
       SELECT $1, i.id, 0 FROM items i WHERE ${scope}
       ON CONFLICT (count_id, item_id) DO NOTHING`, params);
    await client.query(
      `UPDATE inventory_count_lines l SET expected_qty = (SELECT ${IN_LAB} FROM items i WHERE i.id = l.item_id)
        WHERE l.count_id = $1`, [id]);
    await client.query("UPDATE inventory_counts SET status = 'closed', closed_by = $2, closed_at = NOW() WHERE id = $1", [id, req.user.id]);
    await client.query('COMMIT');
    await logAudit(req.user.id, 'close_count', 'inventory_count', id, {});
    const closed = await getCountRow(pool, id);
    res.json({ ...closed, lines: await getLines(pool, closed) });
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally { if (client) client.release(); }
};

/**
 * Ajustar el inventario con lo contado (solo admin, una vez por conteo).
 * La diferencia (contado − debería haber) se suma o resta al total y a las
 * disponibles. Si faltan más piezas de las disponibles, el artículo se salta.
 */
export const applyCount = async (req, res, next) => {
  let client;
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Conteo no encontrado.');
    client = await pool.connect();
    await client.query('BEGIN');
    const count = (await client.query('SELECT * FROM inventory_counts WHERE id = $1 FOR UPDATE', [id])).rows[0];
    if (!count) throw notFound('Conteo no encontrado.');
    if (count.status !== 'closed') throw badRequest('Primero termina el conteo.');
    if (count.applied_at) throw badRequest('Este conteo ya se aplicó al inventario.');
    const lines = (await client.query(
      'SELECT item_id, counted_qty, expected_qty FROM inventory_count_lines WHERE count_id = $1 AND counted_qty <> expected_qty', [id])).rows;
    const result = { adjusted: 0, skipped: [] };
    for (const l of lines) {
      const it = (await client.query('SELECT id, name, total_qty, available_qty FROM items WHERE id = $1 FOR UPDATE', [l.item_id])).rows[0];
      if (!it) continue;
      const diff = l.counted_qty - l.expected_qty;
      if (it.available_qty + diff < 0) { result.skipped.push(it.name); continue; }
      await client.query('UPDATE items SET total_qty = total_qty + $2, available_qty = available_qty + $2 WHERE id = $1', [it.id, diff]);
      await refreshItemStatus(client, it.id);
      result.adjusted++;
    }
    await client.query('UPDATE inventory_counts SET applied_at = NOW() WHERE id = $1', [id]);
    await client.query('COMMIT');
    await logAudit(req.user.id, 'apply_count', 'inventory_count', id, result);
    res.json(result);
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally { if (client) client.release(); }
};

/** Descartar un conteo abierto (por ejemplo, si se empezó por error). */
export const deleteCount = async (req, res, next) => {
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Conteo no encontrado.');
    const r = await pool.query("DELETE FROM inventory_counts WHERE id = $1 AND status = 'open' RETURNING id", [id]);
    if (!r.rows.length) throw badRequest('Solo se puede descartar un conteo que sigue abierto.');
    await logAudit(req.user.id, 'discard_count', 'inventory_count', id, {});
    res.json({ message: 'Conteo descartado.' });
  } catch (err) { next(err); }
};
