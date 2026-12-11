// Cuentas de alumnos por correo (todo apagado mientras CORREOS no esté en on):
//   - confirmar el correo de la escuela al registrarse (y activar la cuenta sola)
//   - bienvenida cuando la cuenta se activa
//   - "olvidé mi contraseña" con enlace para que el alumno ponga una nueva
//   - el personal crea cuentas con contraseña provisional
//   - aviso de que se cambió la contraseña
// Las contraseñas nunca se guardan ni se muestran: solo su huella (bcrypt).
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import pool from '../../config/db.js';
import { logAudit } from '../../utils/auditHelper.js';
import { badRequest, notFound, cleanText, toPositiveInt, validatePassword, isPersonName } from '../../utils/http.js';
import { baseUrl } from '../../utils/baseUrl.js';
import { mailConfig, emailFor, EMAIL_RE, deliver } from '../mail/mail.service.js';
import { T } from '../mail/templates.js';
import { revokeStudentSessions } from './studentSessions.js';

const HOURS = { verify: 48, reset: 1 };
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');

/** Crea un enlace de un solo uso y regresa el texto que va en la dirección. */
async function newToken(db, studentId, kind, sentTo) {
  // Los enlaces anteriores del mismo tipo dejan de servir
  await db.query(`UPDATE student_tokens SET used_at = NOW() WHERE student_id = $1 AND kind = $2 AND used_at IS NULL`, [studentId, kind]);
  const raw = crypto.randomBytes(32).toString('base64url');
  await db.query(
    `INSERT INTO student_tokens (student_id, kind, token_hash, sent_to, expires_at)
     VALUES ($1, $2, $3, $4, NOW() + ($5 || ' hours')::interval)`,
    [studentId, kind, sha(raw), sentTo, String(HOURS[kind])]);
  return raw;
}

/** Usa un enlace: lo marca como usado y regresa el alumno, o null si no sirve. */
async function takeToken(db, raw, kind) {
  if (!raw || typeof raw !== 'string' || raw.length > 100) return null;
  const r = await db.query(
    `UPDATE student_tokens SET used_at = NOW()
      WHERE token_hash = $1 AND kind = $2 AND used_at IS NULL AND expires_at > NOW()
      RETURNING student_id`, [sha(raw), kind]);
  if (!r.rows.length) return null;
  return (await db.query('SELECT * FROM students WHERE id = $1', [r.rows[0].student_id])).rows[0] || null;
}

/** Contraseña provisional fácil de dictar: sin letras que se confunden (0/O, 1/l). */
export function tempPassword() {
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ', a = 'abcdefghjkmnpqrstuvwxyz', d = '23456789';
  const pick = (s) => s[crypto.randomInt(s.length)];
  return `${pick(A)}${pick(a)}${pick(a)}${pick(a)}-${pick(d)}${pick(d)}${pick(d)}${pick(d)}-${pick(A)}${pick(a)}${pick(a)}`;
}

const portal = () => `${baseUrl()}/student/login`;
// Los correos de la cuenta salen aunque el alumno apagara los avisos de devolución
const addr = (st, cfg) => emailFor({ ...st, email_notices: true }, cfg);

// ── Llamadas desde otras partes del sistema ──────────────────────────

/** Después de registrarse: correo para confirmar su correo de la escuela + aviso al personal. */
export async function afterRegister(student) {
  const cfg = mailConfig();
  if (!cfg.enabled) return { sent_to: null };
  const to = addr(student, cfg);
  let sent = false;
  if (to) {
    const raw = await newToken(pool, student.id, 'verify', to);
    sent = await deliver({ to, kind: 'verify', studentId: student.id,
      ...T.verify({ name: student.full_name, url: `${baseUrl()}/student/verificar?t=${raw}`, activates: cfg.verifyActivates }) });
  }
  if (student.status === 'pending') {
    for (const s of cfg.staff) {
      await deliver({ to: s, kind: 'staff_new_student',
        ...T.staffNewStudent({ name: student.full_name, control: student.control_number, career: student.career, verified: false, url: `${baseUrl()}/users` }) });
    }
  }
  return { sent_to: sent ? to : null };
}

/** Cuando el personal (o el enlace) activa una cuenta pendiente. */
export async function welcome(student) {
  const to = addr(student);
  if (!to) return false;
  return deliver({ to, kind: 'welcome', studentId: student.id,
    ...T.welcome({ name: student.full_name, control: student.control_number, url: portal() }) });
}

/** Aviso de seguridad al cambiar la contraseña. */
export async function passwordChangedNotice(student) {
  const to = addr(student);
  if (!to) return false;
  return deliver({ to, kind: 'password_changed', studentId: student.id, ...T.passwordChanged({ name: student.full_name, when: new Date() }) });
}

/** "Olvidé mi contraseña": manda el enlace si hay correo. → true si salió. */
export async function sendResetLink(student) {
  const cfg = mailConfig();
  if (!cfg.enabled || student.status !== 'active') return false;
  const to = addr(student, cfg);
  if (!to) return false;
  // Uno cada 2 minutos como máximo
  const recent = await pool.query(
    `SELECT 1 FROM student_tokens WHERE student_id = $1 AND kind = 'reset' AND created_at > NOW() - INTERVAL '2 minutes'`, [student.id]);
  if (recent.rows.length) return true;
  const raw = await newToken(pool, student.id, 'reset', to);
  return deliver({ to, kind: 'reset', studentId: student.id,
    ...T.reset({ name: student.full_name, url: `${baseUrl()}/student/restablecer?t=${raw}` }) });
}

// ── Rutas públicas (el alumno abre el enlace del correo) ─────────────

export const verifyEmail = async (req, res, next) => {
  try {
    const student = await takeToken(pool, String(req.body.token || ''), 'verify');
    if (!student) throw badRequest('Este enlace ya no sirve (caducó o ya se usó). Si tu cuenta no se activó, regístrate de nuevo o acude al laboratorio.');
    const cfg = mailConfig();
    const activate = cfg.verifyActivates && student.status === 'pending';
    await pool.query(
      `UPDATE students SET email_verified_at = NOW()${activate ? `, status = 'active'` : ''} WHERE id = $1`, [student.id]);
    await logAudit(null, activate ? 'student_verified_activated' : 'student_verified', 'student', student.id, { control_number: student.control_number });
    if (activate) {
      await welcome(student);
      for (const s of cfg.staff) {
        await deliver({ to: s, kind: 'staff_new_student',
          ...T.staffNewStudent({ name: student.full_name, control: student.control_number, career: student.career, verified: true, url: `${baseUrl()}/users` }) });
      }
    }
    res.json({ activated: activate || student.status === 'active', name: student.full_name });
  } catch (err) { next(err); }
};

export const resetWithToken = async (req, res, next) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const student = await takeToken(client, String(req.body.token || ''), 'reset');
    if (!student) throw badRequest('Este enlace ya no sirve (caducó o ya se usó). Pide otro desde "¿Olvidaste tu contraseña?".');
    validatePassword(req.body.password, { username: student.control_number, name: student.full_name });
    const hash = await bcrypt.hash(req.body.password, 12);
    await client.query(
      `UPDATE students SET password_hash = $1, must_change_password = FALSE, password_changed_at = NOW(),
              reset_password_requested = FALSE WHERE id = $2`, [hash, student.id]);
    await client.query('COMMIT');
    await revokeStudentSessions(student.id);
    await logAudit(null, 'student_reset_by_link', 'student', student.id, { control_number: student.control_number });
    await passwordChangedNotice(student);
    res.json({ message: 'Listo: ya puedes entrar con tu contraseña nueva.' });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally { client.release(); }
};

// ── Personal ─────────────────────────────────────────────────────────

/** Crear una cuenta con contraseña provisional (el alumno la cambia al entrar). */
export const createStudentAccount = async (req, res, next) => {
  try {
    const control_number = cleanText(req.body.control_number, 50);
    const full_name = cleanText(req.body.full_name, 255);
    const email = cleanText(req.body.email, 255)?.toLowerCase() || null;
    if (!control_number || !full_name) throw badRequest('Número de control y nombre son requeridos.');
    if (!isPersonName(full_name)) throw badRequest('En "Nombre completo" escribe el nombre, no el número de control.');
    if (email && !EMAIL_RE.test(email)) throw badRequest('Ese correo no parece válido.');
    const exists = await pool.query('SELECT id FROM students WHERE control_number = $1', [control_number]);
    if (exists.rows.length) throw badRequest('Ese número de control ya tiene cuenta. Búscalo en la lista para ayudarle.');
    const temp = tempPassword();
    const st = (await pool.query(
      `INSERT INTO students (control_number, full_name, password_hash, career, group_name, status, email, must_change_password, created_by)
       VALUES ($1,$2,$3,$4,$5,'active',$6,TRUE,$7) RETURNING *`,
      [control_number, full_name, await bcrypt.hash(temp, 12), cleanText(req.body.career, 150), cleanText(req.body.group_name, 50), email, req.user.id])).rows[0];
    const to = addr(st);
    const emailed = to ? await deliver({ to, kind: 'created', studentId: st.id,
      ...T.created({ name: st.full_name, control: st.control_number, temp, url: portal() }) }) : false;
    await logAudit(req.user.id, 'create_student_account', 'student', st.id, { control_number, emailed: emailed ? to : null });
    res.status(201).json({
      student: { id: st.id, control_number: st.control_number, full_name: st.full_name },
      emailed_to: emailed ? to : null,
      // Si no salió por correo, se muestra una sola vez para entregársela en persona
      temp_password: emailed ? null : temp,
    });
  } catch (err) { next(err); }
};

/** Mandar al alumno el enlace para que ponga una contraseña nueva. */
export const staffSendReset = async (req, res, next) => {
  try {
    const id = toPositiveInt(req.params.id);
    const st = (await pool.query('SELECT * FROM students WHERE id = $1', [id])).rows[0];
    if (!st) throw notFound('Estudiante no encontrado.');
    if (!mailConfig().enabled) throw badRequest('Los correos están apagados (CORREOS=on en backend/.env).');
    if (st.status !== 'active') throw badRequest('Primero activa la cuenta.');
    const to = addr(st);
    if (!to) throw badRequest('Este alumno no tiene correo: que lo ponga en su perfil o configura STUDENT_EMAIL_PATTERN.');
    const raw = await newToken(pool, st.id, 'reset', to);
    const ok = await deliver({ to, kind: 'reset', studentId: st.id, ...T.reset({ name: st.full_name, url: `${baseUrl()}/student/restablecer?t=${raw}` }) });
    if (!ok) throw badRequest('No se pudo enviar el correo. Revisa Usuarios → Avisos por correo.');
    await pool.query('UPDATE students SET reset_password_requested = FALSE WHERE id = $1', [st.id]);
    await logAudit(req.user.id, 'student_send_reset', 'student', st.id, { to });
    res.json({ sent_to: to });
  } catch (err) { next(err); }
};

/** Contraseña provisional (por correo si se puede; si no, se muestra una vez). */
export const staffTempPassword = async (req, res, next) => {
  try {
    const id = toPositiveInt(req.params.id);
    const st = (await pool.query('SELECT * FROM students WHERE id = $1', [id])).rows[0];
    if (!st) throw notFound('Estudiante no encontrado.');
    const temp = tempPassword();
    await pool.query(
      `UPDATE students SET password_hash = $1, must_change_password = TRUE, reset_password_requested = FALSE WHERE id = $2`,
      [await bcrypt.hash(temp, 12), id]);
    await revokeStudentSessions(id);
    const to = addr(st);
    const emailed = to ? await deliver({ to, kind: 'temp_password', studentId: id,
      ...T.tempPassword({ name: st.full_name, control: st.control_number, temp, url: portal() }) }) : false;
    await logAudit(req.user.id, 'student_temp_password', 'student', id, { emailed: emailed ? to : null });
    res.json({ emailed_to: emailed ? to : null, temp_password: emailed ? null : temp });
  } catch (err) { next(err); }
};

/** Correos que se le han mandado a un alumno (para darle soporte). */
export const studentMailLog = async (req, res, next) => {
  try {
    const id = toPositiveInt(req.params.id);
    const r = await pool.query(
      `SELECT to_email, kind, subject, status, error, created_at FROM mail_log WHERE student_id = $1 ORDER BY created_at DESC LIMIT 30`, [id]);
    res.json(r.rows);
  } catch (err) { next(err); }
};

/**
 * Correo de un aviso del día a día (pedido aprobado o rechazado). Respeta si el
 * alumno apagó los avisos por correo en su perfil.
 */
export async function mailStudent(studentId, kind, build) {
  if (!mailConfig().enabled || !studentId) return false;
  const st = (await pool.query('SELECT * FROM students WHERE id = $1', [studentId])).rows[0];
  const to = st && emailFor(st);
  if (!to) return false;
  return deliver({ to, kind, studentId, ...build(st, `${baseUrl()}/student/orders`) });
}
