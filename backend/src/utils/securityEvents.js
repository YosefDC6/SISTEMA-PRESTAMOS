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
  sesion_inactiva: 'Sesión cerrada por inactividad',
  equipo_no_autorizado: 'Equipo no autorizado',
};

// Veredicto de cada tipo (como en Kozmok): ¿es normal?, qué significa y qué hacer.
// Un evento puede traer el suyo en data.veredicto cuando el caso lo amerita.
export const VERDICTS = {
  inyeccion_sql: { normal: false,
    explicacion: 'Llegó texto con forma de ataque a la base de datos (inyección SQL). El sistema lo rechazó antes de tocar la base.',
    que_hacer: 'Si se repite desde la misma IP, ubica ese equipo. Una sola vez puede ser alguien que escribió símbolos raros por error.' },
  xss: { normal: false,
    explicacion: 'Alguien escribió código HTML o JavaScript en un formulario. Se rechazó: no llegó a guardarse ni a mostrarse.',
    que_hacer: 'Si se repite, revisa quién usaba ese equipo a esa hora.' },
  csrf: { normal: false,
    explicacion: 'Llegó una petición para cambiar datos desde otra página, no desde el sistema. Se rechazó.',
    que_hacer: 'A veces pasa con una pestaña vieja abierta con otra dirección (por ejemplo la IP en lugar de prestamos.local). Si no, alguien intentó usar la sesión de otro desde una página falsa.' },
  fuerza_bruta: { normal: false,
    explicacion: 'Muchas contraseñas incorrectas seguidas: la cuenta (o la IP) quedó bloqueada 15 minutos.',
    que_hacer: 'Si la persona dice que olvidó su contraseña, ayúdala a cambiarla. Si nadie lo reconoce, alguien está probando contraseñas.' },
  limite_peticiones: { normal: false,
    explicacion: 'Un equipo hizo demasiadas peticiones en poco tiempo y se frenó un rato.',
    que_hacer: 'Recargar muchas veces lo provoca. Si es constante desde la misma IP, puede ser un programa.' },
  token_invalido: { normal: false,
    explicacion: 'Llegó una sesión con firma falsa o alterada; se rechazó.',
    que_hacer: 'Es normal justo después de cambiar JWT_SECRET en el .env (las sesiones viejas dejan de servir). Si no, alguien intentó fabricar una sesión.' },
  sesion_robada: { normal: false,
    explicacion: 'Una sesión llegó desde un navegador distinto al que la abrió y no es una actualización ni la vista de celular de la misma computadora. Se cerró esa sesión.',
    que_hacer: 'Si la persona no lo reconoce, que cambie su contraseña.' },
  sesion_emulacion: { normal: true,
    explicacion: 'La misma computadora, en la misma red, de pronto dice ser un celular (o al revés): es la vista de celular de las herramientas de desarrollador (F12). La sesión sigue.',
    que_hacer: 'Nada, si alguien estaba probando la vista de celular.' },
  sesion_inactiva: { normal: true,
    explicacion: 'La sesión se cerró sola por tiempo sin usarse.',
    que_hacer: 'Nada: es lo esperado en computadoras compartidas.' },
  equipo_no_autorizado: { normal: false,
    explicacion: 'Alguien intentó entrar al panel desde un equipo que no está aprobado.',
    que_hacer: 'Si es un equipo nuevo del personal, apruébalo en Usuarios → Equipos del personal. Si no lo reconoces, déjalo bloqueado.' },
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
        JSON.stringify({ red: ip ? networkOf(ip) : null, navegador: req ? deviceNameFromUA(req.headers?.['user-agent']) : null,
          ...(data || {}), veredicto: { ...(VERDICTS[type] || {}), ...(data?.veredicto || {}) } }).slice(0, 8000)]);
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
