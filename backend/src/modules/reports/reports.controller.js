// Reportes descargables en CSV (se abren directamente en Excel).
// Todos aceptan ?from=AAAA-MM-DD&to=AAAA-MM-DD (opcionales).
import pool from '../../config/db.js';
import { logAudit } from '../../utils/auditHelper.js';
import { badRequest, parseOptionalDate } from '../../utils/http.js';
import { overdueExpr, LAB_TZ } from '../../utils/stock.js';
import { sendCsv } from '../../utils/csv.js';

const CONDITION_LABEL = { functional: 'Funcional', damaged: 'Dañado', incomplete: 'Incompleto', review: 'Por revisión' };
const LOAN_STATUS_LABEL = { active: 'Activo', partial: 'Parcial', returned: 'Devuelto' };
const CLASSROOM = (r) => (r.classroom === 'other' ? (r.classroom_description || 'Otro') : `Aula ${r.classroom}`);

/**
 * Lee el rango de fechas. "to" se toma hasta el final de ese día en la zona del laboratorio.
 * Regresa { sql, params } para filtrar la columna indicada.
 */
function dateRange(query, column, startIdx = 1) {
  const conds = [];
  const params = [];
  let i = startIdx;
  const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
  const tzIdx = () => { params.push(LAB_TZ); return i++; };
  if (query.from) {
    if (isDay(query.from)) {
      const d = i++; params.push(query.from);
      conds.push(`${column} >= ($${d}::date)::timestamp AT TIME ZONE $${tzIdx()}`);
    } else { conds.push(`${column} >= $${i++}`); params.push(parseOptionalDate(query.from, 'La fecha inicial')); }
  }
  if (query.to) {
    if (isDay(query.to)) {
      const d = i++; params.push(query.to);
      conds.push(`${column} < ($${d}::date + 1)::timestamp AT TIME ZONE $${tzIdx()}`);
    } else { conds.push(`${column} <= $${i++}`); params.push(parseOptionalDate(query.to, 'La fecha final')); }
  }
  return { conds, params };
}

const fileDate = () => new Date().toISOString().slice(0, 10);

// 1) Préstamos con detalle de artículos (una fila por artículo prestado)
export const loansReport = async (req, res, next) => {
  try {
    const { conds, params } = dateRange(req.query, 'l.created_at');
    const where = conds.length ? 'WHERE ' + conds.join(' AND ') : '';
    const rows = (await pool.query(
      `SELECT l.id AS loan_id, l.created_at, l.due_date, l.status, l.student_id,
              COALESCE(s.full_name, l.requester_name) AS student_name, COALESCE(s.career, l.requester_career) AS career, s.group_name,
              l.classroom, l.classroom_description, u.full_name AS staff_name,
              i.code, i.name AS item_name, li.quantity, li.returned_qty,
              ${overdueExpr('l')} AS is_overdue, l.order_id
       FROM loans l
       JOIN loan_items li ON li.loan_id = l.id
       JOIN items i ON i.id = li.item_id
       LEFT JOIN students s ON s.id = l.student_db_id
       LEFT JOIN users u ON u.id = l.user_id
       ${where}
       ORDER BY l.created_at DESC, l.id, i.name`,
      params
    )).rows;

    await logAudit(req.user.id, 'export_report', 'report', null, { report: 'loans', ...req.query });
    sendCsv(res, `prestamos_${fileDate()}.csv`, [
      { header: 'Préstamo', key: 'loan_id' },
      { header: 'Fecha', key: 'created_at' },
      { header: 'Fecha límite', key: 'due_date' },
      { header: 'Estado', key: (r) => LOAN_STATUS_LABEL[r.status] || r.status },
      { header: 'Vencido', key: (r) => (r.is_overdue ? 'Sí' : 'No') },
      { header: 'No. control', key: 'student_id' },
      { header: 'Estudiante', key: 'student_name' },
      { header: 'Carrera', key: 'career' },
      { header: 'Grupo', key: 'group_name' },
      { header: 'Aula', key: CLASSROOM },
      { header: 'Código', key: 'code' },
      { header: 'Artículo', key: 'item_name' },
      { header: 'Cantidad', key: 'quantity' },
      { header: 'Devueltos', key: 'returned_qty' },
      { header: 'Pendientes', key: (r) => r.quantity - r.returned_qty },
      { header: 'Desde pedido', key: (r) => (r.order_id ? `#${r.order_id}` : '') },
      { header: 'Atendió', key: 'staff_name' },
    ], rows);
  } catch (err) { next(err); }
};

// 2) Uso por artículo: cuántas veces y cuántas unidades se prestaron
export const itemUsageReport = async (req, res, next) => {
  try {
    const { conds, params } = dateRange(req.query, 'l.created_at');
    const loanFilter = conds.length ? 'AND ' + conds.join(' AND ') : '';
    const rows = (await pool.query(
      `SELECT i.code, i.name, c.name AS category, i.total_qty, i.available_qty, i.review_qty, i.damaged_qty,
              COUNT(DISTINCT l.id)::int AS times_loaned,
              COALESCE(SUM(li.quantity) FILTER (WHERE l.id IS NOT NULL), 0)::int AS units_loaned,
              COUNT(DISTINCT l.student_id)::int AS distinct_students
       FROM items i
       LEFT JOIN categories c ON c.id = i.category_id
       LEFT JOIN loan_items li ON li.item_id = i.id
       LEFT JOIN loans l ON l.id = li.loan_id ${loanFilter}
       WHERE i.active = TRUE
       GROUP BY i.id, c.name
       ORDER BY units_loaned DESC, i.name`,
      params
    )).rows;

    await logAudit(req.user.id, 'export_report', 'report', null, { report: 'items', ...req.query });
    sendCsv(res, `uso_articulos_${fileDate()}.csv`, [
      { header: 'Código', key: 'code' },
      { header: 'Artículo', key: 'name' },
      { header: 'Categoría', key: 'category' },
      { header: 'Veces prestado', key: 'times_loaned' },
      { header: 'Unidades prestadas', key: 'units_loaned' },
      { header: 'Estudiantes distintos', key: 'distinct_students' },
      { header: 'Total', key: 'total_qty' },
      { header: 'Disponibles', key: 'available_qty' },
      { header: 'En revisión', key: 'review_qty' },
      { header: 'Dañadas', key: 'damaged_qty' },
    ], rows);
  } catch (err) { next(err); }
};

// 3) Devoluciones con daños / faltantes / revisión
export const damagesReport = async (req, res, next) => {
  try {
    const { conds, params } = dateRange(req.query, 'r.created_at');
    const where = ["ri.condition <> 'functional'", ...conds].join(' AND ');
    const rows = (await pool.query(
      `SELECT r.created_at, r.loan_id, l.student_id, COALESCE(s.full_name, l.requester_name) AS student_name,
              i.code, i.name AS item_name, ri.quantity_returned, ri.condition,
              r.notes, u.full_name AS staff_name
       FROM return_items ri
       JOIN returns r ON r.id = ri.return_id
       JOIN loans l ON l.id = r.loan_id
       JOIN items i ON i.id = ri.item_id
       LEFT JOIN students s ON s.id = l.student_db_id
       LEFT JOIN users u ON u.id = r.user_id
       WHERE ${where}
       ORDER BY r.created_at DESC`,
      params
    )).rows;

    await logAudit(req.user.id, 'export_report', 'report', null, { report: 'damages', ...req.query });
    sendCsv(res, `danos_${fileDate()}.csv`, [
      { header: 'Fecha', key: 'created_at' },
      { header: 'Préstamo', key: 'loan_id' },
      { header: 'No. control', key: 'student_id' },
      { header: 'Estudiante', key: 'student_name' },
      { header: 'Código', key: 'code' },
      { header: 'Artículo', key: 'item_name' },
      { header: 'Cantidad', key: 'quantity_returned' },
      { header: 'Condición', key: (r) => CONDITION_LABEL[r.condition] || r.condition },
      { header: 'Observaciones', key: 'notes' },
      { header: 'Recibió', key: 'staff_name' },
    ], rows);
  } catch (err) { next(err); }
};

// 4) Préstamos vencidos en este momento (no usa rango de fechas)
export const overdueReport = async (req, res, next) => {
  try {
    const rows = (await pool.query(
      `SELECT l.id, l.created_at, l.due_date, l.student_id, COALESCE(s.full_name, l.requester_name) AS student_name,
              COALESCE(s.career, l.requester_career) AS career, s.group_name, l.classroom, l.classroom_description,
              string_agg(i.name || ' ×' || (li.quantity - li.returned_qty), '; ' ORDER BY i.name)
                FILTER (WHERE li.quantity - li.returned_qty > 0) AS pending_items
       FROM loans l
       JOIN loan_items li ON li.loan_id = l.id
       JOIN items i ON i.id = li.item_id
       LEFT JOIN students s ON s.id = l.student_db_id
       WHERE ${overdueExpr('l')}
       GROUP BY l.id, s.full_name, s.career, s.group_name
       ORDER BY l.due_date ASC`
    )).rows;

    await logAudit(req.user.id, 'export_report', 'report', null, { report: 'overdue' });
    sendCsv(res, `vencidos_${fileDate()}.csv`, [
      { header: 'Préstamo', key: 'id' },
      { header: 'Fecha', key: 'created_at' },
      { header: 'Fecha límite', key: 'due_date' },
      { header: 'Días de atraso', key: (r) => Math.max(0, Math.floor((Date.now() - new Date(r.due_date)) / 86400000)) },
      { header: 'No. control', key: 'student_id' },
      { header: 'Estudiante', key: 'student_name' },
      { header: 'Carrera', key: 'career' },
      { header: 'Grupo', key: 'group_name' },
      { header: 'Aula', key: CLASSROOM },
      { header: 'Material pendiente', key: 'pending_items' },
    ], rows);
  } catch (err) { next(err); }
};

// Resumen numérico para mostrar en pantalla antes de descargar
export const summary = async (req, res, next) => {
  try {
    const { conds, params } = dateRange(req.query, 'l.created_at');
    const where = conds.length ? 'WHERE ' + conds.join(' AND ') : '';
    const r = (await pool.query(
      `SELECT COUNT(DISTINCT l.id)::int AS loans,
              COALESCE(SUM(li.quantity),0)::int AS units,
              COUNT(DISTINCT l.student_id)::int AS students
       FROM loans l LEFT JOIN loan_items li ON li.loan_id = l.id ${where}`,
      params
    )).rows[0];
    if (!r) throw badRequest('Sin datos.');
    res.json(r);
  } catch (err) { next(err); }
};

/**
 * Resumen completo de un periodo (para el reporte bimestral del servicio
 * social): préstamos, pedidos, devoluciones, puntualidad, artículos más
 * usados, aulas, días con más movimiento, estudiantes nuevos y daños.
 */
export const periodSummary = async (req, res, next) => {
  try {
    const q = async (sql, column, extra = []) => {
      const { conds, params } = dateRange(req.query, column, extra.length + 1);
      const where = conds.length ? conds.join(' AND ') : 'TRUE';
      return (await pool.query(sql.replace('{RANGE}', where), [...extra, ...params])).rows;
    };

    const [loans] = await q(
      `SELECT COUNT(DISTINCT l.id)::int AS loans,
              COALESCE(SUM(li.quantity), 0)::int AS units,
              COUNT(DISTINCT l.student_id)::int AS students,
              COUNT(DISTINCT l.id) FILTER (WHERE l.order_id IS NOT NULL)::int AS from_orders
       FROM loans l LEFT JOIN loan_items li ON li.loan_id = l.id WHERE {RANGE}`, 'l.created_at');

    const [punctuality] = await q(
      `SELECT COUNT(*) FILTER (WHERE l.status = 'returned' AND (l.due_date IS NULL OR lr.last_return <= l.due_date))::int AS on_time,
              COUNT(*) FILTER (WHERE l.status = 'returned' AND l.due_date IS NOT NULL AND lr.last_return > l.due_date)::int AS late,
              COUNT(*) FILTER (WHERE ${overdueExpr('l')})::int AS overdue_now,
              COUNT(*) FILTER (WHERE l.status <> 'returned' AND NOT ${overdueExpr('l')})::int AS open
       FROM loans l
       LEFT JOIN LATERAL (SELECT MAX(r.created_at) AS last_return FROM returns r WHERE r.loan_id = l.id) lr ON TRUE
       WHERE {RANGE}`, 'l.created_at');

    const [orders] = await q(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE o.status = 'approved')::int AS approved,
              COUNT(*) FILTER (WHERE o.status = 'pending')::int AS pending,
              COUNT(*) FILTER (WHERE o.status = 'cancelled' AND NOT o.cancelled_by_student)::int AS rejected,
              COUNT(*) FILTER (WHERE o.status = 'cancelled' AND o.cancelled_by_student)::int AS cancelled_by_student
       FROM orders o WHERE {RANGE}`, 'o.created_at');

    const returnsByCondition = await q(
      `SELECT ri.condition, COALESCE(SUM(ri.quantity_returned), 0)::int AS units
       FROM return_items ri JOIN returns r ON r.id = ri.return_id
       WHERE {RANGE} GROUP BY ri.condition`, 'r.created_at');

    const topItems = await q(
      `SELECT i.code, i.name, COUNT(DISTINCT l.id)::int AS times, SUM(li.quantity)::int AS units
       FROM loan_items li JOIN loans l ON l.id = li.loan_id JOIN items i ON i.id = li.item_id
       WHERE {RANGE}
       GROUP BY i.id ORDER BY times DESC, units DESC, i.name LIMIT ${req.query.top === '20' ? 20 : 10}`, 'l.created_at');

    const classrooms = await q(
      `SELECT CASE WHEN l.classroom = 'other' THEN COALESCE(NULLIF(l.classroom_description, ''), 'Otro')
                   ELSE 'Aula ' || l.classroom END AS classroom,
              COUNT(*)::int AS loans
       FROM loans l WHERE {RANGE} GROUP BY 1 ORDER BY loans DESC`, 'l.created_at');

    const weekdays = await q(
      `SELECT EXTRACT(ISODOW FROM l.created_at AT TIME ZONE $1)::int AS dow, COUNT(*)::int AS loans
       FROM loans l WHERE {RANGE} GROUP BY 1 ORDER BY 1`, 'l.created_at', [LAB_TZ]);

    const [newStudents] = await q(
      `SELECT COUNT(*)::int AS total FROM students s WHERE {RANGE}`, 's.created_at');

    const inventory = (await pool.query(
      `SELECT (SELECT COUNT(*) FROM items WHERE active AND lendable)::int AS loan_items,
              (SELECT COALESCE(SUM(total_qty), 0) FROM items WHERE active AND lendable)::int AS loan_units,
              (SELECT COUNT(*) FROM items WHERE active)::int AS assets,
              (SELECT COALESCE(SUM(total_qty), 0) FROM items WHERE active)::int AS asset_units`
    )).rows[0];

    // Movimiento por día y por hora (para las gráficas del panel de uso)
    const byDay = await q(
      `SELECT to_char((l.created_at AT TIME ZONE $1)::date, 'YYYY-MM-DD') AS day, COUNT(*)::int AS loans
       FROM loans l WHERE {RANGE} GROUP BY 1 ORDER BY 1`, 'l.created_at', [LAB_TZ]);
    const byHour = await q(
      `SELECT EXTRACT(ISODOW FROM l.created_at AT TIME ZONE $1)::int AS dow,
              EXTRACT(HOUR FROM l.created_at AT TIME ZONE $1)::int AS hour, COUNT(*)::int AS loans
       FROM loans l WHERE {RANGE} GROUP BY 1, 2`, 'l.created_at', [LAB_TZ]);

    // Daños y faltantes del periodo, con quién y qué pasó
    const damages = await q(
      `SELECT r.created_at, i.name, ri.quantity_returned AS quantity, ri.condition, r.notes,
              l.student_id AS control_number, COALESCE(s.full_name, l.requester_name) AS student_name
       FROM return_items ri JOIN returns r ON r.id = ri.return_id JOIN items i ON i.id = ri.item_id
       JOIN loans l ON l.id = r.loan_id LEFT JOIN students s ON s.id = l.student_db_id
       WHERE ri.condition IN ('damaged','incomplete') AND {RANGE}
       ORDER BY r.created_at DESC LIMIT 30`, 'r.created_at');

    // Mantenimiento
    const [maintOpened] = await q(
      `SELECT COUNT(*)::int AS tickets, COALESCE(SUM(t.quantity), 0)::int AS units FROM maintenance_tickets t WHERE {RANGE}`, 't.opened_at');
    const maintClosed = await q(
      `SELECT t.status, COALESCE(SUM(t.quantity), 0)::int AS units FROM maintenance_tickets t
       WHERE t.status <> 'open' AND {RANGE} GROUP BY t.status`, 't.closed_at');
    const maintOpen = (await pool.query(
      `SELECT COALESCE(SUM(quantity), 0)::int AS units, COUNT(*)::int AS tickets FROM maintenance_tickets t
       JOIN items i ON i.id = t.item_id WHERE t.status = 'open' AND i.active`)).rows[0];

    // Último conteo físico terminado en el periodo
    const lastCount = (await q(
      `SELECT c.id, c.closed_at, cat.name AS category,
              COUNT(*)::int AS lines,
              COUNT(*) FILTER (WHERE cl.counted_qty < cl.expected_qty)::int AS missing_items,
              COALESCE(SUM(cl.expected_qty - cl.counted_qty) FILTER (WHERE cl.counted_qty < cl.expected_qty), 0)::int AS missing_units,
              COALESCE(SUM(cl.counted_qty - cl.expected_qty) FILTER (WHERE cl.counted_qty > cl.expected_qty), 0)::int AS extra_units,
              COALESCE(json_agg(json_build_object('name', i.name, 'diff', cl.counted_qty - cl.expected_qty)
                       ORDER BY cl.counted_qty - cl.expected_qty) FILTER (WHERE cl.counted_qty < cl.expected_qty), '[]') AS missing
       FROM inventory_counts c
       LEFT JOIN categories cat ON cat.id = c.category_id
       JOIN inventory_count_lines cl ON cl.count_id = c.id JOIN items i ON i.id = cl.item_id
       WHERE c.status = 'closed' AND {RANGE}
       GROUP BY c.id, cat.name ORDER BY c.closed_at DESC LIMIT 1`, 'c.closed_at'))[0] || null;
    if (lastCount) lastCount.missing = lastCount.missing.slice(0, 10);

    const [reservations] = await q(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE rv.status = 'delivered')::int AS delivered,
              COUNT(*) FILTER (WHERE rv.status IN ('rejected','cancelled'))::int AS cancelled
       FROM reservations rv WHERE {RANGE}`, 'rv.starts_at');

    const cond = Object.fromEntries(returnsByCondition.map((r) => [r.condition, r.units]));
    await logAudit(req.user.id, 'export_report', 'report', null, { report: 'period_summary', ...req.query });
    res.json({
      from: req.query.from || null,
      to: req.query.to || null,
      loans, punctuality, orders,
      returns: {
        functional: cond.functional || 0, damaged: cond.damaged || 0,
        incomplete: cond.incomplete || 0, review: cond.review || 0,
      },
      top_items: topItems, classrooms, weekdays,
      new_students: newStudents.total,
      inventory,
      by_day: byDay, by_hour: byHour, damages,
      maintenance: {
        opened: maintOpened,
        repaired: maintClosed.find((r) => r.status === 'repaired')?.units || 0,
        discarded: maintClosed.find((r) => r.status === 'discarded')?.units || 0,
        open_now: maintOpen,
      },
      last_count: lastCount,
      reservations,
    });
  } catch (err) { next(err); }
};
