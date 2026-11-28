// Dirección pública del sistema (cuando se publique en internet).
//
// Dentro del laboratorio no hace falta: se usa http://prestamos.local.
// Al publicarlo detrás de un hosting, proxy (nginx, Caddy) o túnel
// (Cloudflare Tunnel) que ya da https con un certificado real, basta con:
//   PUBLIC_URL=https://prestamos.midominio.mx
//   TRUST_PROXY=1          (para leer la IP real y saber que llegó por https)
// y el sistema solo:
//   • manda de http a https a quien entre por la dirección pública,
//   • activa HSTS y cookies "Secure" en esa dirección,
//   • acepta ese origen en CORS y en la revisión de CSRF,
//   • usa esa dirección en los QR y en los avisos,
//   • pide https al personal que entre desde internet.
// La red local sigue funcionando igual (http://prestamos.local).
function parse(raw) {
  const v = String(raw || '').trim().replace(/\/+$/, '');
  if (!v) return null;
  try {
    const u = new URL(v);
    if (!['http:', 'https:'].includes(u.protocol)) return null;
    return { url: `${u.protocol}//${u.host}`, origin: u.origin, host: u.host.toLowerCase(), hostname: u.hostname.toLowerCase(), https: u.protocol === 'https:' };
  } catch {
    console.error(`⚠️  PUBLIC_URL no es una dirección válida: ${v}`);
    return null;
  }
}

export const PUBLIC = parse(process.env.PUBLIC_URL);

/** ¿La petición llegó por la dirección pública? */
export const viaPublicHost = (req) => !!PUBLIC && String(req.hostname || '').toLowerCase() === PUBLIC.hostname;

/** IP de la red local o de esta computadora (no de internet). */
export const isPrivateIp = (ip) => /^(::ffff:)?(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)|^::1$|^f[cd]|^fe80:/i.test(String(ip || ''));
