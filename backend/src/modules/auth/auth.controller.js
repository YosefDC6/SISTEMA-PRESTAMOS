import bcrypt from 'bcrypt';
import pool from '../../config/db.js';
import { ipOf } from '../../utils/securityEvents.js';
import { logAudit } from '../../utils/auditHelper.js';
import { badRequest, cleanText, validatePassword } from '../../utils/http.js';
import { signConfirmToken, wantsRemember } from '../../utils/tokens.js';
import { setSessionCookie, clearSessionCookie } from '../../utils/sessionCookie.js';
import { startStaffSession, renewStaffSession, revokeStaffSessions } from './staffSessions.js';
import { staffNeedsHttps, httpsRequiredError } from '../../utils/secure.js';
import { storeImage, deleteStoredImage } from '../../utils/images.js';
import { lockedMinutes, registerFailure, clearFailures, lockedMessage, MAX_FAILS, failDelay } from '../../utils/loginGuard.js';
import { logSecurityEvent } from '../../utils/securityEvents.js';
import { isLocalRequest, browserTag } from '../../utils/devices.js';
import { resolveLoginDevice } from '../devices/devices.service.js';

// Hash fijo para comparar cuando el usuario no existe: así la respuesta tarda
// lo mismo y no se puede adivinar qué usuarios existen midiendo el tiempo.
const DUMMY_HASH = bcrypt.hashSync('usuario-inexistente', 12);

export const login = async (req, res, next) => {
  try {
    // Fuera de la computadora del servidor, el personal entra solo por https
    if (staffNeedsHttps(req)) throw httpsRequiredError(req);
    const username = cleanText(req.body.username, 100);
    const password = req.body.password;
    if (!username || !password)
      return res.status(400).json({ error: 'Usuario y contraseña son requeridos.' });

    // Bloqueo por cuenta tras varios fallos (en la computadora del servidor no
    // aplica, así nadie puede dejar al admin fuera a propósito).
    const local = isLocalRequest(req);
    const guardKey = `staff:${username}`;
    const mins = local ? 0 : lockedMinutes(guardKey);
    if (mins) return res.status(429).json({ error: lockedMessage(mins) });

    const user = (await pool.query('SELECT * FROM users WHERE username = $1', [username])).rows[0];
    const valid = await bcrypt.compare(String(password), user?.password_hash || DUMMY_HASH);

    if (!user || !valid) {
      if (!local && registerFailure(guardKey)) {
        const ip = String(req.ip || '').replace(/^::ffff:/, '');
        await logAudit(user?.id || null, 'login_locked', 'user', user?.id || null, { username, ip });
        // Bitácora de seguridad; si la cuenta existe, también avisa a la campana
        await logSecurityEvent(req, {
          type: 'fuerza_bruta', severity: user ? 'alta' : 'media', userId: user?.id || null,
          detail: `Se bloqueó 15 min la cuenta «${username}» del personal tras ${MAX_FAILS} contraseñas incorrectas seguidas${user ? '' : ' (esa cuenta no existe)'}`,
        });
      }
      if (!local) await failDelay(guardKey);
      return res.status(401).json({ error: 'Credenciales incorrectas.' });
    }
    if (user.status === 'inactive')
      return res.status(401).json({ error: 'Cuenta desactivada. Contacta al administrador.' });
    clearFailures(guardKey);

    // ¿Este equipo está autorizado para el personal?
    const device = await resolveLoginDevice(req, res, user);
    if (!device.ok) return res.status(403).json({ error: device.error, code: device.code, device: device.device });

    await pool.query('UPDATE users SET last_login = NOW() WHERE id = $1', [user.id]);
    const remember = wantsRemember(req.body);
    const token = await startStaffSession(req, user, { remember, dev: device.dev });
    setSessionCookie(res, 'staff', token, remember);
    await logAudit(user.id, 'login', 'user', user.id, { username: user.username, remember, device: device.dev });

    res.json({
      remember,
      user: { id: user.id, full_name: user.full_name, username: user.username, role: user.role, avatar_url: user.avatar_url || null }
    });
  } catch (err) { next(err); }
};

export const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword)
      return res.status(400).json({ error: 'Todos los campos son requeridos.' });
    validatePassword(newPassword, { username: req.user.username, name: req.user.full_name });

    const user = (await pool.query('SELECT * FROM users WHERE id = $1', [req.user.id])).rows[0];
    const valid = await bcrypt.compare(String(currentPassword), user.password_hash);
    if (!valid)
      return res.status(400).json({ error: 'Contraseña actual incorrecta.' }); // 400: un 401 cerraría la sesión en el frontend

    const hash = await bcrypt.hash(newPassword, 12);
    await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, req.user.id]);
    await logAudit(req.user.id, 'change_password', 'user', req.user.id, {});
    // Las demás sesiones (otros equipos) se cierran; esta recibe una nueva
    await revokeStaffSessions(req.user.id, { exceptId: req.session.sid, reason: 'cambio de contraseña' });
    setSessionCookie(res, 'staff', await renewStaffSession({ ...user, password_hash: hash }, req.session), req.session.remember);
    res.json({ message: 'Contraseña actualizada correctamente.' });
  } catch (err) { next(err); }
};

// Actualizar perfil propio: nombre y foto de perfil
export const updateProfile = async (req, res, next) => {
  try {
    const full_name = cleanText(req.body.full_name, 255);
    if (!full_name) throw badRequest('El nombre no puede estar vacío.');

    const cur = (await pool.query('SELECT avatar_url FROM users WHERE id = $1', [req.user.id])).rows[0];
    let avatar_url = cur?.avatar_url ?? null;
    if (req.body.avatar_url !== undefined) avatar_url = await storeImage(req.body.avatar_url, 'avatars');

    const result = await pool.query(
      'UPDATE users SET full_name=$1, avatar_url=$2 WHERE id=$3 RETURNING id, full_name, username, role, status, avatar_url',
      [full_name, avatar_url, req.user.id]
    );
    if (cur?.avatar_url && cur.avatar_url !== avatar_url) await deleteStoredImage(cur.avatar_url);

    await logAudit(req.user.id, 'update_profile', 'user', req.user.id, { full_name });
    res.json(result.rows[0]);
  } catch (err) { next(err); }
};

// Cambio de contraseña para admin SIN requerir contraseña actual
// Solo disponible para rol admin y únicamente para su propia cuenta
export const adminResetOwnPassword = async (req, res, next) => {
  try {
    if (req.user.role !== 'admin')
      return res.status(403).json({ error: 'Solo los administradores pueden usar esta función.' });

    const { newPassword, confirmPassword } = req.body;
    if (!newPassword || !confirmPassword)
      return res.status(400).json({ error: 'Todos los campos son requeridos.' });
    if (newPassword !== confirmPassword)
      return res.status(400).json({ error: 'Las contraseñas no coinciden.' });
    validatePassword(newPassword, { username: req.user.username, name: req.user.full_name });

    const hash = await bcrypt.hash(newPassword, 12);
    const user = (await pool.query('UPDATE users SET password_hash=$1 WHERE id=$2 RETURNING *', [hash, req.user.id])).rows[0];
    await logAudit(req.user.id, 'admin_reset_own_password', 'user', req.user.id, {});
    await revokeStaffSessions(req.user.id, { exceptId: req.session.sid, reason: 'cambio de contraseña' });
    setSessionCookie(res, 'staff', await renewStaffSession(user, req.session), req.session.remember);
    res.json({ message: 'Contraseña actualizada correctamente.' });
  } catch (err) { next(err); }
};

export const getMe = async (req, res, next) => {
  try {
    const result = await pool.query(
      'SELECT id, full_name, username, role, status, avatar_url, created_at, last_login FROM users WHERE id = $1',
      [req.user.id]
    );
    res.json(result.rows[0]);
  } catch (err) { next(err); }
};

// Renueva el token de una sesión activa (el navegador lo pide solo mientras se usa
// la app), así una sesión abierta no expira a media jornada.
export const refresh = async (req, res, next) => {
  try {
    const user = (await pool.query('SELECT * FROM users WHERE id = $1', [req.user.id])).rows[0];
    setSessionCookie(res, 'staff', await renewStaffSession(user, req.session), req.session.remember);
    res.json({
      user: { id: user.id, full_name: user.full_name, username: user.username, role: user.role, avatar_url: user.avatar_url || null },
    });
  } catch (err) { next(err); }
};

// Cerrar sesión: se cierra en el servidor y se borra la cookie
export const logout = async (req, res, next) => {
  try {
    if (req.session?.sid) await revokeStaffSessions(req.user.id, { id: req.session.sid, reason: 'cerró sesión' });
    clearSessionCookie(res, 'staff');
    res.json({ ok: true });
  } catch (err) { next(err); }
};

/**
 * Confirmar la contraseña antes de una acción delicada (middleware/requireConfirm.js).
 * Los errores cuentan para el bloqueo por intentos fallidos.
 */
export const confirmPassword = async (req, res, next) => {
  try {
    const password = req.body?.password;
    if (!password) return res.status(400).json({ error: 'Escribe tu contraseña.' });
    const local = isLocalRequest(req);
    const guardKey = `staff:${req.user.username}`;
    const mins = local ? 0 : lockedMinutes(guardKey);
    if (mins) return res.status(429).json({ error: lockedMessage(mins) });
    const user = (await pool.query('SELECT * FROM users WHERE id = $1', [req.user.id])).rows[0];
    if (!user || !(await bcrypt.compare(String(password), user.password_hash))) {
      if (!local && registerFailure(guardKey)) {
        await logAudit(user?.id || null, 'login_locked', 'user', user?.id || null,
          { username: req.user.username, ip: String(req.ip || '').replace(/^::ffff:/, ''), during: 'confirm' });
        await logSecurityEvent(req, {
          type: 'fuerza_bruta', severity: 'alta', userId: req.user.id,
          detail: `Se bloqueó 15 min la cuenta «${req.user.username}»: ${MAX_FAILS} contraseñas incorrectas al confirmar una acción delicada, con la sesión abierta`,
        });
      }
      if (!local) await failDelay(guardKey);
      return res.status(400).json({ error: 'Contraseña incorrecta.' }); // 400: no cierra la sesión
    }
    clearFailures(guardKey);
    res.json({ confirm_token: signConfirmToken(user, req.session?.dev), expires_in: 300 });
  } catch (err) { next(err); }
};
