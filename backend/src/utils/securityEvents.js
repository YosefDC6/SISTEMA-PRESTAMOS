// Bitácora de seguridad (como eventos_seguridad de Kozmok).
//
// Guarda intentos de inyección SQL, código HTML/JS, peticiones de otros
// sitios (CSRF), bloqueos por contraseñas, exceso de peticiones y tokens
// falsos. El admin los ve en Administración → Seguridad. Los de severidad
// alta además llegan a la campana (una vez cada 15 min por tipo e IP).
// Nunca rompe la petición si falla.
import pool from '../config/db.js';
import { createNotifications } from '../modules/notifications/notifications.service.js';
import { deviceNameFromUA } from './devices.js';

export const SEVERITIES = ['info', 'baja', 'media', 'alta'];

export const EVENT_LABELS = {
  inyeccion_sql: 'Intento de inyección SQL',
  xss: 'Código HTML/JS en un formulario',
  csrf: 'Petición desde otro sitio',
  fuerza_bruta: 'Cuenta bloqueada por contraseñas',
  limite_peticiones: 'Demasiadas peticiones',
  token_invalido: 'Sesión falsa o alterada',
  sesion_robada: 'Sesión copiada a otro equipo',
  sesion_emulacion: 'Vista de celular en la computadora',
  equipo_no_autorizado: 'Equipo no autorizado',
};

const cut = (v, n) => (v == null ? null : String(v).slice(0, n));
export const ipOf = (req) => {
  let ip = String(req?.ip || req?.socket?.remoteAddress || '');
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  return ip === '::1' ? '127.0.0.1' : ip;
};
export const networkOf = (ip) => (/^127\./.test(ip) ? 'esta computadora'
  : /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|fe80:|f[cd])/i.test(ip) ? 'red local' : 'internet');

// Para no llenar la bitácora ni la campana con lo mismo
const seen = new Map();
export function onceEvery(key, minutes = 15, now = Date.now()) {
  const last = seen.get(key);
  if (last && now - last < minutes * 60000) return false;
  seen.set(key, now);
  if (seen.size > 5000) for (const [k, t] of seen) if (now - t > 3600000) seen.delete(k);
  return true;
}

export async function logSecurityEvent(req, { type, severity = 'media', detail = '', userId = null, studentId = null, data = null }) {
  try {
    const ip = req ? ipOf(req) : null;
    await pool.query(
      `INSERT INTO security_events (type, severity, ip, user_agent, method, path, detail, user_id, student_id, data)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [type, SEVERITIES.includes(severity) ? severity : 'media', ip, cut(req?.headers?.['user-agent'], 300),
        cut(req?.method, 8), cut(req?.originalUrl || req?.url, 200), cut(detail, 500), userId, studentId,
        JSON.stringify({ red: ip ? networkOf(ip) : null, navegador: req ? deviceNameFromUA(req.headers?.['user-agent']) : null, ...(data || {}) }).slice(0, 8000)]);
    if (severity === 'alta' && onceEvery(`campana:${type}:${ip}`)) {
      await createNotifications([{
        category: 'security', url: '/security',
        title: `${EVENT_LABELS[type] || 'Alerta de seguridad'} desde ${ip || 'IP desconocida'}`,
        body: cut(detail, 300),
      }]);
    }
  } catch (err) {
    console.error('Bitácora de seguridad ->', err.message);
  }
}

/** Borra eventos de más de un año (al arrancar). */
export async function pruneSecurityEvents() {
  await pool.query("DELETE FROM security_events WHERE created_at < NOW() - INTERVAL '365 days'");
}
