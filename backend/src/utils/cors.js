// Reglas de CORS.
// - Si CORS_ORIGINS está definido (lista separada por comas), solo esos orígenes.
// - Si no, se permiten localhost y direcciones de red privada (10.x, 172.16-31.x,
//   192.168.x), que es lo que necesita el laboratorio para entrar desde
//   celulares y otras computadoras de la red local.

export function parseOriginList(value) {
  return (value || '')
    .split(',')
    .map((s) => s.trim().replace(/\/$/, ''))
    .filter(Boolean);
}

export function isPrivateHost(hostname) {
  if (!hostname) return false;
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1') return true;
  if (hostname.endsWith('.local')) return true;
  const m = hostname.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if (a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

export function isAllowedOrigin(origin, allowList = []) {
  // Peticiones sin Origin (misma página, curl, proxy de Vite) se permiten.
  if (!origin) return true;
  const clean = origin.replace(/\/$/, '');
  if (allowList.length) return allowList.includes(clean);
  try {
    const { hostname, protocol } = new URL(clean);
    if (protocol !== 'http:' && protocol !== 'https:') return false;
    return isPrivateHost(hostname);
  } catch {
    return false;
  }
}
