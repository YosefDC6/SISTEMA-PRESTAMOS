import pool from '../config/db.js';
import { logSecurityEvent, onceEvery, ipOf } from '../utils/securityEvents.js';
import { verifyStaffToken, tokenMatchesPassword } from '../utils/tokens.js';
import { tokenFrom, setSessionCookie, clearSessionCookie, shouldRenew } from '../utils/sessionCookie.js';
import { checkStaffSession, renewStaffSession } from '../modules/auth/staffSessions.js';
import { checkRequestDevice } from '../modules/devices/devices.service.js';
import { browserTag, deviceNameFromUA, devicesEnabled, devtoolsLike } from '../utils/devices.js';
import { staffNeedsHttps, httpsUrlFor } from '../utils/secure.js';

/**
 * Autenticación del personal (admin / aux).
 * - Rechaza tokens de estudiante (se firman con otro secreto y otro rol).
 * - Verifica en la base de datos que la cuenta siga activa y usa el rol
 *   actual (si un admin degrada o desactiva a alguien, aplica de inmediato).
 * - La sesión solo vale desde el equipo autorizado con que se inició
 *   (un token copiado a otro equipo no sirve; bloquear el equipo corta la sesión).
 */
export const authenticate = async (req, res, next) => {
  // El panel del personal solo funciona por https (salvo en la PC del servidor)
  if (staffNeedsHttps(req))
    return res.status(403).json({ error: 'El panel del personal solo funciona con conexión segura (https).', code: 'HTTPS_REQUIRED', https_url: httpsUrlFor(req) });
  const token = tokenFrom(req, 'staff');
  if (!token) return clearSessionCookie(res, 'staff'), res.status(401).json({ error: 'Inicia sesión para continuar.' });

  let decoded;
  try {
    decoded = verifyStaffToken(token);
  } catch (err) {
    // Vencido es normal; firma inválida o alterada se registra (una vez cada 15 min por IP)
    if (err?.name !== 'TokenExpiredError' && onceEvery(`token:${ipOf(req)}`)) {
      logSecurityEvent(req, { type: 'token_invalido', severity: 'media', detail: 'Llegó una sesión con firma inválida o alterada' });
    }
    clearSessionCookie(res, 'staff');
    return res.status(401).json({ error: 'Tu sesión terminó. Vuelve a iniciar sesión.' });
  }

  try {
    const r = await pool.query(
      'SELECT id, username, full_name, role, status, password_hash FROM users WHERE id = $1',
      [decoded.id]
    );
    const u = r.rows[0];
    if (!u || u.status !== 'active')
      return clearSessionCookie(res, 'staff'), res.status(401).json({ error: 'La cuenta no está activa.' });
    if (!tokenMatchesPassword(decoded, u.password_hash))
      return clearSessionCookie(res, 'staff'), res.status(401).json({ error: 'La contraseña cambió. Vuelve a iniciar sesión.' });
    const deviceError = await checkRequestDevice(req, decoded);
    if (deviceError) return clearSessionCookie(res, 'staff'), res.status(401).json({ error: deviceError, code: 'DEVICE' });
    // La sesión vale en el navegador donde se abrió (como en Kozmok):
    //  - actualizaciones del navegador: no cuentan (browserTag ignora la versión)
    //  - modo celular de F12 en el mismo equipo autorizado o la misma red: se acepta y se anota (baja)
    //  - cualquier otra cosa: sesión copiada → se rechaza y se anota (alta)
    if (decoded.ub && decoded.ub !== browserTag(req.headers['user-agent'])) {
      const ua = req.headers['user-agent'] || '';
      const sameDevice = devicesEnabled() && !!decoded.dev;      // ya pasó la revisión del equipo (cookie del equipo)
      const sameNet = !!decoded.lip && decoded.lip === ipOf(req);
      if ((sameDevice || sameNet) && devtoolsLike(decoded.ub, ua)) {
        if (onceEvery(`emulacion:u${u.id}:${ipOf(req)}`, 30)) {
          logSecurityEvent(req, { type: 'sesion_emulacion', severity: 'baja', userId: u.id,
            detail: `La sesión de «${decoded.username}» cambió a ${deviceNameFromUA(ua)} en el mismo equipo: parece la vista de celular de las herramientas de desarrollador (F12). La sesión sigue.` });
        }
      } else {
        logSecurityEvent(req, { type: 'sesion_robada', severity: 'alta', userId: u.id,
          detail: `Una sesión de «${decoded.username}» llegó desde otro navegador (${deviceNameFromUA(ua)}); se rechazó` });
        return clearSessionCookie(res, 'staff'), res.status(401).json({ error: 'Por seguridad, vuelve a iniciar sesión en este equipo.' });
      }
    }
    // Sesión cerrada (cerrar sesión, contraseña cambiada) o por inactividad
    const sessionError = await checkStaffSession(req, decoded);
    if (sessionError) { clearSessionCookie(res, 'staff'); return res.status(401).json({ error: sessionError }); }
    req.session = { remember: !!decoded.rem, dev: decoded.dev ?? null, ub: decoded.ub ?? null, lip: decoded.lip ?? null, sid: decoded.sid ?? null };
    req.user = { id: u.id, username: u.username, full_name: u.full_name, role: u.role };
    // Renovación sola mientras se usa: así no vence a media jornada
    if (shouldRenew(decoded)) setSessionCookie(res, 'staff', await renewStaffSession(u, req.session), req.session.remember);
    next();
  } catch (err) {
    next(err);
  }
};
