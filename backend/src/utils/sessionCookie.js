// La sesión viaja en una cookie que el JavaScript de la página no puede leer
// (HttpOnly), como en Kozmok. Así, aunque alguien lograra meter un script en
// la página, no podría llevarse la sesión. Antes el token vivía en
// localStorage/sessionStorage, al alcance de cualquier script.
//
// Una cookie por área: personal y alumnos pueden tener sesión a la vez en el
// mismo navegador. SameSite=Strict: otra página no puede usarla.
import jwt from 'jsonwebtoken';

export const COOKIE = { staff: 'lab_personal', student: 'lab_alumno' };

const isHttps = (req) => !!(req?.secure);

function readCookie(req, name) {
  const raw = req.headers?.cookie;
  if (!raw) return null;
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) {
      const v = decodeURIComponent(part.slice(i + 1).trim());
      return /^[A-Za-z0-9_.-]{20,2000}$/.test(v) ? v : null;
    }
  }
  return null;
}

/** Token de la petición: la cookie del área o, para scripts y pruebas, "Authorization: Bearer". */
export function tokenFrom(req, area) {
  const fromCookie = readCookie(req, COOKIE[area]);
  if (fromCookie) return fromCookie;
  const h = req.headers?.authorization;
  return h && h.startsWith('Bearer ') ? h.slice(7).trim() || null : null;
}

/**
 * Pone la sesión en la cookie. Con "mantener la sesión" la cookie dura lo que el
 * token; sin eso es de sesión del navegador (se borra al cerrarlo).
 */
// Agrega un Set-Cookie sin borrar los demás (si la respuesta no lo permite, no hace nada)
function addCookie(res, value) {
  if (typeof res?.append === 'function') res.append('Set-Cookie', value);
}

export function setSessionCookie(res, area, token, remember) {
  const exp = jwt.decode(token)?.exp;
  const maxAge = remember && exp ? Math.max(0, exp - Math.floor(Date.now() / 1000)) : null;
  addCookie(res, `${COOKIE[area]}=${token}; Path=/api; HttpOnly; SameSite=Strict`
    + `${maxAge !== null ? `; Max-Age=${maxAge}` : ''}${isHttps(res.req) ? '; Secure' : ''}`);
}

export function clearSessionCookie(res, area) {
  addCookie(res, `${COOKIE[area]}=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0${isHttps(res.req) ? '; Secure' : ''}`);
}

/** ¿Ya pasó la mitad de la vida del token? Entonces se renueva solo. */
export function shouldRenew(decoded) {
  if (!decoded?.exp || !decoded?.iat) return false;
  const now = Date.now() / 1000;
  const life = decoded.exp - decoded.iat;
  return now - decoded.iat > life / 2 || decoded.exp - now < 3600;
}

/**
 * Peticiones automáticas (revisar avisos, refrescar la lista): el navegador las
 * marca con X-Lab-Fondo cuando la persona lleva un rato sin tocar nada, y no
 * cuentan como actividad para el cierre por inactividad.
 */
export const isBackground = (req) => req.headers?.['x-lab-fondo'] === '1';
