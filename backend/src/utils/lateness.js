// Bloqueo por retrasos repetidos.
//
// Un "retraso" es un préstamo que se terminó de devolver después de su fecha
// límite (con 15 min de tolerancia). Si un alumno junta LATE_LIMIT retrasos en
// los últimos LATE_WINDOW_DAYS días, no puede hacer pedidos desde el portal
// durante LATE_BLOCK_DAYS días contados desde su último retraso.
// Un admin puede "perdonar" (students.late_forgiven_at): lo anterior ya no cuenta.
//   LATE_LIMIT=0 apaga la regla.
const num = (v, d) => (Number.isFinite(parseInt(v, 10)) ? parseInt(v, 10) : d);

export const lateConfig = () => ({
  limit: Math.max(0, num(process.env.LATE_LIMIT, 3)),
  windowDays: Math.max(1, num(process.env.LATE_WINDOW_DAYS, 120)),
  blockDays: Math.max(1, num(process.env.LATE_BLOCK_DAYS, 7)),
});

// Préstamos devueltos tarde de un alumno, dentro de la ventana
const LATE_SQL = `
  SELECT l.id, l.due_date, MAX(r.created_at) AS returned_at
    FROM loans l
    JOIN returns r ON r.loan_id = l.id
    JOIN students s ON s.id = l.student_db_id
   WHERE l.student_db_id = $1
     AND l.status = 'returned'
     AND l.due_date IS NOT NULL
     AND l.due_date > NOW() - ($2::int * INTERVAL '1 day')
     AND (s.late_forgiven_at IS NULL OR l.due_date > s.late_forgiven_at)
   GROUP BY l.id
  HAVING MAX(r.created_at) > l.due_date + INTERVAL '15 minutes'
   ORDER BY MAX(r.created_at) DESC`;

/**
 * { late_count, limit, window_days, block_days, blocked_until, recent: [{loan_id, due_date, returned_at}] }
 * blocked_until es null si no está bloqueado.
 */
export async function lateInfo(db, studentDbId) {
  const cfg = lateConfig();
  const base = { late_count: 0, limit: cfg.limit, window_days: cfg.windowDays, block_days: cfg.blockDays, blocked_until: null, recent: [] };
  if (!studentDbId) return base;
  const rows = (await db.query(LATE_SQL, [studentDbId, cfg.windowDays])).rows;
  base.late_count = rows.length;
  base.recent = rows.slice(0, 5).map((r) => ({ loan_id: r.id, due_date: r.due_date, returned_at: r.returned_at }));
  if (cfg.limit > 0 && rows.length >= cfg.limit) {
    const until = new Date(new Date(rows[0].returned_at).getTime() + cfg.blockDays * 86400000);
    if (until > new Date()) base.blocked_until = until.toISOString();
  }
  return base;
}

export const blockedMessage = (info) => {
  const d = new Date(info.blocked_until).toLocaleDateString('es-MX', {
    timeZone: process.env.LAB_TIMEZONE || 'America/Mexico_City', weekday: 'long', day: 'numeric', month: 'long',
  });
  return `Devolviste tarde ${info.late_count} préstamos en los últimos ${info.window_days} días. ` +
    `Podrás volver a pedir desde el portal el ${d}. Si necesitas material antes, pídelo en el laboratorio.`;
};
