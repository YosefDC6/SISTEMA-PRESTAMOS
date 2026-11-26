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
              s.full_name AS student_name, s.career, s.group_name,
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
      `SELECT r.created_at, r.loan_id, l.student_id, s.full_name AS student_name,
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
      `SELECT l.id, l.created_at, l.due_date, l.student_id, s.full_name AS student_name,
              s.career, s.group_name, l.classroom, l.classroom_description,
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
