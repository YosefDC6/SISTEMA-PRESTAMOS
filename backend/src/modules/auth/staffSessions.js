// Sesiones del personal por equipo (igual que student_sessions de los alumnos):
// cada inicio de sesión crea un registro cuyo id va en el token ("sid"). Sirve
// para cerrar la sesión de verdad (no solo en el navegador), para el cierre por
// inactividad y para saber desde dónde entró cada quien.
import jwt from 'jsonwebtoken';
import pool from '../../config/db.js';
import { signStaffToken } from '../../utils/tokens.js';
import { deviceNameFromUA, browserTag } from '../../utils/devices.js';
import { ipOf, logSecurityEvent } from '../../utils/securityEvents.js';
import { isBackground } from '../../utils/sessionCookie.js';

const expOf = (token) => new Date((jwt.decode(token)?.exp || 0) * 1000);

/** Minutos sin usar el panel para cerrar la sesión (0 = nunca). */
export const staffIdleMinutes = () => Math.max(0, Number(process.env.STAFF_IDLE_MINUTES ?? 20) || 0);

export async function startStaffSession(req, user, { remember, dev }) {
  const ua = String(req.headers['user-agent'] || '').slice(0, 300);
  const sid = (await pool.query(
    `INSERT INTO staff_sessions (user_id, name, user_agent, ip, remember, device_id)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [user.id, deviceNameFromUA(ua), ua, ipOf(req), !!remember, typeof dev === 'number' ? dev : null])).rows[0].id;
  const token = signStaffToken(user, { remember, dev, ub: browserTag(ua), lip: ipOf(req), sid });
  await pool.query('UPDATE staff_sessions SET expires_at = $2 WHERE id = $1', [sid, expOf(token)]);
  return token;
}

export async function renewStaffSession(user, session) {
  const token = signStaffToken(user, session);
  if (session.sid) await pool.query('UPDATE staff_sessions SET expires_at = $2 WHERE id = $1', [session.sid, expOf(token)]);
  return token;
}

const touched = new Map();

/**
 * En cada petición: la sesión debe existir, no estar cerrada y no llevar más de
 * STAFF_IDLE_MINUTES sin uso (+5 min de margen: el aviso "¿Sigues ahí?" del
 * navegador sale antes). null = bien; si no, el motivo.
 */
export async function checkStaffSession(req, decoded) {
  if (!decoded.sid) return 'Vuelve a iniciar sesión.';
  const s = (await pool.query('SELECT user_id, revoked_at, last_seen_at, ip FROM staff_sessions WHERE id = $1', [decoded.sid])).rows[0];
  if (!s || s.user_id !== decoded.id || s.revoked_at) return 'Se cerró la sesión en este equipo.';
  const idle = staffIdleMinutes();
  if (idle && Date.now() - new Date(s.last_seen_at).getTime() > (idle + 5) * 60000) {
    await pool.query(`UPDATE staff_sessions SET revoked_at = NOW(), revoke_reason = 'inactividad' WHERE id = $1`, [decoded.sid]);
    logSecurityEvent(req, {
      type: 'sesion_inactiva', severity: 'baja', userId: decoded.id,
      detail: `Sesión del personal cerrada tras ${idle} minutos sin usarse`,
    });
    return `Se cerró tu sesión porque pasaron ${idle} minutos sin usar el panel.`;
  }
  const now = Date.now();
  if (!isBackground(req) && (s.ip !== ipOf(req) || now - (touched.get(decoded.sid) || 0) > 60000)) {
    touched.set(decoded.sid, now);
    pool.query('UPDATE staff_sessions SET last_seen_at = NOW(), ip = $2 WHERE id = $1', [decoded.sid, ipOf(req)]).catch(() => {});
  }
  return null;
}

export async function revokeStaffSessions(userId, { id = null, exceptId = null, reason = null } = {}) {
  const r = await pool.query(
    `UPDATE staff_sessions SET revoked_at = NOW(), revoke_reason = $4
      WHERE user_id = $1 AND revoked_at IS NULL
        AND ($2::int IS NULL OR id = $2) AND ($3::int IS NULL OR id <> $3)
      RETURNING id`, [userId, id, exceptId, reason]);
  return r.rows.length;
}
