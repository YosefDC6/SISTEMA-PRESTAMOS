// Equipos autorizados del personal.
//
// Cada navegador del personal recibe una "llave de equipo" (cookie httpOnly,
// el JavaScript de la página no puede leerla). Para entrar al panel no basta
// la contraseña: el equipo tiene que estar aprobado por un administrador.
// Así, aunque un alumno consiga una contraseña, desde su celular no entra.
//
// • La computadora donde corre el servidor siempre puede entrar (por localhost,
//   por prestamos.local o por su propia IP): desde ahí se aprueban los demás.
// • Mientras no haya ningún equipo aprobado, el primer administrador que entra
//   aprueba el suyo (para que la actualización no deje a nadie fuera).
// • STAFF_DEVICES=off en backend/.env apaga todo esto.
import os from 'os';
import crypto from 'crypto';

export const DEVICE_COOKIE = 'lab_dev';
const MAX_AGE_S = 400 * 24 * 3600; // lo máximo que guardan los navegadores

export const devicesEnabled = () =>
  !['off', 'false', '0', 'no'].includes(String(process.env.STAFF_DEVICES ?? 'on').trim().toLowerCase());

export const hashSecret = (secret) => crypto.createHash('sha256').update(String(secret)).digest('hex');
export const newSecret = () => crypto.randomBytes(32).toString('base64url');

/** Lee la llave de equipo de la cookie (o null). */
export function readDeviceSecret(req) {
  const raw = req.headers?.cookie;
  if (!raw) return null;
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() === DEVICE_COOKIE) {
      const v = decodeURIComponent(part.slice(i + 1).trim());
      return /^[A-Za-z0-9_-]{20,100}$/.test(v) ? v : null;
    }
  }
  return null;
}

export function setDeviceCookie(res, secret) {
  res.append('Set-Cookie',
    `${DEVICE_COOKIE}=${secret}; Max-Age=${MAX_AGE_S}; Path=/api; HttpOnly; SameSite=Strict${res.req?.secure ? '; Secure' : ''}`);
}

// IPs de esta computadora (cambian si cambia la red: se releen cada 30 s)
let ownIps = { at: 0, set: new Set() };
function serverIps() {
  if (Date.now() - ownIps.at > 30_000) {
    const set = new Set();
    for (const list of Object.values(os.networkInterfaces())) {
      for (const i of list || []) set.add(i.address.toLowerCase());
    }
    ownIps = { at: Date.now(), set };
  }
  return ownIps.set;
}

/**
 * ¿La petición viene de esta misma computadora? (req.ip ya respeta TRUST_PROXY)
 * También cuenta si entró por prestamos.local o por su IP de la red: el origen es
 * una IP propia del servidor, y nadie más puede abrir una conexión con ella.
 */
export function isLocalRequest(req) {
  const ip = String(req.ip || req.socket?.remoteAddress || '').toLowerCase().replace(/^::ffff:/, '');
  return ip === '127.0.0.1' || ip === '::1' || serverIps().has(ip);
}

/** Nombre legible del equipo a partir del navegador: "Chrome en Android". */
export function deviceNameFromUA(ua = '') {
  const s = String(ua);
  const browser = /Edg\//.test(s) ? 'Edge' : /OPR\/|Opera/.test(s) ? 'Opera'
    : /Firefox\//.test(s) ? 'Firefox' : /SamsungBrowser/.test(s) ? 'Samsung Internet'
      : /Chrome\//.test(s) ? 'Chrome' : /Safari\//.test(s) ? 'Safari' : 'Navegador';
  const os = /Android/.test(s) ? 'Android' : /iPhone|iPad|iPod/.test(s) ? 'iPhone/iPad'
    : /Windows/.test(s) ? 'Windows' : /Mac OS X|Macintosh/.test(s) ? 'Mac'
      : /CrOS/.test(s) ? 'ChromeOS' : /Linux/.test(s) ? 'Linux' : 'equipo desconocido';
  return `${browser} en ${os}`;
}

/**
 * "Huella" sencilla del navegador para atar la sesión a él: navegador + familia
 * de sistema. Si alguien copia la sesión (por ejemplo, la captura en un Wi-Fi
 * compartido) y la usa desde otro navegador, se rechaza.
 * Se agrupan sistemas que el mismo navegador puede "fingir": Android/Linux/ChromeOS
 * (versión de escritorio en Chrome) e iPhone/iPad/Mac (iPad en modo escritorio).
 * Las actualizaciones del navegador no la cambian.
 */
export function browserTag(ua = '') {
  const [browser, os = ''] = deviceNameFromUA(ua).split(' en ');
  const family = /Android|Linux|ChromeOS/.test(os) ? 'android-linux'
    : /iPhone|Mac/.test(os) ? 'apple' : os.toLowerCase();
  return `${browser.toLowerCase()}|${family}`;
}

// ── ¿El navegador "cambió" pero es la misma persona? ─────────────────
// Igual que en Kozmok (compararNavegador): las actualizaciones no cuentan
// (browserTag ignora la versión) y el modo celular de las herramientas de
// desarrollador (F12) de la misma computadora tampoco. Además se acepta el
// camino de regreso: sesión abierta en modo celular y luego en vista normal.
const CHROMIUM = ['chrome', 'edge', 'opera'];
const isMobileUA = (ua = '') => /Android|iPhone|iPad|iPod|Mobile/.test(ua);
const isDesktopChromiumUA = (ua = '') => /Chrome\//.test(ua) && !isMobileUA(ua) && /Windows|Macintosh|X11|CrOS/.test(ua);

/**
 * tag = browserTag con que se abrió la sesión, ua = navegador de esta petición.
 * → 'emulacion' si parece el modo celular de F12 (la IP se revisa aparte), o null.
 */
export function devtoolsLike(tag = '', ua = '') {
  const [browser, family] = String(tag).split('|');
  const wasDesktopChromium = CHROMIUM.includes(browser) && ['windows', 'apple', 'android-linux', 'chromeos'].includes(family);
  const wasMobile = ['apple', 'android-linux'].includes(family);
  if (wasDesktopChromium && isMobileUA(ua)) return 'emulacion';          // computadora → "celular"
  if (wasMobile && isDesktopChromiumUA(ua)) return 'emulacion';         // "celular" → computadora
  return null;
}
