import pool from '../config/db.js';
import { logSecurityEvent, onceEvery, ipOf } from '../utils/securityEvents.js';
import { verifyStudentToken, tokenMatchesPassword } from '../utils/tokens.js';
import { tokenFrom, setSessionCookie, clearSessionCookie, shouldRenew } from '../utils/sessionCookie.js';
import { checkStudentSession, revokeStudentSessions, sessionFromSameNetwork, renewStudentSession } from '../modules/students/studentSessions.js';
import { browserTag, deviceNameFromUA, devtoolsLike } from '../utils/devices.js';

/**
 * Autenticación de estudiantes. Solo acepta tokens de estudiante,
 * verifica que la cuenta siga activa y que la sesión de ese dispositivo
 * no se haya cerrado (el alumno puede cerrarla desde su perfil).
 */
export const authenticateStudent = async (req, res, next) => {
  const token = tokenFrom(req, 'student');
  if (!token) return clearSessionCookie(res, 'student'), res.status(401).json({ error: 'Inicia sesión para continuar.' });

  let decoded;
  try {
    decoded = verifyStudentToken(token);
  } catch (err) {
    // Vencido es normal; firma inválida o alterada se registra (una vez cada 15 min por IP)
    if (err?.name !== 'TokenExpiredError' && onceEvery(`token:${ipOf(req)}`)) {
      logSecurityEvent(req, { type: 'token_invalido', severity: 'media', detail: 'Llegó una sesión con firma inválida o alterada' });
    }
    clearSessionCookie(res, 'student');
    return res.status(401).json({ error: 'Tu sesión terminó. Vuelve a iniciar sesión.' });
  }

  try {
    const r = await pool.query(
      'SELECT * FROM students WHERE id = $1',
      [decoded.id]
    );
    const s = r.rows[0];
    if (!s || s.status !== 'active')
      return clearSessionCookie(res, 'student'), res.status(401).json({ error: 'La cuenta no está activa.' });
    if (!tokenMatchesPassword(decoded, s.password_hash))
      return clearSessionCookie(res, 'student'), res.status(401).json({ error: 'La contraseña cambió. Vuelve a iniciar sesión.' });
    // La sesión vale en el navegador donde se abrió (como en Kozmok):
    //  - actualizaciones del navegador: no cuentan (browserTag ignora la versión)
    //  - mismo navegador desde otra red (Wi-Fi ↔ datos): es la misma persona
    //  - modo celular de F12 en la misma computadora y red: se acepta y se anota (baja)
    //  - cualquier otra cosa: sesión copiada → se cierra y se anota (alta)
    if (decoded.ub && decoded.ub !== browserTag(req.headers['user-agent'])) {
      const ua = req.headers['user-agent'] || '';
      const sameNet = decoded.sid && await sessionFromSameNetwork(req, decoded.sid);
      if (sameNet && devtoolsLike(decoded.ub, ua)) {
        if (onceEvery(`emulacion:s${decoded.sid}`, 30)) {
          logSecurityEvent(req, { type: 'sesion_emulacion', severity: 'baja', studentId: s.id,
            detail: `La sesión de «${decoded.control_number}» cambió a ${deviceNameFromUA(ua)} en la misma red: parece la vista de celular de las herramientas de desarrollador (F12). La sesión sigue.` });
        }
      } else {
        logSecurityEvent(req, { type: 'sesion_robada', severity: 'alta', studentId: s.id,
          detail: `Una sesión de «${decoded.control_number}» llegó desde otro navegador (${deviceNameFromUA(ua)})${sameNet ? '' : ' y otra red'}; se cerró`,
          data: { veredicto: { explicacion: sameNet
            ? 'Misma red, pero otro navegador que no es la vista de celular de la misma computadora: alguien copió la sesión o el alumno abrió otro navegador con la sesión copiada. Se cerró.'
            : 'Otro navegador desde otra red: la sesión se usó lejos de donde se abrió. Se cerró.' } } });
        if (decoded.sid) await revokeStudentSessions(s.id, { id: decoded.sid });
        return clearSessionCookie(res, 'student'), res.status(401).json({ error: 'Por seguridad, vuelve a iniciar sesión en este dispositivo.' });
      }
    }
    const sessionError = await checkStudentSession(req, decoded);
    if (sessionError) { clearSessionCookie(res, 'student'); return res.status(401).json({ error: sessionError }); }
    req.session = { remember: !!decoded.rem, sid: decoded.sid, ub: decoded.ub ?? null };
    req.user = { id: s.id, control_number: s.control_number, full_name: s.full_name, role: 'student' };
    // Renovación sola mientras se usa
    if (shouldRenew(decoded)) setSessionCookie(res, 'student', await renewStudentSession(s, req.session), req.session.remember);
    next();
  } catch (err) {
    next(err);
  }
};
