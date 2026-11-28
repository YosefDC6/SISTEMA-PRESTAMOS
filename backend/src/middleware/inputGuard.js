// Defensas de entrada (las mismas de Kozmok, seguridad.js):
//
//  • INYECCIÓN SQL: la defensa real es que TODAS las consultas usan parámetros
//    ($1, $2…) y el dato nunca se pega al SQL. Esto además detecta el intento,
//    lo bloquea y lo deja en la bitácora de seguridad (defensa en profundidad).
//  • XSS: a todo texto que entra (menos contraseñas e imágenes) se le quitan las
//    etiquetas HTML; si traía código, se registra.
//  • CSRF: las peticiones que cambian datos deben venir de esta misma página.
//
// INPUT_SQL_FILTER=registrar: solo deja constancia, no bloquea.
import { logSecurityEvent } from '../utils/securityEvents.js';
import { PUBLIC } from '../utils/publicUrl.js';

const SQL_MODE = process.env.INPUT_SQL_FILTER === 'registrar' ? 'registrar' : 'bloquear';
const cut = (v, n) => String(v ?? '').slice(0, n);

export const SQL_PATTERNS = [
  { re: /'\s*(or|and)\s+['"]?[\w-]+['"]?\s*(=|<>|!=|like|>|<)\s*['"]?[\w-]+/i, name: "tautología (' OR '1'='1)" },
  { re: /\b(or|and)\s+\d+\s*(=|<>|>|<)\s*\d+\b/i, name: 'tautología numérica (OR 1=1)' },
  { re: /\bunion\b[\s\S]{0,40}\bselect\b/i, name: 'UNION SELECT' },
  { re: /;\s*(drop|delete|insert|update|alter|truncate|create|grant|revoke|copy)\b/i, name: 'consulta apilada (; DROP ...)' },
  { re: /'\s*(--|#|\/\*)/, name: 'comentario para cortar la consulta' },
  { re: /\b(pg_sleep|sleep|benchmark|waitfor\s+delay)\s*\(/i, name: 'inyección a ciegas por tiempo' },
  { re: /\b(information_schema|pg_catalog|pg_shadow|pg_user|pg_tables)\b/i, name: 'lectura del catálogo de la base' },
  { re: /\bselect\b[\s\S]{1,80}\bfrom\b[\s\S]{0,40}\b(users|students|staff_devices|student_sessions|pg_)/i, name: 'SELECT a tablas internas' },
  { re: /\b(xp_cmdshell|exec\s*\(|execute\s+immediate)\b/i, name: 'ejecución de comandos' },
];
export const detectSQL = (value) => SQL_PATTERNS.find((p) => p.re.test(value))?.name || null;

// Imágenes en base64: no se revisan (son largas y no son texto)
const IMAGE_FIELDS = /image|photo|avatar|foto|signature|firma/i;
// Campos que no se limpian de HTML: contraseñas, tokens e imágenes
const SKIP_FIELDS = /pass|contrase|token|secret|image|photo|avatar|foto|signature|firma/i;
const XSS_PATTERN = /<\s*\/?\s*(script|img|svg|iframe|object|embed|style|link|meta|body|a|input|form|video|audio|details|math)\b|on[a-z]+\s*=|javascript\s*:|data\s*:\s*text\/html/i;

/** Quita etiquetas HTML y los signos < > ` (React ya escapa al mostrar; esto es por si acaso). */
export const cleanText = (t) => t.replace(/<[^>]*>/g, '').replace(/[<>`]/g, '').replace(/javascript\s*:/gi, '');

function walk(obj, fn, path = '', depth = 0) {
  if (obj == null || depth > 6) return;
  if (typeof obj === 'string') { fn(obj, path); return; }
  if (Array.isArray(obj)) { obj.forEach((v, i) => walk(v, fn, `${path}[${i}]`, depth + 1)); return; }
  if (typeof obj === 'object') for (const k of Object.keys(obj)) walk(obj[k], fn, path ? `${path}.${k}` : k, depth + 1);
}

/** Inyección SQL: bloquea (o solo registra) y deja constancia. */
export function sqlInjectionFilter(req, res, next) {
  let hit = null;
  const check = (v, field) => {
    if (hit || IMAGE_FIELDS.test(field.split('.').pop())) return;
    const name = detectSQL(v);
    if (name) hit = { field, value: v, name };
  };
  try { check(decodeURIComponent(req.path), 'ruta'); } catch { check(req.path, 'ruta'); }
  walk(req.query, check, 'query');
  walk(req.body, check, 'body');
  if (!hit) return next();
  logSecurityEvent(req, {
    type: 'inyeccion_sql', severity: 'alta',
    detail: `${hit.name} en ${hit.field}: ${cut(hit.value, 200)}${SQL_MODE === 'registrar' ? ' (solo registrado)' : ' (bloqueado)'}`,
  });
  if (SQL_MODE === 'registrar') return next();
  return res.status(400).json({ error: 'Solicitud bloqueada: se detectó un intento de inyección SQL. El intento quedó registrado.' });
}

function cleanObject(obj, found, depth = 0) {
  if (obj == null || depth > 6) return obj;
  if (Array.isArray(obj)) {
    return obj.map((v) => {
      if (typeof v !== 'string') return cleanObject(v, found, depth + 1);
      if (XSS_PATTERN.test(v)) found.push(v);
      return cleanText(v);
    });
  }
  if (typeof obj === 'object') {
    for (const k of Object.keys(obj)) {
      const v = obj[k];
      if (typeof v === 'string') {
        if (SKIP_FIELDS.test(k)) continue;
        if (XSS_PATTERN.test(v)) found.push(`${k}: ${v}`);
        obj[k] = cleanText(v);
      } else if (v && typeof v === 'object') obj[k] = cleanObject(v, found, depth + 1);
    }
  }
  return obj;
}

/** XSS: limpia lo que entra y registra si traía código. */
export function sanitizeInput(req, res, next) {
  const found = [];
  if (req.body && typeof req.body === 'object') cleanObject(req.body, found);
  if (req.query && typeof req.query === 'object') {
    // req.query puede ser de solo lectura: se limpia cada valor en su lugar
    for (const k of Object.keys(req.query)) {
      const v = req.query[k];
      if (typeof v === 'string' && !SKIP_FIELDS.test(k)) {
        if (XSS_PATTERN.test(v)) found.push(`${k}: ${v}`);
        try { req.query[k] = cleanText(v); } catch { /* solo lectura */ }
      }
    }
  }
  if (found.length) logSecurityEvent(req, { type: 'xss', severity: 'alta', detail: `Código HTML/JS neutralizado: ${cut(found[0], 300)}` });
  next();
}

/** CSRF: lo que cambia datos debe venir de esta misma página (Origin o Referer). */
export function checkOrigin(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin || req.headers.referer;
  if (!origin) return next(); // no es un navegador (curl, Postman, pruebas)
  let host = null;
  try { host = new URL(origin).host; } catch { host = null; }
  if (host && host === req.headers.host) return next();
  // Detrás de un proxy el Host puede ser el interno: se acepta la dirección pública
  if (PUBLIC && host === PUBLIC.host) return next();
  // En desarrollo, Vite (5173) llama a la API del 3001 en la misma computadora
  if (host && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(String(req.headers.host))) return next();
  logSecurityEvent(req, { type: 'csrf', severity: 'alta', detail: `Origen no permitido: ${cut(origin, 120)}` });
  return res.status(403).json({ error: 'Solicitud rechazada: viene de un sitio que no es el Sistema de Préstamos.' });
}
