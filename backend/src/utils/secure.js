// HTTPS para el personal dentro del laboratorio (ver utils/certs.js).
//
// • APAGADO por defecto (HTTPS=no): dentro del laboratorio no se nota nada.
//   Cuando el sistema sea público, lo normal es que el hosting o un proxy den
//   el https con un certificado real (nadie instala nada); ahí no hace falta esto.
// • HTTPS=si abre https en HTTPS_PORT (3443) con el certificado del laboratorio. No se usa el 443
//   a propósito: si el celular de un alumno intenta https solo, el 443 cerrado
//   lo regresa a http al instante en vez de mostrarle una advertencia.
// • STAFF_HTTPS=obligatorio (por defecto): el panel del personal solo funciona
//   por https, salvo en la computadora del servidor. opcional = se permite http.
// • Los alumnos pueden seguir entrando por http (no hay que instalarles nada).
import { HttpError } from './http.js';
import { isLocalRequest } from './devices.js';

const off = (v) => ['no', '0', 'false', 'off', 'apagado'].includes(String(v ?? '').trim().toLowerCase());

export const HTTPS_WANTED = !off(process.env.HTTPS ?? 'no');
export const HTTPS_PORT = Number(process.env.HTTPS_PORT) || 3443;
const STAFF_REQUIRED = String(process.env.STAFF_HTTPS ?? 'obligatorio').trim().toLowerCase() !== 'opcional';

let active = false;
let caFingerprint = null;
let caPem = null;

export function setHttpsActive({ ca, fingerprint }) {
  active = true;
  caPem = ca;
  caFingerprint = fingerprint;
}

export const httpsActive = () => active;
export const labCaPem = () => caPem;

/** Dirección https equivalente a la que está usando el navegador. */
export function httpsUrlFor(req, pathname = '/login') {
  const host = String(req.hostname || 'localhost').replace(/^\[|\]$/g, '');
  return `https://${host.includes(':') ? `[${host}]` : host}:${HTTPS_PORT}${pathname}`;
}

export function secureInfo(req) {
  return {
    active,
    required: active && STAFF_REQUIRED,
    secure: !!req.secure,
    local: isLocalRequest(req),
    port: HTTPS_PORT,
    url: active ? httpsUrlFor(req) : null,
    fingerprint: caFingerprint,
    // Minutos sin usar el panel antes de cerrar la sesión del personal (0 = nunca)
    idle_minutes: Math.max(0, Number(process.env.STAFF_IDLE_MINUTES ?? 20) || 0),
  };
}

/** ¿Esta petición del personal tiene que pasar a https? */
export const staffNeedsHttps = (req) => active && STAFF_REQUIRED && !req.secure && !isLocalRequest(req);

export const httpsRequiredError = (req) => new HttpError(403,
  'Por seguridad, el panel del personal solo se abre con conexión segura (https). Entra por la dirección segura.',
  { code: 'HTTPS_REQUIRED', https_url: httpsUrlFor(req) });
