// Reglas de inventario compartidas por préstamos, pedidos y devoluciones.
import { badRequest } from './http.js';

/**
 * Recalcula el estado general del artículo según sus cantidades.
 * Respeta los estados puestos a mano por un admin ('review', 'out_of_service').
 */
export async function refreshItemStatus(client, itemId) {
  await client.query(
    `UPDATE items SET status = CASE
        WHEN status IN ('review', 'out_of_service') THEN status
        WHEN available_qty > 0 THEN 'available'
        WHEN review_qty + damaged_qty >= total_qty AND total_qty > 0 THEN 'out_of_service'
        ELSE 'loaned'
      END
     WHERE id = $1`,
    [itemId]
  );
}

/**
 * Bloquea y valida stock de una lista de artículos. Regresa un Map id -> fila.
 * Se bloquean en orden de id para evitar interbloqueos entre transacciones.
 */
export async function lockItemsForLoan(client, items) {
  const rows = new Map();
  const sorted = [...items].sort((a, b) => a.item_id - b.item_id);
  for (const { item_id, quantity } of sorted) {
    const r = await client.query(
      'SELECT id, name, available_qty, status, lendable FROM items WHERE id = $1 AND active = TRUE FOR UPDATE',
      [item_id]
    );
    const it = r.rows[0];
    if (!it) throw badRequest(`Artículo ${item_id} no encontrado o inactivo.`);
    if (it.lendable === false)
      throw badRequest(`"${it.name}" no está marcado como «Se presta» en el inventario.`);
    if (it.status === 'out_of_service' || it.status === 'review')
      throw badRequest(`"${it.name}" está marcado como ${it.status === 'review' ? 'en revisión' : 'fuera de servicio'} y no se puede prestar.`);
    if (it.available_qty < quantity)
      throw badRequest(`Stock insuficiente para "${it.name}". Disponible: ${it.available_qty}, solicitado: ${quantity}.`);
    rows.set(item_id, it);
  }
  return rows;
}

/** Descuenta stock y actualiza estado. */
export async function takeStock(client, itemId, quantity) {
  await client.query('UPDATE items SET available_qty = available_qty - $1 WHERE id = $2', [quantity, itemId]);
  await refreshItemStatus(client, itemId);
}

/** Regresa stock disponible y actualiza estado. */
export async function giveBackStock(client, itemId, quantity) {
  await client.query('UPDATE items SET available_qty = available_qty + $1 WHERE id = $2', [quantity, itemId]);
  await refreshItemStatus(client, itemId);
}

export const LAB_TZ = process.env.LAB_TIMEZONE || 'America/Mexico_City';

/**
 * Resuelve la fecha límite de un préstamo nuevo.
 * - Si viene una fecha, debe ser futura.
 * - Si no, se usa hoy a las 23:59 en la zona horaria del laboratorio
 *   (calculado en PostgreSQL para no depender de la zona del servidor Node).
 */
export async function resolveDueDate(client, dueDate) {
  if (dueDate) {
    if (dueDate.getTime() <= Date.now())
      throw badRequest('La fecha límite de devolución debe ser posterior a la fecha actual.');
    return dueDate;
  }
  const r = await client.query(
    `SELECT (date_trunc('day', NOW() AT TIME ZONE $1) + interval '1 day' - interval '1 minute') AT TIME ZONE $1 AS d`,
    [LAB_TZ]
  );
  return r.rows[0].d;
}

/** Expresión SQL de "préstamo vencido" para el alias de tabla indicado. */
export const overdueExpr = (alias = 'l') =>
  `(${alias}.status <> 'returned' AND ${alias}.due_date IS NOT NULL AND ${alias}.due_date < NOW())`;
