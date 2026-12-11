// Utilidades HTTP y de validación compartidas por los controladores.

/**
 * Error con código de estado HTTP. El errorHandler lo convierte en
 * { error: message } con el status indicado, sin depender de comparar textos.
 */
export class HttpError extends Error {
  /** extra: datos que se agregan a la respuesta (p. ej. { code: 'CONFIRM_REQUIRED' }) */
  constructor(status, message, extra = null) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export const badRequest = (msg) => new HttpError(400, msg);
export const notFound = (msg) => new HttpError(404, msg);
export const forbidden = (msg) => new HttpError(403, msg);

/** Convierte a entero > 0 o regresa null. */
export function toPositiveInt(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** Convierte a entero >= 0 o regresa null. */
export function toNonNegativeInt(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

/** Recorta un texto; regresa null si queda vacío. */
export function cleanText(value, maxLen = 1000) {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  if (!s) return null;
  return s.slice(0, maxLen);
}

export const CLASSROOMS = ['A', 'B', 'C', 'other'];

/** Valida aula y descripción. Lanza HttpError 400 si no son válidas. */
export function validateClassroom(classroom, description) {
  if (!classroom) throw badRequest('El aula es requerida.');
  if (!CLASSROOMS.includes(classroom)) throw badRequest('Aula inválida.');
  const desc = cleanText(description, 255);
  if (classroom === 'other' && !desc) throw badRequest('Describe el aula cuando seleccionas "Otro".');
  return classroom === 'other' ? desc : desc;
}

/**
 * Valida la lista de artículos [{ item_id, quantity }].
 * Regresa una lista normalizada sin duplicados.
 */
export function parseItemList(items) {
  if (!Array.isArray(items) || items.length === 0)
    throw badRequest('Debes agregar al menos un artículo.');
  if (items.length > 100) throw badRequest('Demasiados artículos en una sola solicitud.');

  const seen = new Set();
  return items.map((it) => {
    const item_id = toPositiveInt(it?.item_id);
    const quantity = toPositiveInt(it?.quantity);
    if (!item_id) throw badRequest('Artículo inválido.');
    if (!quantity) throw badRequest('Las cantidades deben ser números enteros mayores a 0.');
    if (seen.has(item_id)) throw badRequest('No se permiten artículos duplicados en la lista.');
    seen.add(item_id);
    return { item_id, quantity };
  });
}

/**
 * Lee una fecha opcional. Regresa Date válida, null si no viene,
 * o lanza HttpError si el formato es inválido.
 */
export function parseOptionalDate(value, fieldLabel = 'La fecha') {
  if (value === null || value === undefined || value === '') return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw badRequest(`${fieldLabel} no es válida.`);
  return d;
}

/**
 * Fecha límite de un préstamo: no puede quedar en el pasado (se deja un margen
 * de 2 minutos por diferencias de reloj). La fecha real del préstamo siempre la
 * pone el servidor (created_at / registered_at), nunca el navegador.
 */
export function parseDueDate(value) {
  const d = parseOptionalDate(value, 'La fecha límite');
  if (d && d.getTime() < Date.now() - 2 * 60 * 1000)
    throw badRequest('La fecha límite ya pasó: elige una fecha y hora a partir de ahora.');
  return d;
}

/**
 * Paginación opcional: si no se envía `limit`, regresa null y el endpoint
 * conserva el comportamiento anterior (todas las filas).
 */
export function parsePagination(query, maxLimit = 200) {
  const limit = toPositiveInt(query.limit);
  if (!limit) return null;
  const offset = toNonNegativeInt(query.offset) ?? 0;
  return { limit: Math.min(limit, maxLimit), offset };
}

/** Valida una contraseña nueva. */
// Contraseñas muy usadas (se rechazan aunque cumplan las reglas)
const COMMON_PASSWORDS = new Set([
  '12345678', '123456789', '1234567890', 'password', 'password1', 'contraseña', 'contrasena', 'qwerty123',
  'qwertyuiop', '11111111', '00000000', 'abc12345', 'abcd1234', 'iloveyou', 'admin123', 'administrador',
  'password123', 'passw0rd', 'p@ssw0rd', 'p@ssword1', 'welcome1', 'bienvenido', 'superman', 'letmein1',
  'qwerty12', 'asdfghjk', 'zxcvbnm1', 'admin1234', 'laboratorio', 'laboratorio1', 'redes123', 'prestamos1',
]);

/**
 * Política de contraseñas (la misma de Kozmok): 8+ caracteres, mayúscula,
 * minúscula, número y símbolo; no de las más usadas ni con el usuario o el
 * nombre. Devuelve el mensaje del problema o null. Solo aplica a contraseñas
 * nuevas: las que ya existen siguen funcionando.
 */
export function passwordProblem(pwd, { username = '', name = '' } = {}) {
  const p = typeof pwd === 'string' ? pwd : '';
  if (p.length < 8) return 'La contraseña debe tener al menos 8 caracteres.';
  if (Buffer.byteLength(p) > 72) return 'La contraseña es demasiado larga (máximo 72 caracteres).';
  if (!/[a-zñ]/.test(p) || !/[A-ZÑ]/.test(p)) return 'La contraseña debe combinar mayúsculas y minúsculas.';
  if (!/\d/.test(p)) return 'La contraseña debe incluir al menos un número.';
  if (!/[^A-Za-zÑñ0-9]/.test(p)) return 'La contraseña debe incluir al menos un símbolo (por ejemplo # ! $ %).';
  const low = p.toLowerCase();
  if (COMMON_PASSWORDS.has(low)) return 'Esa contraseña es de las más usadas; elige otra.';
  const user = String(username || '').trim().toLowerCase();
  if (user.length >= 4 && low.includes(user)) return 'La contraseña no debe contener tu usuario o número de control.';
  const first = String(name || '').trim().split(/\s+/)[0].toLowerCase();
  if (first.length >= 4 && low.includes(first)) return 'La contraseña no debe contener tu nombre.';
  return null;
}

export function validatePassword(pwd, context = {}) {
  const problem = passwordProblem(pwd, context);
  if (problem) throw badRequest(problem);
}

/** ¿Parece un nombre de persona? (con letras y sin números: no es un número de control) */
export const isPersonName = (v) => /\p{L}{2,}/u.test(String(v || '')) && !/\d/.test(String(v));
