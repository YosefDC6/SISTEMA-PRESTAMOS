// Notificaciones del panel del personal (campana + puntitos del menú).
//
// • Cada 30 s (y al momento, cuando un estudiante hace algo) se revisa lo
//   nuevo en la base: pedidos de estudiantes, pedidos que el estudiante
//   canceló, préstamos que se acaban de vencer, artículos que llegan a su
//   stock mínimo, cuentas de estudiante por activar y solicitudes de
//   contraseña. Cada aviso se guarda para las personas cuyo rol ve esa sección.
// • notif_cursor guarda hasta dónde se revisó cada fuente, así nunca se avisa
//   dos veces lo mismo aunque se reinicie el servidor.
// • badges() da, por sección del menú, cuántas cosas esperan atención y cuándo
//   llegó la más reciente; el navegador lo compara con la última vez que la
//   persona abrió esa sección para pintar el puntito.
import pool from '../../config/db.js';

export const CATEGORIES = {
  orders:   { label: 'Pedidos de estudiantes', roles: ['admin', 'aux'] },
  overdue:  { label: 'Préstamos vencidos',     roles: ['admin', 'aux'] },
  stock:    { label: 'Stock bajo',             roles: ['admin', 'aux'] },
  students: { label: 'Cuentas de estudiantes', roles: ['admin'] },
  security: { label: 'Seguridad',              roles: ['admin'] },
};

// Los avisos se borran solos después de este tiempo.
const KEEP_DAYS = 60;

const short = (t, n = 120) => {
  const s = String(t ?? '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
};
const fmtDate = (d) => new Date(d).toLocaleString('es-MX', {
  timeZone: process.env.TZ || 'America/Mexico_City',
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
});
const classroomText = (c, desc) => (c === 'other' ? (desc || 'otro lugar') : `salón ${c}`);
const itemsText = (list) => {
  const arr = Array.isArray(list) ? list : [];
  const txt = arr.slice(0, 3).map((x) => `${x.q} × ${x.n}`).join(', ');
  return arr.length > 3 ? `${txt} y ${arr.length - 3} más` : txt;
};

/** Guarda los avisos para cada persona activa cuyo rol ve la categoría. */
export async function createNotifications(events, db = pool) {
  if (!events.length) return 0;
  const users = (await db.query("SELECT id, role FROM users WHERE status = 'active'")).rows;
  const rows = { user: [], cat: [], title: [], body: [], url: [] };
  for (const ev of events) {
    const roles = CATEGORIES[ev.category]?.roles || [];
    for (const u of users) {
      if (!roles.includes(u.role) || Number(ev.exclude_user) === u.id) continue;
      rows.user.push(u.id);
      rows.cat.push(ev.category);
      rows.title.push(short(ev.title, 160));
      rows.body.push(ev.body ? short(ev.body, 400) : null);
      rows.url.push(ev.url || null);
    }
  }
  if (!rows.user.length) return 0;
  await db.query(
    `INSERT INTO notifications (user_id, category, title, body, url)
     SELECT * FROM unnest($1::int[], $2::varchar[], $3::varchar[], $4::varchar[], $5::varchar[])`,
    [rows.user, rows.cat, rows.title, rows.body, rows.url]
  );
  return rows.user.length;
}

// ── Revisión ────────────────────────────────────────────────────────
async function getCursor(db, source) {
  const r = await db.query('SELECT last_id, last_at FROM notif_cursor WHERE source = $1', [source]);
  if (r.rows.length) return { id: Number(r.rows[0].last_id), at: r.rows[0].last_at };
  // Fuente nueva: se empieza desde ahora (no se avisa lo que ya existía).
  await db.query('INSERT INTO notif_cursor (source) VALUES ($1) ON CONFLICT DO NOTHING', [source]);
  return null;
}
const moveCursor = (db, source, { id, at }) => db.query(
  `UPDATE notif_cursor SET last_id = GREATEST(last_id, COALESCE($2, last_id)),
                           last_at = GREATEST(last_at, COALESCE($3, last_at)) WHERE source = $1`,
  [source, id ?? null, at ?? null]
);

async function collect(db) {
  const events = [];
  const now = (await db.query('SELECT NOW() AS now')).rows[0].now;

  // Pedidos nuevos de estudiantes
  const cOrders = await getCursor(db, 'orders');
  if (cOrders) {
    const r = await db.query(
      `SELECT o.id, o.classroom, o.classroom_description, s.full_name, s.control_number,
              COALESCE(json_agg(json_build_object('q', oi.quantity, 'n', i.name) ORDER BY i.name)
                       FILTER (WHERE oi.id IS NOT NULL), '[]') AS items
         FROM orders o JOIN students s ON s.id = o.student_id
         LEFT JOIN order_items oi ON oi.order_id = o.id LEFT JOIN items i ON i.id = oi.item_id
        WHERE o.id > $1 GROUP BY o.id, s.id ORDER BY o.id LIMIT 200`, [cOrders.id]);
    for (const o of r.rows) {
      events.push({
        category: 'orders', url: '/orders',
        title: `Pedido nuevo de ${o.full_name}`,
        body: [o.control_number, classroomText(o.classroom, o.classroom_description), itemsText(o.items)].filter(Boolean).join(' · '),
      });
    }
    if (r.rows.length) await moveCursor(db, 'orders', { id: Math.max(...r.rows.map((x) => x.id)) });
  }

  // Pedidos que canceló el propio estudiante
  const cCancel = await getCursor(db, 'orders_cancel');
  if (cCancel) {
    const r = await db.query(
      `SELECT o.id, s.full_name, o.cancel_reason FROM orders o JOIN students s ON s.id = o.student_id
        WHERE o.cancelled_by_student AND o.cancelled_at > $1 AND o.cancelled_at <= $2
        ORDER BY o.cancelled_at LIMIT 200`, [cCancel.at, now]);
    for (const o of r.rows) {
      events.push({
        category: 'orders', url: '/orders',
        title: `${o.full_name} canceló su pedido #${o.id}`,
        body: o.cancel_reason && o.cancel_reason !== 'Cancelado por el estudiante' ? `Motivo: ${o.cancel_reason}` : null,
      });
    }
    await moveCursor(db, 'orders_cancel', { at: now });
  }

  // Préstamos que se vencieron desde la última revisión
  const cOverdue = await getCursor(db, 'overdue');
  if (cOverdue) {
    const r = await db.query(
      `SELECT l.id, l.due_date, l.student_id, COALESCE(s.full_name, l.requester_name) AS name,
              COALESCE(json_agg(json_build_object('q', li.quantity - li.returned_qty, 'n', i.name) ORDER BY i.name)
                       FILTER (WHERE li.quantity > li.returned_qty), '[]') AS items
         FROM loans l LEFT JOIN students s ON s.id = l.student_db_id
         LEFT JOIN loan_items li ON li.loan_id = l.id LEFT JOIN items i ON i.id = li.item_id
        WHERE l.status <> 'returned' AND l.due_date > $1 AND l.due_date <= $2
        GROUP BY l.id, s.id ORDER BY l.due_date LIMIT 200`, [cOverdue.at, now]);
    if (r.rows.length > 5) {
      // Muchos a la vez (p. ej. al cierre del día): un solo aviso.
      events.push({
        category: 'overdue', url: '/loans',
        title: `${r.rows.length} préstamos se vencieron`,
        body: short(r.rows.map((l) => l.name || l.student_id).join(', ')),
      });
    } else {
      for (const l of r.rows) {
        events.push({
          category: 'overdue', url: '/loans',
          title: `Préstamo vencido: ${l.name || l.student_id}`,
          body: `Debía devolver ${itemsText(l.items) || 'el material'} el ${fmtDate(l.due_date)}`,
        });
      }
    }
    await moveCursor(db, 'overdue', { at: now });
  }

  // Cuentas de estudiante nuevas que esperan activación
  const cStudents = await getCursor(db, 'students');
  if (cStudents) {
    const r = await db.query(
      `SELECT id, full_name, control_number, career, status FROM students WHERE id > $1 ORDER BY id LIMIT 200`,
      [cStudents.id]);
    for (const s of r.rows) {
      if (s.status !== 'pending') continue;
      events.push({
        category: 'students', url: '/users?tab=students',
        title: `Cuenta por activar: ${s.full_name}`,
        body: `${s.control_number}${s.career ? ` · ${s.career}` : ''}`,
      });
    }
    if (r.rows.length) await moveCursor(db, 'students', { id: Math.max(...r.rows.map((x) => x.id)) });
  }

  // Estudiantes que pidieron restablecer su contraseña
  const cReset = await getCursor(db, 'student_reset');
  if (cReset) {
    const r = await db.query(
      `SELECT full_name, control_number FROM students
        WHERE reset_password_requested AND reset_requested_at > $1 AND reset_requested_at <= $2
        ORDER BY reset_requested_at LIMIT 200`, [cReset.at, now]);
    for (const s of r.rows) {
      events.push({
        category: 'students', url: '/users?tab=students',
        title: `${s.full_name} pidió restablecer su contraseña`,
        body: s.control_number,
      });
    }
    await moveCursor(db, 'student_reset', { at: now });
  }

  // Stock bajo: avisa cuando un artículo llega a su mínimo y cuando se agota
  const low = (await db.query(
    `SELECT id, name, available_qty, min_stock FROM items
      WHERE active AND lendable AND min_stock > 0 AND available_qty <= min_stock`)).rows;
  const known = new Map((await db.query('SELECT item_id, empty FROM notif_low_stock')).rows
    .map((x) => [x.item_id, x.empty]));
  for (const it of low) {
    const empty = it.available_qty <= 0;
    const before = known.get(it.id);
    if (before === undefined || (empty && !before)) {
      events.push({
        category: 'stock', url: '/inventory',
        title: empty ? `Sin unidades disponibles: ${it.name}` : `Stock bajo: ${it.name}`,
        body: empty ? 'Todas las unidades están prestadas o fuera de servicio'
          : `${it.available_qty === 1 ? 'Queda 1 disponible' : `Quedan ${it.available_qty} disponibles`} (mínimo ${it.min_stock})`,
      });
    }
    if (before !== empty) {
      await db.query(
        `INSERT INTO notif_low_stock (item_id, empty) VALUES ($1, $2)
         ON CONFLICT (item_id) DO UPDATE SET empty = EXCLUDED.empty`, [it.id, empty]);
    }
  }
  await db.query('DELETE FROM notif_low_stock WHERE NOT (item_id = ANY($1::int[]))', [low.map((x) => x.id)]);

  return events;
}

let running = false;
/** Revisa lo nuevo y guarda los avisos. Un solo proceso a la vez (candado en la BD). */
export async function checkNotifications() {
  if (running) return 0;
  running = true;
  const client = await pool.connect();
  let locked = false;
  try {
    locked = (await client.query('SELECT pg_try_advisory_lock(727002) AS ok')).rows[0].ok;
    if (!locked) return 0;
    const events = await collect(client);
    const n = await createNotifications(events, client);
    await client.query(`DELETE FROM notifications WHERE created_at < NOW() - INTERVAL '${KEEP_DAYS} days'`);
    await client.query(`DELETE FROM student_notifications WHERE created_at < NOW() - INTERVAL '${KEEP_DAYS} days'`);
    await client.query(`DELETE FROM student_sessions
                         WHERE COALESCE(revoked_at, expires_at) < NOW() - INTERVAL '30 days'`);
    return n;
  } finally {
    if (locked) await client.query('SELECT pg_advisory_unlock(727002)').catch(() => {});
    client.release();
    running = false;
  }
}

let soon = null;
/** Pide una revisión en unos segundos (se usa cuando un estudiante hace algo). */
export function checkSoon(ms = 1500) {
  if (soon) return;
  soon = setTimeout(() => {
    soon = null;
    checkNotifications().catch((e) => console.error('Notificaciones:', e.message));
  }, ms);
  soon.unref?.();
}

/** Revisión periódica. Se llama una vez al arrancar el servidor. */
export function startNotifications(everyMs = 30000) {
  const run = () => checkNotifications().catch((e) => console.error('Notificaciones:', e.message));
  run();
  setInterval(run, everyMs).unref();
}

// ── Puntitos del menú ──────────────────────────────────────────────
// Por ruta del menú: n = cuántas cosas esperan atención, latest = cuándo
// llegó la más reciente (null si no aplica; entonces se compara n).
const BADGES_SQL = {
  '/orders': {
    roles: ['admin', 'aux'],
    sql: `SELECT COUNT(*)::int AS n, MAX(created_at) AS latest FROM orders WHERE status = 'pending'`,
  },
  '/loans': {
    roles: ['admin', 'aux'],
    sql: `SELECT COUNT(*)::int AS n, MAX(due_date) AS latest FROM loans
           WHERE status <> 'returned' AND due_date IS NOT NULL AND due_date < NOW()`,
  },
  '/inventory': {
    roles: ['admin', 'aux'],
    sql: `SELECT COUNT(*)::int AS n, NULL::timestamptz AS latest FROM items
           WHERE active AND lendable AND min_stock > 0 AND available_qty <= min_stock`,
  },
  '/users': {
    roles: ['admin'],
    // Cuentas por activar, contraseñas por restablecer y equipos por aprobar
    sql: `SELECT SUM(n)::int AS n, MAX(latest) AS latest FROM (
            SELECT COUNT(*) AS n,
                   MAX(GREATEST(CASE WHEN status = 'pending' THEN created_at END,
                                CASE WHEN reset_password_requested THEN reset_requested_at END)) AS latest
              FROM students WHERE status = 'pending' OR reset_password_requested
            UNION ALL
            SELECT COUNT(*), MAX(created_at) FROM staff_devices WHERE status = 'pending'
          ) t`,
  },
};

export async function badges(role) {
  const keys = Object.keys(BADGES_SQL).filter((k) => BADGES_SQL[k].roles.includes(role));
  const rows = await Promise.all(keys.map((k) => pool.query(BADGES_SQL[k].sql).then((r) => r.rows[0]).catch(() => null)));
  const out = {};
  keys.forEach((k, i) => { if (rows[i]) out[k] = { n: Number(rows[i].n) || 0, latest: rows[i].latest }; });
  return out;
}
