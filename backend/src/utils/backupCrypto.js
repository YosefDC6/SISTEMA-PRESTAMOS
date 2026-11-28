// Cifrado de las copias de seguridad.
//
// Formato del archivo (.sql.cifrado):
//   LABRESPALDO1\n
//   {"kdf":"scrypt","N":32768,"r":8,"p":1,"salt":"…","iv":"…"}\n
//   <datos cifrados con AES-256-GCM> <etiqueta de 16 bytes>
// La llave sale de la clave que escribe el admin (scrypt); sin esa clave el
// archivo no se puede leer ni modificar sin que se note.
import crypto from 'crypto';

export const MAGIC = 'LABRESPALDO1\n';
const PARAMS = { N: 32768, r: 8, p: 1 };
const MAXMEM = 128 * 1024 * 1024;

const deriveKey = (password, salt, { N, r, p } = PARAMS) =>
  crypto.scryptSync(String(password).normalize('NFC'), salt, 32, { N, r, p, maxmem: MAXMEM });

/** Devuelve { header, cipher }: escribe header y luego pasa el contenido por cipher; al final agrega cipher.getAuthTag(). */
export function createBackupCipher(password) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = deriveKey(password, salt);
  const header = Buffer.from(MAGIC + JSON.stringify({
    kdf: 'scrypt', ...PARAMS, salt: salt.toString('base64'), iv: iv.toString('base64'),
  }) + '\n');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(header);
  return { header, cipher };
}

/** Descifra el archivo completo. Lanza error si la clave es incorrecta o el archivo se alteró. */
export function decryptBackup(buf, password) {
  if (buf.subarray(0, MAGIC.length).toString() !== MAGIC) throw new Error('El archivo no es una copia cifrada del sistema.');
  const nl = buf.indexOf(0x0a, MAGIC.length);
  const header = buf.subarray(0, nl + 1);
  const meta = JSON.parse(buf.subarray(MAGIC.length, nl).toString());
  const key = deriveKey(password, Buffer.from(meta.salt, 'base64'), meta);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(meta.iv, 'base64'));
  decipher.setAAD(header);
  decipher.setAuthTag(buf.subarray(buf.length - 16));
  try {
    return Buffer.concat([decipher.update(buf.subarray(nl + 1, buf.length - 16)), decipher.final()]);
  } catch {
    throw new Error('Clave incorrecta o el archivo está dañado/alterado.');
  }
}
