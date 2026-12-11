// Reservas: material apartado para una fecha (reservations / reservation_items).
//
// Una reserva "pendiente" (la pidió un alumno y nadie la ha revisado) o
// "confirmada" aparta sus unidades durante su horario. Por eso:
//   - al crear una reserva se revisa que alcance (availabilityFor)
//   - al prestar hoy se revisa que no se lleven lo que alguien apartó dentro
//     del tiempo del préstamo (checkAgainstReservations)
import { badRequest } from './http.js';

const ACTIVE = `r.status IN ('pending', 'confirmed')`;

/** Unidades de un artículo apartadas en reservas que se cruzan con [from, to). */
export async function reservedUnits(db, itemId, from, to, excludeId = null) {
  const r = await db.query(
    `SELECT COALESCE(SUM(ri.quantity), 0)::int AS n
       FROM reservation_items ri JOIN reservations r ON r.id = ri.reservation_id
      WHERE ri.item_id = $1 AND ${ACTIVE}
        AND r.starts_at < $3 AND r.ends_at > $2
        AND ($4::int IS NULL OR r.id <> $4)`,
    [itemId, from, to, excludeId]);
  return r.rows[0].n;
}

/**
 * Cuántas unidades de cada artículo se pueden apartar en [starts, ends).
 * Cuenta como fuera lo prestado que vence después de que empieza la reserva
 * (o ya venció: no se sabe cuándo regresa) y lo apartado por otras reservas.
 * → Map(item_id → { name, can, requested })
 */
export async function availabilityFor(db, items, starts, ends, excludeId = null) {
  const out = new Map();
  for (const { item_id, quantity } of items) {
    const it = (await db.query(
      `SELECT i.id, i.name, i.active, i.lendable,
              GREATEST(i.total_qty - i.review_qty - i.damaged_qty, 0)::int AS usable,
              COALESCE((SELECT SUM(li.quantity - li.returned_qty) FROM loan_items li JOIN loans l ON l.id = li.loan_id
                         WHERE li.item_id = i.id AND l.status <> 'returned'
                           AND (l.due_date IS NULL OR l.due_date > $2 OR l.due_date < NOW())), 0)::int AS out
         FROM items i WHERE i.id = $1`, [item_id, starts])).rows[0];
    if (!it || !it.active) throw badRequest(`Artículo ${item_id} no encontrado.`);
    if (!it.lendable) throw badRequest(`"${it.name}" no está marcado como «Se presta».`);
    const reserved = await reservedUnits(db, item_id, starts, ends, excludeId);
    out.set(item_id, { name: it.name, can: Math.max(0, it.usable - it.out - reserved), requested: quantity });
  }
  return out;
}

/** Lanza error si alguna cantidad no alcanza para esas fechas. */
export function assertAvailable(avail) {
  const short = [...avail.values()].filter((a) => a.requested > a.can);
  if (short.length) {
    throw badRequest('No alcanza para esas fechas: ' +
      short.map((a) => `"${a.name}" (hay ${a.can}, pides ${a.requested})`).join(', ') + '.');
  }
}

/**
 * Al prestar ahora hasta "until": que el préstamo no deje sin material a una
 * reserva que empieza antes de que regrese. Se revisa en el momento en que
 * empieza cada reserva: lo que habrá en el laboratorio entonces (contando lo
 * prestado que vence después, este préstamo incluido) debe alcanzar para todo
 * lo apartado a esa hora.
 */
export async function checkAgainstReservations(db, items, lockedRows, until, excludeReservationId = null) {
  const end = until || new Date(Date.now() + 12 * 3600 * 1000);
  const problems = [];
  for (const { item_id, quantity } of items) {
    const starts = (await db.query(
      `SELECT DISTINCT GREATEST(r.starts_at, NOW()) AS s
         FROM reservation_items ri JOIN reservations r ON r.id = ri.reservation_id
        WHERE ri.item_id = $1 AND ${ACTIVE} AND r.starts_at < $2 AND r.ends_at > NOW()
          AND ($3::int IS NULL OR r.id <> $3)`, [item_id, end, excludeReservationId])).rows.map((r) => r.s);
    for (const s of starts) {
      const row = (await db.query(
        `SELECT GREATEST(i.total_qty - i.review_qty - i.damaged_qty, 0)::int AS usable,
                COALESCE((SELECT SUM(li.quantity - li.returned_qty) FROM loan_items li JOIN loans l ON l.id = li.loan_id
                           WHERE li.item_id = i.id AND l.status <> 'returned'
                             AND (l.due_date IS NULL OR l.due_date > $2 OR l.due_date < NOW())), 0)::int AS out,
                COALESCE((SELECT SUM(ri.quantity) FROM reservation_items ri JOIN reservations r ON r.id = ri.reservation_id
                           WHERE ri.item_id = i.id AND ${ACTIVE} AND r.starts_at <= $2 AND r.ends_at > $2
                             AND ($3::int IS NULL OR r.id <> $3)), 0)::int AS reserved
           FROM items i WHERE i.id = $1`, [item_id, s, excludeReservationId])).rows[0];
      const free = row.usable - row.out - row.reserved;
      if (free - quantity < 0) {
        const when = new Date(s).toLocaleString('es-MX', { timeZone: process.env.LAB_TIMEZONE || 'America/Mexico_City', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
        problems.push(`"${lockedRows.get(item_id)?.name}": hay ${row.reserved} apartada(s) para el ${when}; se pueden prestar ${Math.max(0, free)} hasta esa hora`);
        break;
      }
    }
  }
  if (problems.length) {
    throw badRequest(`Ese material está apartado antes de la fecha de devolución. ${problems.join('; ')}. ` +
      'Cambia la fecha límite o la cantidad, o revisa Reservas.');
  }
}
