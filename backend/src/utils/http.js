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
export function validatePassword(pwd) {
  if (!pwd || typeof pwd !== 'string' || pwd.length < 8)
    throw badRequest('La contraseña debe tener al menos 8 caracteres.');
  if (pwd.length > 128) throw badRequest('La contraseña es demasiado larga.');
}
