import pool from '../../config/db.js';
import {
  devicesEnabled, readDeviceSecret, setDeviceCookie, isLocalRequest, hashSecret, newSecret, deviceNameFromUA,
} from '../../utils/devices.js';
import { logAudit } from '../../utils/auditHelper.js';
import { createNotifications } from '../notifications/notifications.service.js';

const ipOf = (req) => String(req.ip || '').replace(/^::ffff:/, '').slice(0, 64);

// Para no escribir en la BD en cada petición: última vez que se anotó cada equipo
const touched = new Map();
function touch(id, req, userId) {
  const now = Date.now();
  if (now - (touched.get(id) || 0) < 5 * 60 * 1000) return;
  touched.set(id, now);
  pool.query('UPDATE staff_devices SET last_seen_at = NOW(), last_ip = $2, last_user_id = $3 WHERE id = $1',
    [id, ipOf(req), userId]).catch(() => {});
}

/**
 * Al iniciar sesión (contraseña ya verificada): ¿este equipo puede entrar?
 * → { ok: true, dev } o { ok: false, code, error, device }
 */
export async function resolveLoginDevice(req, res, user) {
  if (!devicesEnabled()) return { ok: true, dev: null };
  if (isLocalRequest(req)) return { ok: true, dev: 'local' };

  const secret = readDeviceSecret(req);
  let d = secret
    ? (await pool.query('SELECT * FROM staff_devices WHERE secret_hash = $1', [hashSecret(secret)])).rows[0]
    : null;

  if (d?.status === 'approved') {
    touched.delete(d.id);
    touch(d.id, req, user.id);
    return { ok: true, dev: d.id };
  }
  if (d?.status === 'revoked') {
    return { ok: false, code: 'DEVICE_REVOKED', device: d.name,
      error: 'Un administrador bloqueó este equipo. Usa un equipo autorizado del laboratorio.' };
  }

  let created = false;
  if (!d) {
    // Equipo desconocido: se registra como pendiente y recibe su llave
    await pool.query("DELETE FROM staff_devices WHERE status = 'pending' AND created_at < NOW() - INTERVAL '7 days'");
    const s = newSecret();
    const ua = String(req.headers['user-agent'] || '').slice(0, 300);
    d = (await pool.query(
      `INSERT INTO staff_devices (secret_hash, name, user_agent, requested_by, last_user_id, last_ip, last_seen_at)
       VALUES ($1, $2, $3, $4, $4, $5, NOW()) RETURNING *`,
      [hashSecret(s), deviceNameFromUA(ua), ua, user.id, ipOf(req)]
    )).rows[0];
    setDeviceCookie(res, s);
    created = true;
  }

  // Primera vez con equipos autorizados: el primer admin aprueba el suyo
  const none = (await pool.query(
    "SELECT NOT EXISTS (SELECT 1 FROM staff_devices WHERE status = 'approved') AS none")).rows[0].none;
  if (none && user.role === 'admin') {
    await pool.query(
      "UPDATE staff_devices SET status = 'approved', approved_by = $2, approved_at = NOW() WHERE id = $1",
      [d.id, user.id]);
    await logAudit(user.id, 'device_approve', 'device', d.id, { name: d.name, auto: true });
    return { ok: true, dev: d.id };
  }

  if (created) {
    await logAudit(user.id, 'device_request', 'device', d.id, { name: d.name, ip: ipOf(req) });
    await createNotifications([{
      category: 'security', url: '/users?tab=devices',
      title: `${user.full_name} quiere entrar desde un equipo nuevo`,
      body: `${d.name} · IP ${ipOf(req)}. Si no fue esa persona, rechaza el equipo y cambia su contraseña.`,
    }]).catch(() => {});
  }
  return { ok: false, code: 'DEVICE_PENDING', device: d.name,
    error: 'Este equipo todavía no está autorizado. Pide a un administrador que lo apruebe en Usuarios → Equipos del personal y vuelve a entrar.' };
}

/**
 * En cada petición del personal: la sesión debe venir del equipo con que se
 * inició. Devuelve null si está bien, o el mensaje de error.
 */
export async function checkRequestDevice(req, decoded) {
  if (!devicesEnabled()) return null;
  const dev = decoded.dev;
  if (dev === 'local') return isLocalRequest(req) ? null : 'Esta sesión solo vale en la computadora del servidor.';
  if (!dev) return 'Vuelve a iniciar sesión: ahora se verifica el equipo.';
  const secret = readDeviceSecret(req);
  if (!secret) return 'Este equipo no está autorizado. Vuelve a iniciar sesión.';
  const d = (await pool.query('SELECT status, secret_hash FROM staff_devices WHERE id = $1', [dev])).rows[0];
  if (!d || d.status !== 'approved' || d.secret_hash !== hashSecret(secret))
    return 'Este equipo ya no está autorizado. Habla con un administrador.';
  touch(dev, req, decoded.id);
  return null;
}

/** Id del equipo de esta petición ('local', número o null). */
export async function currentDeviceId(req) {
  if (isLocalRequest(req)) return 'local';
  const secret = readDeviceSecret(req);
  if (!secret) return null;
  const r = await pool.query('SELECT id FROM staff_devices WHERE secret_hash = $1', [hashSecret(secret)]);
  return r.rows[0]?.id ?? null;
}
