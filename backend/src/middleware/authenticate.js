import pool from '../config/db.js';
import { logSecurityEvent, onceEvery, ipOf } from '../utils/securityEvents.js';
import { extractBearer, verifyStaffToken, tokenMatchesPassword } from '../utils/tokens.js';
import { checkRequestDevice } from '../modules/devices/devices.service.js';
import { browserTag, deviceNameFromUA, devicesEnabled } from '../utils/devices.js';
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
  const token = extractBearer(req);
  if (!token) return res.status(401).json({ error: 'Token de autenticación requerido.' });

  let decoded;
  try {
    decoded = verifyStaffToken(token);
  } catch (err) {
    // Vencido es normal; firma inválida o alterada se registra (una vez cada 15 min por IP)
    if (err?.name !== 'TokenExpiredError' && onceEvery(`token:${ipOf(req)}`)) {
      logSecurityEvent(req, { type: 'token_invalido', severity: 'media', detail: 'Llegó una sesión con firma inválida o alterada' });
    }
    return res.status(401).json({ error: 'Token inválido o expirado.' });
  }

  try {
    const r = await pool.query(
      'SELECT id, username, full_name, role, status, password_hash FROM users WHERE id = $1',
      [decoded.id]
    );
    const u = r.rows[0];
    if (!u || u.status !== 'active')
      return res.status(401).json({ error: 'La cuenta no está activa.' });
    if (!tokenMatchesPassword(decoded, u.password_hash))
      return res.status(401).json({ error: 'La contraseña cambió. Vuelve a iniciar sesión.' });
    const deviceError = await checkRequestDevice(req, decoded);
    if (deviceError) return res.status(401).json({ error: deviceError, code: 'DEVICE' });
    // La sesión vale en el navegador donde se abrió. Si el navegador "se presenta"
    // distinto (vista de celular, modo escritorio, actualización) pero es el mismo
    // equipo autorizado (o la misma red), es la misma persona: se acepta sin alarma.
    if (decoded.ub && decoded.ub !== browserTag(req.headers['user-agent'])) {
      const sameDevice = devicesEnabled() && decoded.dev;      // ya pasó la revisión del equipo
      const sameNet = decoded.lip && decoded.lip === ipOf(req);
      if (!sameDevice && !sameNet) {
        logSecurityEvent(req, { type: 'sesion_robada', severity: 'alta', userId: u.id,
          detail: `Una sesión de «${decoded.username}» llegó desde otro navegador y otra red (${deviceNameFromUA(req.headers['user-agent'])}); se rechazó` });
        return res.status(401).json({ error: 'Por seguridad, vuelve a iniciar sesión en este equipo.' });
      }
    }
    req.session = { remember: !!decoded.rem, dev: decoded.dev ?? null, ub: decoded.ub ?? null, lip: decoded.lip ?? null };
    req.user = { id: u.id, username: u.username, full_name: u.full_name, role: u.role };
    next();
  } catch (err) {
    next(err);
  }
};
