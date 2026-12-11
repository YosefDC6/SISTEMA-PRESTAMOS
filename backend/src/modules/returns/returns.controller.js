import pool from '../../config/db.js';
import { logAudit } from '../../utils/auditHelper.js';
import { badRequest, notFound, cleanText, toPositiveInt } from '../../utils/http.js';
import { refreshItemStatus } from '../../utils/stock.js';
import { openTicket } from '../maintenance/maintenance.service.js';

const CONDITIONS = ['functional', 'damaged', 'incomplete', 'review'];

// A dónde va cada unidad devuelta según su condición:
//   functional          → disponible
//   review / incomplete → en revisión (no se presta hasta revisarla)
//   damaged             → dañada
const DESTINATION = {
  functional: 'available_qty',
  review: 'review_qty',
  incomplete: 'review_qty',
  damaged: 'damaged_qty',
};

export const registerReturn = async (req, res, next) => {
  let client;
  try {
    const loan_id = toPositiveInt(req.body.loan_id);
    if (!loan_id) throw badRequest('ID de préstamo es requerido.');
    const notes = cleanText(req.body.notes, 2000);
    const rawItems = Array.isArray(req.body.items) ? req.body.items : [];

    // Normalizar y validar la lista (item_id del cliente se ignora: se toma de loan_items)
    const seen = new Set();
    const items = [];
    for (const it of rawItems) {
      const loan_item_id = toPositiveInt(it?.loan_item_id);
      const qty = Number(it?.quantity_returned);
      if (!loan_item_id) throw badRequest('Detalle de préstamo inválido.');
      if (qty === 0) continue;
      if (!Number.isInteger(qty) || qty < 0) throw badRequest('Las cantidades a devolver deben ser enteros positivos.');
      const condition = it?.condition || 'functional';
      if (!CONDITIONS.includes(condition)) throw badRequest('Condición de devolución inválida.');
      if (seen.has(loan_item_id)) throw badRequest('Hay artículos repetidos en la devolución.');
      seen.add(loan_item_id);
      items.push({ loan_item_id, quantity_returned: qty, condition });
    }
    if (!items.length) throw badRequest('Debes incluir al menos un artículo con cantidad mayor a 0.');

    client = await pool.connect();
    await client.query('BEGIN');

    const loanResult = await client.query('SELECT status FROM loans WHERE id = $1 FOR UPDATE', [loan_id]);
    if (!loanResult.rows.length) throw notFound('Préstamo no encontrado.');
    if (loanResult.rows[0].status === 'returned') throw badRequest('Este préstamo ya fue devuelto completamente.');

    const returnId = (await client.query(
      'INSERT INTO returns (loan_id, user_id, notes) VALUES ($1,$2,$3) RETURNING id',
      [loan_id, req.user.id, notes]
    )).rows[0].id;

    const touchedItems = new Set();
    const summary = [];
    for (const { loan_item_id, quantity_returned, condition } of items) {
      // El detalle debe pertenecer a ESTE préstamo; el artículo sale de aquí, no del cliente.
      const li = (await client.query(
        `SELECT li.item_id, li.quantity, li.returned_qty, i.name
         FROM loan_items li JOIN items i ON i.id = li.item_id
         WHERE li.id = $1 AND li.loan_id = $2 FOR UPDATE OF li`,
        [loan_item_id, loan_id]
      )).rows[0];
      if (!li) throw badRequest(`El detalle ${loan_item_id} no pertenece a este préstamo.`);

      const remaining = li.quantity - li.returned_qty;
      if (quantity_returned > remaining)
        throw badRequest(`No puedes devolver más de ${remaining} unidad(es) de "${li.name}".`);

      await client.query(
        'INSERT INTO return_items (return_id, loan_item_id, item_id, quantity_returned, condition) VALUES ($1,$2,$3,$4,$5)',
        [returnId, loan_item_id, li.item_id, quantity_returned, condition]
      );
      await client.query(
        'UPDATE loan_items SET returned_qty = returned_qty + $1 WHERE id = $2',
        [quantity_returned, loan_item_id]
      );
      const column = DESTINATION[condition]; // valor fijo de la tabla, no del cliente
      await client.query(
        `UPDATE items SET ${column} = ${column} + $1 WHERE id = $2`,
        [quantity_returned, li.item_id]
      );
      if (condition !== 'functional') {
        // Pendiente de mantenimiento con lo que dijo quien recibió
        const what = { review: 'Regresó para revisión', incomplete: 'Regresó incompleta', damaged: 'Regresó dañada' }[condition];
        await openTicket(client, {
          itemId: li.item_id, quantity: quantity_returned, kind: condition === 'damaged' ? 'damaged' : 'review',
          problem: notes ? `${what}: ${notes}` : what, source: 'return', returnId, loanId: loan_id, userId: req.user.id,
        });
      }
      touchedItems.add(li.item_id);
      summary.push({ item: li.name, quantity: quantity_returned, condition });
    }

    for (const itemId of touchedItems) await refreshItemStatus(client, itemId);

    const pending = (await client.query(
      'SELECT COALESCE(SUM(quantity - returned_qty),0)::int AS pending FROM loan_items WHERE loan_id = $1',
      [loan_id]
    )).rows[0].pending;
    const newStatus = pending === 0 ? 'returned' : 'partial';
    await client.query('UPDATE loans SET status = $1 WHERE id = $2', [newStatus, loan_id]);

    await client.query('COMMIT');
    await logAudit(req.user.id, 'register_return', 'loan', loan_id, { return_id: returnId, status: newStatus, items: summary });
    res.status(201).json({ id: returnId, loan_status: newStatus, message: 'Devolución registrada correctamente.' });
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    if (client) client.release();
  }
};
