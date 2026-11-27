// Guardado de imágenes en disco en lugar de base64 dentro de la base de datos.
// El frontend sigue enviando la imagen como data URL (no cambia nada para él);
// aquí se decodifica, se guarda en UPLOADS_DIR y en la BD solo queda la ruta.
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { badRequest } from './http.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const UPLOADS_DIR = process.env.UPLOADS_DIR
  ? path.resolve(process.env.UPLOADS_DIR)
  : path.resolve(__dirname, '../../uploads');

// Ruta pública bajo /api para que el proxy existente de Vite/servidor la alcance.
export const UPLOADS_URL = '/api/uploads';

const TYPES = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const MAX_BYTES = 600 * 1024; // ~500 KB de imagen + margen

// Firmas binarias para confirmar que el contenido es realmente una imagen
function looksLikeImage(buf, ext) {
  if (ext === 'png') return buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (ext === 'jpg') return buf[0] === 0xff && buf[1] === 0xd8;
  if (ext === 'gif') return buf.slice(0, 3).toString('ascii') === 'GIF';
  if (ext === 'webp') return buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP';
  return false;
}

export function isDataUrl(value) {
  return typeof value === 'string' && value.startsWith('data:');
}

export function isStoredUpload(value) {
  return typeof value === 'string' && value.startsWith(`${UPLOADS_URL}/`);
}

/**
 * Normaliza el valor de imagen que llega del cliente:
 *  - data URL → se guarda en disco y regresa la ruta pública
 *  - ruta propia (/api/uploads/...) → se conserva
 *  - vacío → null
 *  - cualquier otra cosa → error
 */
export async function storeImage(value, folder) {
  if (value === null || value === undefined || value === '') return null;
  if (isStoredUpload(value)) return value;
  if (!isDataUrl(value)) throw badRequest('Formato de imagen inválido.');

  const m = value.match(/^data:([a-z/+.-]+);base64,(.+)$/i);
  if (!m) throw badRequest('Formato de imagen inválido.');
  const ext = TYPES[m[1].toLowerCase()];
  if (!ext) throw badRequest('Tipo de imagen no permitido. Usa PNG, JPG, WEBP o GIF.');

  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > MAX_BYTES) throw badRequest('La imagen es demasiado grande. Máximo 500 KB.');
  if (!looksLikeImage(buf, ext)) throw badRequest('El archivo no es una imagen válida.');

  const dir = path.join(UPLOADS_DIR, folder);
  await fs.mkdir(dir, { recursive: true });
  const name = `${crypto.randomUUID()}.${ext}`;
  await fs.writeFile(path.join(dir, name), buf);
  return `${UPLOADS_URL}/${folder}/${name}`;
}

/** Borra un archivo propio si ya no se usa (ignora errores y rutas externas). */
export async function deleteStoredImage(value) {
  if (!isStoredUpload(value)) return;
  const rel = value.slice(UPLOADS_URL.length + 1);
  const full = path.resolve(UPLOADS_DIR, rel);
  if (!full.startsWith(UPLOADS_DIR + path.sep)) return; // evita salir de la carpeta
  await fs.unlink(full).catch(() => {});
}

// ── Fotos privadas (solicitudes firmadas) ──────────────────────────
// No se sirven como archivos públicos: solo por una ruta que pide sesión.
export const PRIVATE_DIR = process.env.PRIVATE_UPLOADS_DIR
  ? path.resolve(process.env.PRIVATE_UPLOADS_DIR)
  : path.resolve(__dirname, '../../private_uploads');

const PRIVATE_MAX_BYTES = 1200 * 1024;
const SAFE_NAME = /^[0-9a-f-]{36}\.(jpg|png|webp)$/;

/** Guarda una data URL (JPG/PNG/WEBP) en la carpeta privada; regresa el nombre del archivo. */
export async function storePrivateImage(value, folder) {
  const m = typeof value === 'string' && value.match(/^data:([a-z/+.-]+);base64,(.+)$/i);
  if (!m) throw badRequest('Formato de imagen inválido.');
  const ext = TYPES[m[1].toLowerCase()];
  if (!ext || ext === 'gif') throw badRequest('Tipo de imagen no permitido. Usa JPG, PNG o WEBP.');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > PRIVATE_MAX_BYTES) throw badRequest('La foto es demasiado grande (máximo 1.2 MB).');
  if (!looksLikeImage(buf, ext)) throw badRequest('El archivo no es una imagen válida.');
  const dir = path.join(PRIVATE_DIR, folder);
  await fs.mkdir(dir, { recursive: true });
  const name = `${crypto.randomUUID()}.${ext}`;
  await fs.writeFile(path.join(dir, name), buf);
  return name;
}

/** Ruta absoluta de una foto privada (null si el nombre no es válido). */
export function privateImagePath(folder, name) {
  if (typeof name !== 'string' || !SAFE_NAME.test(name)) return null;
  return path.join(PRIVATE_DIR, folder, name);
}

export async function deletePrivateImage(folder, name) {
  const p = privateImagePath(folder, name);
  if (p) await fs.unlink(p).catch(() => {});
}
