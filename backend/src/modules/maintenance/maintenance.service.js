// Mantenimiento: cada pieza "en revisión" o "dañada" tiene un pendiente
// (maintenance_tickets) con qué le pasa y qué se hizo con ella.
// Las cantidades del artículo (review_qty / damaged_qty) siguen siendo la verdad;
// los pendientes explican esas unidades y guardan la historia.

/** Abre un pendiente. kind: 'review' | 'damaged'. */
export async function openTicket(db, { itemId, quantity, kind, problem = null, source = 'manual', returnId = null, loanId = null, userId = null }) {
  const r = await db.query(
    `INSERT INTO maintenance_tickets (item_id, quantity, kind, problem, source, return_id, loan_id, opened_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [itemId, quantity, kind, problem, source, returnId, loanId, userId]);
  return r.rows[0];
}

/**
 * Cierra (o cambia de tipo) pendientes abiertos de un artículo por "quantity" unidades,
 * empezando por los más viejos. Si un pendiente tiene más unidades de las que se
 * resuelven, se parte en dos: lo resuelto se cierra y el resto sigue abierto.
 *   status: 'repaired' | 'discarded' | 'moved' (moved = pasa de revisión a dañada o al revés)
 */
export async function consumeTickets(db, itemId, kind, quantity, { status, resolution = null, userId = null, toKind = null }) {
  let left = quantity;
  const open = (await db.query(
    `SELECT * FROM maintenance_tickets WHERE item_id = $1 AND kind = $2 AND status = 'open'
      ORDER BY opened_at, id FOR UPDATE`, [itemId, kind])).rows;
  for (const t of open) {
    if (left <= 0) break;
    const take = Math.min(left, t.quantity);
    let target = t;
    if (take < t.quantity) {
      await db.query('UPDATE maintenance_tickets SET quantity = quantity - $2 WHERE id = $1', [t.id, take]);
      target = (await db.query(
        `INSERT INTO maintenance_tickets (item_id, quantity, kind, problem, source, return_id, loan_id, opened_by, opened_at)
         SELECT item_id, $2, kind, problem, source, return_id, loan_id, opened_by, opened_at FROM maintenance_tickets WHERE id = $1
         RETURNING *`, [t.id, take])).rows[0];
    }
    if (status === 'moved') {
      await db.query(
        `UPDATE maintenance_tickets SET kind = $2,
                problem = CONCAT_WS(E'\n', NULLIF(problem, ''), NULLIF($3::text, '')) WHERE id = $1`,
        [target.id, toKind, resolution]);
    } else {
      await db.query(
        `UPDATE maintenance_tickets SET status = $2, resolution = $3, closed_by = $4, closed_at = NOW() WHERE id = $1`,
        [target.id, status, resolution, userId]);
    }
    left -= take;
  }
  // Unidades sin pendiente (de antes de este módulo): se deja constancia igual
  if (left > 0 && status !== 'moved') {
    await db.query(
      `INSERT INTO maintenance_tickets (item_id, quantity, kind, problem, status, resolution, opened_by, closed_by, closed_at)
       VALUES ($1, $2, $3, 'Sin registro del problema', $4, $5, $6, $6, NOW())`,
      [itemId, left, kind, status, resolution, userId]);
  } else if (left > 0 && status === 'moved') {
    await openTicket(db, { itemId, quantity: left, kind: toKind, problem: resolution, userId });
  }
}
