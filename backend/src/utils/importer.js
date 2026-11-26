// Utilidades para importar inventario desde CSV/Excel.
// El navegador lee el archivo y manda filas ya mapeadas ({ _row, code, name,
// category_id, ... }); aquí se valida todo otra vez, porque nunca se confía
// en lo que llega del cliente.
import { badRequest, cleanText, toPositiveInt, toNonNegativeInt } from './http.js';

export const MAX_IMPORT_ROWS = 2000;

/** Lee { rows, mode } del cuerpo de la petición. */
export function readImportRequest(body) {
  const rows = body?.rows;
  if (!Array.isArray(rows) || rows.length === 0) throw badRequest('No hay filas para importar.');
  if (rows.length > MAX_IMPORT_ROWS) throw badRequest(`Máximo ${MAX_IMPORT_ROWS} filas por archivo. Divide el archivo en partes.`);
  const mode = body?.mode === 'update' ? 'update' : 'skip';
  return { rows, mode };
}

/** Ids de las categorías activas (las únicas que se pueden usar al importar). */
export async function activeCategoryIds(client) {
  const r = await client.query('SELECT id FROM categories WHERE active = TRUE');
  return new Set(r.rows.map((c) => c.id));
}

/** Número de fila para los mensajes (el que ve el usuario en su Excel). */
export const rowNumber = (r, i) => toPositiveInt(r?._row) || i + 2;

/** Normaliza para comparar: minúsculas, sin acentos ni espacios extra. */
export function normalize(value) {
  return String(value ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

/** "sí", "si", "x", "1", "true", "visible" → true; "no", "0", "oculto" → false; vacío → valor por defecto. */
export function parseYesNo(value, fallback = true) {
  if (value === true || value === false) return value;
  const v = normalize(value);
  if (!v) return fallback;
  if (['si', 's', 'yes', 'y', 'x', '1', 'true', 'verdadero', 'visible'].includes(v)) return true;
  if (['no', 'n', '0', 'false', 'falso', 'oculto'].includes(v)) return false;
  return fallback;
}

const CONDITIONS = {
  good: ['good', 'bueno', 'buena', 'bien', 'funcional', 'ok', 'nuevo', 'excelente'],
  fair: ['fair', 'regular', 'usado', 'desgastado'],
  damaged: ['damaged', 'danado', 'danada', 'malo', 'mala', 'descompuesto', 'falla', 'en reparacion', 'reparacion'],
  retired: ['retired', 'baja', 'de baja', 'fuera de servicio', 'obsoleto', 'perdido'],
};

/** Estado físico del equipo a partir de texto libre. null = no reconocido. */
export function parseCondition(value) {
  const v = normalize(value);
  if (!v) return 'good';
  for (const [key, words] of Object.entries(CONDITIONS)) if (words.includes(v)) return key;
  return null;
}

/** Fecha AAAA-MM-DD válida o null. Lanza error si viene algo que no es fecha. */
export function parseDateOnly(value) {
  const v = cleanText(value, 20);
  if (!v) return null;
  let m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) {
    const dmy = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); // DD/MM/AAAA
    if (dmy) m = [v, dmy[3], dmy[2], dmy[1]];
  }
  if (!m) throw badRequest('Fecha inválida (usa AAAA-MM-DD o DD/MM/AAAA).');
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3])
    throw badRequest('Fecha inválida.');
  return `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
}

/** ¿La celda trae un valor? (vacía = en modo actualizar se conserva lo que ya había) */
export const hasValue = (v) => v !== undefined && v !== null && String(v).trim() !== '';

/** Entero >= 0 o valor por defecto si viene vacío; error si no es número. */
export function parseQty(value, label, fallback = null) {
  if (value === null || value === undefined || String(value).trim() === '') {
    if (fallback === null) throw badRequest(`${label} es requerida.`);
    return fallback;
  }
  const n = toNonNegativeInt(String(value).trim());
  if (n === null) throw badRequest(`${label} debe ser un número entero mayor o igual a 0.`);
  return n;
}

/** Valida la categoría de una fila: debe existir y estar activa. */
export function checkCategory(value, activeIds, required = true) {
  if (value === null || value === undefined || value === '') {
    if (required) throw badRequest('La fila no tiene una categoría válida.');
    return null;
  }
  const id = toPositiveInt(value);
  if (!id || !activeIds.has(id)) throw badRequest('La categoría no existe o está desactivada.');
  return id;
}

/** Siguiente número para códigos tipo PREFIJO-001 (considera también los dados de baja). */
export async function nextCodeNumber(client, table, prefix) {
  const r = await client.query(
    `SELECT COALESCE(MAX((regexp_match(code, '^' || $1 || '-(\\d+)$'))[1]::bigint), 0) AS n FROM ${table}`,
    [prefix]
  );
  return Number(r.rows[0].n) + 1;
}

export const formatCode = (prefix, n) => `${prefix}-${String(n).padStart(3, '0')}`;
