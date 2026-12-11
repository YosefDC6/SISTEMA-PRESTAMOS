import bcrypt from 'bcrypt';
import pool from '../../config/db.js';
import { logAudit } from '../../utils/auditHelper.js';
import {
  badRequest, notFound, cleanText, isPersonName, parsePagination, toPositiveInt, validatePassword,
} from '../../utils/http.js';
import { wantsRemember } from '../../utils/tokens.js';
import { setSessionCookie, clearSessionCookie } from '../../utils/sessionCookie.js';
import { overdueExpr } from '../../utils/stock.js';
import { checkSoon } from '../notifications/notifications.service.js';
import { startStudentSession, renewStudentSession, revokeStudentSessions } from './studentSessions.js';
import { STUDENT_CATEGORIES } from './studentNotifications.js';
import { lockedMinutes, registerFailure, clearFailures, lockedMessage, failDelay, MAX_FAILS } from '../../utils/loginGuard.js';
import { logSecurityEvent } from '../../utils/securityEvents.js';
import { scrubAuditValues } from '../../utils/scrub.js';
import { mailConfig, emailFor, EMAIL_RE } from '../mail/mail.service.js';
import { lateInfo } from '../../utils/lateness.js';
import { bestNameMatches, nameTokens } from '../../utils/nameMatch.js';
import { afterRegister, welcome, passwordChangedNotice, sendResetLink } from './accounts.controller.js';

// Las cuentas nuevas quedan "pendientes" hasta que el personal las active desde
// Usuarios → Estudiantes (así nadie se registra con el número de control de
// otro). STUDENT_REQUIRE_APPROVAL=false las deja entrar directo.
const requireApproval = () => String(process.env.STUDENT_REQUIRE_APPROVAL ?? 'true').trim().toLowerCase() !== 'false';

// Formato opcional del número de control (expresión regular), p. ej. ^\d{8}$
function controlNumberPattern() {
  const p = process.env.CONTROL_NUMBER_PATTERN;
  if (!p) return null;
  try { return new RegExp(p); } catch { return null; }
}

const DUMMY_HASH = bcrypt.hashSync('estudiante-inexistente', 12);

// ─── REGISTRO PÚBLICO ──────────────────────────────────────────────
export const register = async (req, res, next) => {
  try {
    const control_number = cleanText(req.body.control_number, 50);
    const full_name = cleanText(req.body.full_name, 255);
    const { password } = req.body;
    if (!control_number || !full_name || !password)
      throw badRequest('Número de control, nombre y contraseña son requeridos.');
    if (control_number.length < 3)
      throw badRequest('El número de control debe tener al menos 3 caracteres.');
    if (!isPersonName(full_name))
      throw badRequest('En "Nombre completo" escribe tu nombre, no tu número de control.');
    const pattern = controlNumberPattern();
    if (pattern && !pattern.test(control_number))
      throw badRequest('El número de control no tiene el formato esperado.');
    validatePassword(password, { username: control_number, name: full_name });

    const existing = await pool.query('SELECT id FROM students WHERE control_number = $1', [control_number]);
    if (existing.rows.length > 0)
      throw badRequest('El número de control ya está registrado. Si no fuiste tú, acude al laboratorio.');

    const status = requireApproval() ? 'pending' : 'active';
    const hash = await bcrypt.hash(password, 12);
    const result = await pool.query(
      `INSERT INTO students (control_number, full_name, password_hash, career, group_name, status)
       VALUES ($1,$2,$3,$4,$5,$6)
       RETURNING id, control_number, full_name, career, group_name, status, created_at`,
      [control_number, full_name, hash, cleanText(req.body.career, 150), cleanText(req.body.group_name, 50), status]
    );

    await logAudit(null, 'student_register', 'student', result.rows[0].id, { control_number, status });
    if (status === 'pending') checkSoon();
    // Con correos encendidos: enlace al correo de la escuela para confirmar (y activar) la cuenta
    const mail = await afterRegister(result.rows[0]).catch(() => ({ sent_to: null }));
    res.status(201).json({
      message: mail.sent_to
        ? `Te enviamos un correo a ${mail.sent_to}. Ábrelo y dale al botón para ${status === 'pending' && mailConfig().verifyActivates ? 'activar tu cuenta' : 'confirmar tu correo'}.`
        : status === 'pending'
          ? 'Registro recibido. Tu cuenta debe ser activada por el personal del laboratorio antes de iniciar sesión.'
          : 'Registro exitoso.',
      sent_to: mail.sent_to,
      requires_approval: status === 'pending',
      student: result.rows[0],
    });
  } catch (err) { next(err); }
};

// ─── LOGIN ESTUDIANTIL ─────────────────────────────────────────────
export const loginStudent = async (req, res, next) => {
  try {
    const control_number = cleanText(req.body.control_number, 50);
    const { password } = req.body;
    if (!control_number || !password)
      throw badRequest('Número de control y contraseña son requeridos.');

    const guardKey = `student:${control_number}`;
    const mins = lockedMinutes(guardKey);
    if (mins) return res.status(429).json({ error: lockedMessage(mins) });

    const student = (await pool.query('SELECT * FROM students WHERE control_number = $1', [control_number])).rows[0];
    const valid = await bcrypt.compare(String(password), student?.password_hash || DUMMY_HASH);

    if (!student || !valid) {
      if (registerFailure(guardKey)) {
        await logSecurityEvent(req, {
          type: 'fuerza_bruta', severity: 'media', studentId: student?.id || null,
          detail: `Se bloqueó 15 min la cuenta de alumno ${control_number} tras ${MAX_FAILS} contraseñas incorrectas seguidas${student ? '' : ' (no existe)'}`,
        });
      }
      await failDelay(guardKey);
      return res.status(401).json({ error: 'Credenciales incorrectas.' });
    }
    clearFailures(guardKey);
    if (student.status === 'pending')
      return res.status(401).json({ error: 'Tu cuenta aún no ha sido activada. Acude al laboratorio para que la activen.' });
    if (student.status !== 'active')
      return res.status(401).json({ error: 'Cuenta desactivada. Contacta al laboratorio.' });

    await pool.query('UPDATE students SET last_login = NOW() WHERE id = $1', [student.id]);
    const remember = wantsRemember(req.body);
    setSessionCookie(res, 'student', await startStudentSession(req, student, remember), remember);

    res.json({
      remember,
      user: {
        id: student.id,
        full_name: student.full_name,
        control_number: student.control_number,
        career: student.career,
        group_name: student.group_name,
        role: 'student',
        must_change_password: !!student.must_change_password,
      }
    });
  } catch (err) { next(err); }
};

// ─── PERFIL PROPIO ─────────────────────────────────────────────────
export const getMe = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT s.id, s.control_number, s.full_name, s.career, s.group_name, s.status, s.created_at, s.last_login,
              s.email, s.email_notices, s.email_verified_at, s.must_change_password, s.password_changed_at,
              (SELECT COUNT(*)::int FROM loans l WHERE l.student_db_id = s.id AND ${overdueExpr('l')}) AS overdue_loans,
              (SELECT COUNT(*)::int FROM loans l WHERE l.student_db_id = s.id AND l.status IN ('active','partial')) AS open_loans
       FROM students s WHERE s.id = $1`,
      [req.user.id]
    );
    if (!result.rows.length) throw notFound('Estudiante no encontrado.');
    const cfg = mailConfig();
    res.json({ ...result.rows[0], effective_email: emailFor(result.rows[0], cfg), mail_enabled: cfg.enabled,
      late: await lateInfo(pool, req.user.id) });
  } catch (err) { next(err); }
};

// ─── CORREO PARA AVISOS ─────────────────────────────────────────────
export const updateMyEmail = async (req, res, next) => {
  try {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    if (email && (email.length > 255 || !EMAIL_RE.test(email))) throw badRequest('Ese correo no parece válido.');
    const notices = req.body?.email_notices === undefined ? null : !!req.body.email_notices;
    const r = await pool.query(
      `UPDATE students SET email = $2, email_notices = COALESCE($3, email_notices)
        WHERE id = $1 RETURNING email, email_notices`,
      [req.user.id, email || null, notices]);
    if (!r.rows.length) throw notFound('Estudiante no encontrado.');
    const cfg = mailConfig();
    res.json({ ...r.rows[0], effective_email: emailFor({ ...r.rows[0], control_number: req.user.control_number }, cfg), mail_enabled: cfg.enabled });
  } catch (err) { next(err); }
};

// ─── CAMBIAR CONTRASEÑA PROPIA ──────────────────────────────────────
export const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) throw badRequest('Todos los campos son requeridos.');
    validatePassword(newPassword, { username: req.user.control_number, name: req.user.full_name });

    const student = (await pool.query('SELECT * FROM students WHERE id = $1', [req.user.id])).rows[0];
    if (!student) throw notFound('Estudiante no encontrado.');

    const valid = await bcrypt.compare(String(currentPassword), student.password_hash);
    if (!valid) return res.status(400).json({ error: 'Contraseña actual incorrecta.' }); // 400: un 401 cerraría la sesión en el frontend

    const hash = await bcrypt.hash(newPassword, 12);
    await pool.query('UPDATE students SET password_hash = $1, must_change_password = FALSE, password_changed_at = NOW() WHERE id = $2', [hash, req.user.id]);
    passwordChangedNotice(student).catch(() => {});
    // La contraseña nueva ya invalida los demás tokens; además se marcan como
    // cerradas para que no aparezcan en "Dispositivos".
    const closed = await revokeStudentSessions(req.user.id, { exceptId: req.session.sid ?? null });
    setSessionCookie(res, 'student', await renewStudentSession({ ...student, password_hash: hash }, req.session), req.session.remember);
    res.json({
      message: closed
        ? `Contraseña actualizada. Se cerró la sesión en ${closed} dispositivo(s) más.`
        : 'Contraseña actualizada correctamente.',
    });
  } catch (err) { next(err); }
};

// ─── MATERIAL EN SU PODER ──────────────────────────────────────────
// Préstamos sin devolver del estudiante (vengan de un pedido o los haya
// registrado el personal en ventanilla) con lo que falta devolver.
export const myLoans = async (req, res, next) => {
  try {
    const r = await pool.query(
      `SELECT l.id, l.created_at, l.due_date, l.status, l.classroom, l.classroom_description,
              (l.due_date IS NOT NULL AND l.due_date < NOW()) AS is_overdue,
              json_agg(json_build_object(
                'item_id', i.id, 'name', i.name, 'code', i.code,
                'quantity', li.quantity, 'pending', li.quantity - li.returned_qty
              ) ORDER BY i.name) FILTER (WHERE li.quantity > li.returned_qty) AS items
       FROM loans l
       JOIN loan_items li ON li.loan_id = l.id
       JOIN items i ON i.id = li.item_id
       WHERE l.status <> 'returned'
         AND (l.student_db_id = $1 OR (l.student_db_id IS NULL AND l.student_id = $2))
       GROUP BY l.id
       ORDER BY l.due_date ASC NULLS LAST, l.created_at ASC`,
      [req.user.id, req.user.control_number]
    );
    res.json(r.rows.filter((l) => l.items?.length));
  } catch (err) { next(err); }
};

// ─── RENOVAR SESIÓN ─────────────────────────────────────────────────
export const refreshStudent = async (req, res, next) => {
  try {
    const student = (await pool.query('SELECT * FROM students WHERE id = $1', [req.user.id])).rows[0];
    // { remember: true|false } cambia "Mantener la sesión iniciada" desde el perfil
    const session = typeof req.body?.remember === 'boolean' ? { ...req.session, remember: req.body.remember } : req.session;
    setSessionCookie(res, 'student', await renewStudentSession(student, session), session.remember);
    res.json({
      remember: !!session.remember,
      user: {
        id: student.id, full_name: student.full_name, control_number: student.control_number,
        career: student.career, group_name: student.group_name, role: 'student',
      },
    });
  } catch (err) { next(err); }
};

// ─── CERRAR SESIÓN (este dispositivo) ───────────────────────────────
export const logoutStudent = async (req, res, next) => {
  try {
    if (req.session.sid) await revokeStudentSessions(req.user.id, { id: req.session.sid });
    clearSessionCookie(res, 'student');
    res.json({ ok: true });
  } catch (err) { next(err); }
};

// ─── DISPOSITIVOS DONDE TIENE SESIÓN ────────────────────────────────
export const mySessions = async (req, res, next) => {
  try {
    const r = await pool.query(
      `SELECT id, name, ip, remember, created_at, last_seen_at, expires_at
         FROM student_sessions
        WHERE student_id = $1 AND revoked_at IS NULL AND expires_at > NOW()
        ORDER BY last_seen_at DESC`, [req.user.id]);
    res.set('Cache-Control', 'no-store');
    res.json(r.rows.map((s) => ({ ...s, current: s.id === req.session.sid })));
  } catch (err) { next(err); }
};

// DELETE /me/sessions/:id  → cierra esa sesión  ·  DELETE /me/sessions → todas menos esta
export const closeMySessions = async (req, res, next) => {
  try {
    const id = req.params.id ? toPositiveInt(req.params.id) : null;
    if (req.params.id && !id) throw badRequest('Sesión inválida.');
    if (id && id === req.session.sid) throw badRequest('Para salir de este dispositivo usa "Cerrar sesión".');
    const n = await revokeStudentSessions(req.user.id, id ? { id } : { exceptId: req.session.sid ?? null });
    res.json({ closed: n });
  } catch (err) { next(err); }
};

// ─── AVISOS DEL ALUMNO ──────────────────────────────────────────────
export const myNotifications = async (req, res, next) => {
  try {
    const [items, unread] = await Promise.all([
      pool.query(
        `SELECT id, category, title, body, url, is_read, created_at FROM student_notifications
          WHERE student_id = $1 ORDER BY id DESC LIMIT 30`, [req.user.id]),
      pool.query(
        'SELECT COUNT(*)::int AS n, MAX(id) AS last FROM student_notifications WHERE student_id = $1 AND NOT is_read',
        [req.user.id]),
    ]);
    res.set('Cache-Control', 'no-store');
    res.json({
      unread: unread.rows[0].n,
      last_id: Number(unread.rows[0].last) || 0,
      items: items.rows.map((n) => ({ ...n, id: Number(n.id) })),
      categories: STUDENT_CATEGORIES,
    });
  } catch (err) { next(err); }
};

export const readMyNotifications = async (req, res, next) => {
  try {
    if (req.body?.all === true) {
      await pool.query('UPDATE student_notifications SET is_read = TRUE WHERE student_id = $1 AND NOT is_read', [req.user.id]);
    } else {
      const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).map(toPositiveInt).filter(Boolean).slice(0, 200);
      if (ids.length) {
        await pool.query('UPDATE student_notifications SET is_read = TRUE WHERE student_id = $1 AND id = ANY($2::bigint[])',
          [req.user.id, ids]);
      }
    }
    res.json({ ok: true });
  } catch (err) { next(err); }
};

// ─── ADMINISTRACIÓN (admin/aux) ─────────────────────────────────────

export const listStudents = async (req, res, next) => {
  try {
    const { search, status } = req.query;
    const conditions = [];
    const params = [];
    let idx = 1;

    if (search) {
      conditions.push(`(s.full_name ILIKE $${idx} OR s.control_number ILIKE $${idx})`);
      params.push(`%${search}%`); idx++;
    }
    if (status) {
      if (!['active', 'inactive', 'pending'].includes(status)) throw badRequest('Estado inválido.');
      conditions.push(`s.status = $${idx}`); params.push(status); idx++;
    }

    const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';
    const page = parsePagination(req.query);
    let pageSql = '';
    if (page) {
      const total = await pool.query(`SELECT COUNT(*)::int AS n FROM students s ${where}`, params);
      res.set('X-Total-Count', String(total.rows[0].n));
      pageSql = `LIMIT ${page.limit} OFFSET ${page.offset}`;
    }

    const result = await pool.query(
      `SELECT s.id, s.control_number, s.full_name, s.career, s.group_name,
              s.status, s.created_at, s.last_login, s.reset_password_requested,
              (SELECT COUNT(*)::int FROM orders o WHERE o.student_id = s.id AND o.status = 'pending') AS pending_orders,
              (SELECT COUNT(*)::int FROM orders o WHERE o.student_id = s.id) AS total_orders,
              (SELECT COUNT(*)::int FROM loans l WHERE l.student_db_id = s.id AND ${overdueExpr('l')}) AS overdue_loans
       FROM students s
       ${where}
       ORDER BY (s.status = 'pending') DESC, s.reset_password_requested DESC, s.created_at DESC
       ${pageSql}`,
      params
    );
    res.json(result.rows);
  } catch (err) { next(err); }
};

export const getStudent = async (req, res, next) => {
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Estudiante no encontrado.');
    const student = await pool.query(
      `SELECT s.id, s.control_number, s.full_name, s.career, s.group_name, s.status, s.created_at, s.last_login,
              s.email, s.email_verified_at, s.must_change_password, s.password_changed_at, s.reset_password_requested,
              u.full_name AS created_by_name
       FROM students s LEFT JOIN users u ON u.id = s.created_by WHERE s.id = $1`,
      [id]
    );
    if (!student.rows.length) throw notFound('Estudiante no encontrado.');

    const orders = await pool.query(
      `SELECT o.id, o.status, o.classroom, o.created_at, o.approved_at, o.cancel_reason,
              u.full_name AS approved_by_name,
              COALESCE(json_agg(json_build_object(
                'item_id', oi.item_id, 'item_name', i.name, 'quantity', oi.quantity
              )) FILTER (WHERE oi.id IS NOT NULL), '[]') AS items
       FROM orders o
       LEFT JOIN users u ON o.approved_by = u.id
       LEFT JOIN order_items oi ON o.id = oi.order_id
       LEFT JOIN items i ON oi.item_id = i.id
       WHERE o.student_id = $1
       GROUP BY o.id, u.full_name
       ORDER BY o.created_at DESC`,
      [id]
    );

    const loans = await pool.query(
      `SELECT l.id, l.status, l.created_at, l.due_date, ${overdueExpr('l')} AS is_overdue,
              COALESCE(SUM(li.quantity),0)::int AS total_items,
              COALESCE(SUM(li.quantity - li.returned_qty),0)::int AS pending_items
       FROM loans l LEFT JOIN loan_items li ON li.loan_id = l.id
       WHERE l.student_db_id = $1
       GROUP BY l.id
       ORDER BY l.created_at DESC
       LIMIT 50`,
      [id]
    );

    const cfg = mailConfig();
    res.json({ ...student.rows[0], orders: orders.rows, loans: loans.rows, late: await lateInfo(pool, id),
      mail_enabled: cfg.enabled, effective_email: emailFor({ ...student.rows[0], email_notices: true }, cfg) });
  } catch (err) { next(err); }
};

export const toggleStudentStatus = async (req, res, next) => {
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Estudiante no encontrado.');
    const cur = await pool.query('SELECT * FROM students WHERE id = $1', [id]);
    if (!cur.rows.length) throw notFound('Estudiante no encontrado.');

    // pending → active, active → inactive, inactive → active
    const newStatus = cur.rows[0].status === 'active' ? 'inactive' : 'active';
    const result = await pool.query(
      'UPDATE students SET status=$1 WHERE id=$2 RETURNING id, control_number, full_name, status',
      [newStatus, id]
    );
    await logAudit(req.user.id, newStatus === 'active' ? 'activate_student' : 'deactivate_student', 'student', id, { status: newStatus });
    // Bienvenida por correo al activar una cuenta nueva
    if (cur.rows[0].status === 'pending' && newStatus === 'active') await welcome(cur.rows[0]).catch(() => {});
    res.json(result.rows[0]);
  } catch (err) { next(err); }
};

// ─── ADMIN: Borrar la cuenta por completo ───────────────────────────
// Solo cuentas desactivadas o registros pendientes, y sin material prestado.
// Se borran la cuenta, sus pedidos, sesiones y avisos. Los préstamos ya
// devueltos se conservan para el conteo de material, pero sin su nombre ni
// número de control; la bitácora también se limpia de sus datos.
export const deleteStudent = async (req, res, next) => {
  let client;
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Estudiante no encontrado.');
    client = await pool.connect();
    await client.query('BEGIN');
    const s = (await client.query('SELECT * FROM students WHERE id = $1 FOR UPDATE', [id])).rows[0];
    if (!s) throw notFound('Estudiante no encontrado.');
    if (String(req.body?.confirm || '').trim() !== s.control_number)
      throw badRequest('Para confirmar, escribe el número de control exacto de la cuenta.');
    if (s.status === 'active')
      throw badRequest('Primero desactiva la cuenta; después podrás borrarla.');

    const open = (await client.query(
      `SELECT COUNT(*)::int AS n FROM loans
        WHERE status <> 'returned' AND (student_db_id = $1 OR (student_db_id IS NULL AND student_id = $2))`,
      [id, s.control_number])).rows[0].n;
    if (open) throw badRequest(`No se puede borrar: tiene ${open} préstamo(s) con material sin devolver.`);

    const loans = await client.query(
      `UPDATE loans SET student_id = '(eliminado)', student_db_id = NULL,
              requester_name = CASE WHEN requester_name IS NULL THEN NULL ELSE '(eliminado)' END,
              requester_career = NULL
        WHERE student_db_id = $1 OR (student_db_id IS NULL AND student_id = $2)`,
      [id, s.control_number]);
    const orders = await client.query('DELETE FROM orders WHERE student_id = $1', [id]);
    await scrubAuditValues(client, [s.control_number, s.full_name]);
    await client.query('DELETE FROM students WHERE id = $1', [id]);
    await client.query('COMMIT');

    await logAudit(req.user.id, 'delete_student', 'student', id, {
      loans_kept: loans.rowCount, orders_deleted: orders.rowCount,
    });
    res.json({
      message: 'Cuenta borrada por completo.',
      loans_kept: loans.rowCount,
      orders_deleted: orders.rowCount,
    });
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    client?.release();
  }
};

export const requestResetPassword = async (req, res, next) => {
  try {
    const control_number = cleanText(req.body.control_number, 50);
    if (!control_number) throw badRequest('Número de control es requerido.');

    const student = (await pool.query(
      'SELECT id, full_name, control_number FROM students WHERE control_number = $1',
      [control_number]
    )).rows[0];

    // Con correos encendidos: enlace para que el alumno ponga una nueva él mismo.
    // Se manda en segundo plano para que la respuesta tarde lo mismo exista o no la cuenta.
    if (mailConfig().enabled) {
      if (student) {
        (async () => {
          const full = (await pool.query('SELECT * FROM students WHERE id = $1', [student.id])).rows[0];
          const mailed = await sendResetLink(full).catch(() => false);
          await logAudit(null, mailed ? 'request_reset_mail' : 'request_reset_password', 'student', student.id, { control_number: student.control_number });
          if (!mailed) {
            await pool.query(`UPDATE students SET reset_requested_at = CASE WHEN reset_password_requested THEN reset_requested_at ELSE NOW() END,
                                                  reset_password_requested = TRUE WHERE id = $1`, [student.id]);
            checkSoon();
          }
        })().catch(() => {});
      }
      return res.json({ message: 'Si el número de control está registrado, te enviamos un correo con un enlace para poner una contraseña nueva. Si no te llega en unos minutos (revisa también "No deseado"), acude al laboratorio.' });
    }

    if (student) {
      // La hora solo se pone la primera vez: repetir la solicitud no vuelve a avisar.
      await pool.query(
        `UPDATE students SET reset_requested_at = CASE WHEN reset_password_requested THEN reset_requested_at ELSE NOW() END,
                             reset_password_requested = TRUE WHERE id = $1`,
        [student.id]
      );
      checkSoon();
      await logAudit(null, 'request_reset_password', 'student', student.id, {
        control_number: student.control_number,
        full_name: student.full_name
      });
    }

    // Misma respuesta exista o no la cuenta, para no revelar qué números están registrados.
    res.json({ message: 'Si el número de control está registrado, tu solicitud llegó al administrador. Acude con el personal del laboratorio.' });
  } catch (err) { next(err); }
};

export const resetStudentPassword = async (req, res, next) => {
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Estudiante no encontrado.');
    validatePassword(req.body.password);

    const hash = await bcrypt.hash(req.body.password, 12);
    const result = await pool.query(
      'UPDATE students SET password_hash = $1, reset_password_requested = FALSE WHERE id = $2 RETURNING id',
      [hash, id]
    );
    if (!result.rows.length) throw notFound('Estudiante no encontrado.');

    await logAudit(req.user.id, 'reset_student_password', 'student', id, {});
    res.json({ message: 'Contraseña del estudiante restablecida correctamente.' });
  } catch (err) { next(err); }
};

// ─── BUSCAR ALUMNO AL PRESTAR (escribir o escanear la credencial) ───
// Acepta el número tal cual o lo que trae el código de barras de la credencial
// (asteriscos, una letra al inicio, guiones…).
export function controlCandidates(raw) {
  const clean = String(raw ?? '').trim().replace(/^\*+|\*+$/g, '').trim().slice(0, 60);
  if (!clean) return [];
  const out = new Set([clean, clean.toUpperCase()]);
  const noSep = clean.replace(/[\s-]/g, '');
  out.add(noSep);
  const digits = clean.match(/\d{6,12}/g) || [];
  for (const d of digits) out.add(d);
  const letterNum = noSep.match(/^[A-Za-z](\d{6,12})$/);
  if (letterNum) out.add(letterNum[1]);
  return [...out];
}

export const lookupStudent = async (req, res, next) => {
  try {
    const cands = controlCandidates(req.query.q);
    if (!cands.length) throw badRequest('Escribe o escanea el número de control.');
    const r = await pool.query(
      `SELECT s.id, s.control_number, s.full_name, s.career, s.group_name, s.status,
              (SELECT COUNT(*)::int FROM loans l WHERE l.student_db_id = s.id AND ${overdueExpr('l')}) AS overdue_loans,
              (SELECT COUNT(*)::int FROM loans l WHERE l.student_db_id = s.id AND l.status IN ('active','partial')) AS open_loans
         FROM students s WHERE UPPER(s.control_number) = ANY($1::text[])
        ORDER BY array_position($1::text[], UPPER(s.control_number)) LIMIT 1`,
      [cands.map((c) => c.toUpperCase())]);
    if (!r.rows.length) {
      // Sin cuenta en el portal: se puede prestar igual con el número limpio
      const guess = cands.find((c) => /^\d{6,12}$/.test(c)) || cands[0];
      return res.json({ found: false, control_number: guess });
    }
    const s = r.rows[0];
    res.json({ found: true, ...s, late: await lateInfo(pool, s.id) });
  } catch (err) { next(err); }
};

// ─── BUSCAR POR NOMBRE (solicitudes en papel) ───────────────────────
/**
 * GET /students/by-name?q=Alan Josue Garcia
 * Las solicitudes en papel solo traen el nombre. Busca a quién corresponde:
 * en las cuentas de alumnos y en préstamos anteriores de alumnos sin cuenta
 * (que dieron su número de control). Tolera acentos, orden y letras mal leídas.
 */
export const findByName = async (req, res, next) => {
  try {
    const q = String(req.query.q || '').slice(0, 120);
    if (nameTokens(q).length === 0) return res.json([]);
    const accounts = (await pool.query(
      `SELECT id, control_number, full_name, career, status FROM students`)).rows
      .map((s) => ({ ...s, source: 'account' }));
    // Alumnos sin cuenta: el último nombre con que pidió cada número de control
    const known = new Set(accounts.map((a) => a.control_number.toUpperCase()));
    const past = (await pool.query(
      `SELECT DISTINCT ON (UPPER(student_id)) student_id AS control_number,
              requester_name AS full_name, requester_career AS career, created_at
         FROM loans
        WHERE student_db_id IS NULL AND NULLIF(TRIM(requester_name), '') IS NOT NULL
          AND student_id ~ '[0-9]'
        ORDER BY UPPER(student_id), created_at DESC`)).rows
      .filter((p) => !known.has(p.control_number.toUpperCase()))
      .map((p) => ({ id: null, control_number: p.control_number, full_name: p.full_name, career: p.career, status: null, source: 'loan' }));

    const top = bestNameMatches(q, [...accounts, ...past]);
    // Préstamos vencidos: conviene saberlo antes de prestar
    for (const m of top) {
      m.overdue_loans = (await pool.query(
        `SELECT COUNT(*)::int AS n FROM loans l WHERE UPPER(l.student_id) = UPPER($1) AND ${overdueExpr('l')}`,
        [m.control_number])).rows[0].n;
    }
    res.json(top);
  } catch (err) { next(err); }
};

// ─── PERDONAR RETRASOS (admin) ──────────────────────────────────────
export const forgiveLate = async (req, res, next) => {
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Estudiante no encontrado.');
    const r = await pool.query('UPDATE students SET late_forgiven_at = NOW() WHERE id = $1 RETURNING control_number, full_name', [id]);
    if (!r.rows.length) throw notFound('Estudiante no encontrado.');
    await logAudit(req.user.id, 'forgive_late', 'student', id, { control_number: r.rows[0].control_number, name: r.rows[0].full_name });
    res.json({ ok: true, late: await lateInfo(pool, id) });
  } catch (err) { next(err); }
};
