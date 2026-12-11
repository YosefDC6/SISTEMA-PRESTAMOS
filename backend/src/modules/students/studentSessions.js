// Sesiones del alumno por dispositivo. Cada inicio de sesión crea un registro
// (su id va en el token como "sid"); así el alumno ve desde dónde entró y
// puede cerrar la sesión de un celular o computadora que ya no usa.
import jwt from 'jsonwebtoken';
import pool from '../../config/db.js';
import { signStudentToken } from '../../utils/tokens.js';
import { deviceNameFromUA, browserTag } from '../../utils/devices.js';
import { isBackground } from '../../utils/sessionCookie.js';

/** Minutos sin usar el portal para cerrar una sesión SIN «mantener la sesión» (0 = nunca). */
export const studentIdleMinutes = () => Math.max(0, Number(process.env.STUDENT_IDLE_MINUTES ?? 60) || 0);

const ipOf = (req) => String(req.ip || '').replace(/^::ffff:/, '').slice(0, 64);
const expOf = (token) => new Date((jwt.decode(token)?.exp || 0) * 1000);

/** Inicia sesión: registra el dispositivo y devuelve el token. */
export async function startStudentSession(req, student, remember) {
  const ua = String(req.headers['user-agent'] || '').slice(0, 300);
  const sid = (await pool.query(
    `INSERT INTO student_sessions (student_id, name, user_agent, ip, remember)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [student.id, deviceNameFromUA(ua), ua, ipOf(req), !!remember]
  )).rows[0].id;
  const token = signStudentToken(student, { remember, sid, ub: browserTag(ua) });
  await pool.query('UPDATE student_sessions SET expires_at = $2 WHERE id = $1', [sid, expOf(token)]);
  return token;
}

/** Token nuevo para la misma sesión (renovación o cambio de "mantener sesión"). */
export async function renewStudentSession(student, session) {
  const token = signStudentToken(student, session);
  if (session.sid) {
    await pool.query('UPDATE student_sessions SET expires_at = $2, remember = $3, last_seen_at = NOW() WHERE id = $1',
      [session.sid, expOf(token), !!session.remember]);
  }
  return token;
}

// Para no escribir en cada petición
const touched = new Map();

/** En cada petición: la sesión debe existir y no estar cerrada. null = bien. */
export async function checkStudentSession(req, decoded) {
  if (!decoded.sid) return 'Vuelve a iniciar sesión.';
  const r = await pool.query('SELECT student_id, revoked_at, ip, remember, last_seen_at FROM student_sessions WHERE id = $1', [decoded.sid]);
  const s = r.rows[0];
  if (!s || s.student_id !== decoded.id || s.revoked_at) return 'Se cerró la sesión en este dispositivo.';
  // Sin "mantener la sesión" (computadoras compartidas): se cierra tras un rato sin usarse
  const idle = studentIdleMinutes();
  if (idle && !s.remember && Date.now() - new Date(s.last_seen_at).getTime() > idle * 60000) {
    await pool.query(`UPDATE student_sessions SET revoked_at = NOW(), revoke_reason = 'inactividad' WHERE id = $1`, [decoded.sid]);
    return 'Tu sesión se cerró porque pasó un rato sin usarse. Vuelve a entrar.';
  }
  const now = Date.now();
  // Si cambió de red se guarda enseguida (sirve para saber que sigue siendo la misma persona).
  // Las revisiones automáticas del navegador no cuentan como uso.
  if (s.ip !== ipOf(req) || (!isBackground(req) && now - (touched.get(decoded.sid) || 0) > 60 * 1000)) {
    touched.set(decoded.sid, now);
    pool.query(isBackground(req)
      ? 'UPDATE student_sessions SET ip = $2 WHERE id = $1'
      : 'UPDATE student_sessions SET last_seen_at = NOW(), ip = $2 WHERE id = $1', [decoded.sid, ipOf(req)])
      .catch(() => {});
  }
  return null;
}

/** ¿La petición viene de la misma red (IP) donde se usó la sesión por última vez? */
export async function sessionFromSameNetwork(req, sid) {
  const r = await pool.query('SELECT ip FROM student_sessions WHERE id = $1', [sid]);
  const ip = r.rows[0]?.ip;
  return !!ip && ip === ipOf(req);
}

/** Cierra sesiones del alumno: una (id), o todas menos la actual (exceptId). */
export async function revokeStudentSessions(studentId, { id = null, exceptId = null } = {}) {
  const r = await pool.query(
    `UPDATE student_sessions SET revoked_at = NOW()
      WHERE student_id = $1 AND revoked_at IS NULL
        AND ($2::int IS NULL OR id = $2) AND ($3::int IS NULL OR id <> $3)
      RETURNING id`,
    [studentId, id, exceptId]);
  return r.rows.length;
}
