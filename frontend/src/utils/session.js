// Sesiones y cuentas recordadas.
//
// • Hay DOS sesiones independientes: la del personal (/…) y la de estudiantes
//   (/student/…). Abrir el portal de estudiantes ya no cierra la sesión del
//   personal ni al revés.
// • "Recordarme" marcado → el token se guarda en localStorage: sigue abierto al
//   cerrar la pestaña o el navegador (30 días, renovándose al usar la app).
//   Sin marcar → sessionStorage: se cierra al cerrar la pestaña.
// • Cuentas recordadas: solo nombre, usuario/número de control y foto, para
//   elegirlas rápido en el login. NUNCA se guardan contraseñas.

const TOKEN_KEY = (area) => `lab.session.${area}`;
const ACCOUNTS_KEY = 'lab.accounts';
const MAX_ACCOUNTS = 5;

export const AREAS = ['staff', 'student'];

/** Área según la ruta actual del navegador */
export const areaFromPath = (pathname = window.location.pathname) =>
  pathname.startsWith('/student') ? 'student' : 'staff';

const safe = (fn, fallback = null) => { try { return fn(); } catch { return fallback; } };

/** Contenido del JWT (sin verificar: solo para saber cuándo vence) */
export function decodeToken(token) {
  return safe(() => {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(decodeURIComponent(escape(atob(part))));
  });
}

const isExpired = (token) => {
  const p = decodeToken(token);
  return !p?.exp || p.exp * 1000 <= Date.now() + 5000;
};

export function getToken(area) {
  const key = TOKEN_KEY(area);
  const token = safe(() => sessionStorage.getItem(key)) || safe(() => localStorage.getItem(key));
  if (token && isExpired(token)) { clearToken(area); return null; }
  return token;
}

/** ¿La sesión de esta área quedó guardada para cuando se cierre el navegador? */
export const isRemembered = (area) => !!safe(() => localStorage.getItem(TOKEN_KEY(area)));

export function saveToken(area, token, remember) {
  const key = TOKEN_KEY(area);
  safe(() => sessionStorage.removeItem(key));
  safe(() => localStorage.removeItem(key));
  safe(() => (remember ? localStorage : sessionStorage).setItem(key, token));
}

export function clearToken(area) {
  const key = TOKEN_KEY(area);
  safe(() => sessionStorage.removeItem(key));
  safe(() => localStorage.removeItem(key));
}

/** Reemplaza el token conservando dónde estaba guardado (renovación / cambio de contraseña) */
export const replaceToken = (area, token) => saveToken(area, token, isRemembered(area));

/** ¿Conviene renovar? Cuando ya pasó la mitad de su vida (o falta menos de 1 h). */
export function shouldRefresh(token) {
  const p = decodeToken(token);
  if (!p?.exp || !p?.iat) return false;
  const life = (p.exp - p.iat) * 1000;
  const left = p.exp * 1000 - Date.now();
  return left < life / 2 || left < 3600_000;
}

// Antes había un solo token ('token' + 'userRole'); se pasa al formato nuevo.
export function migrateLegacySession() {
  const old = safe(() => localStorage.getItem('token'));
  if (!old) return;
  const role = safe(() => localStorage.getItem('userRole'));
  if (!isExpired(old)) saveToken(role === 'student' ? 'student' : 'staff', old, true);
  safe(() => localStorage.removeItem('token'));
  safe(() => localStorage.removeItem('userRole'));
}

// ── Cuentas recordadas ──────────────────────────────────────────────
// "Cuentas en este equipo": solo se recuerdan las del personal que marcó
// "Mantener la sesión iniciada" (su equipo es suyo). Las de estudiantes nunca:
// en una computadora compartida del laboratorio, el siguiente alumno vería
// nombres y números de control de los demás.
const canRememberArea = (area) => area !== 'student';

export function listAccounts(area) {
  if (!canRememberArea(area)) {
    purgeArea(area);
    return [];
  }
  const all = safe(() => JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '[]'), []);
  return (Array.isArray(all) ? all : [])
    .filter((a) => a && a.area === area && a.login)
    .sort((a, b) => (b.last || 0) - (a.last || 0));
}

function purgeArea(area) {
  const all = safe(() => JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '[]'), []);
  if (!Array.isArray(all) || !all.some((a) => a?.area === area)) return;
  safe(() => localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(all.filter((a) => a?.area !== area))));
}

/**
 * remember = true  → se agrega o actualiza en la lista
 * remember = false → se quita de la lista (entró sin "Mantener la sesión")
 * remember = undefined → solo se actualiza (nombre, foto) si ya estaba
 */
export function rememberAccount(area, user, remember) {
  const login = area === 'student' ? user.control_number : user.username;
  if (!login) return;
  if (!canRememberArea(area) || remember === false) {
    if (canRememberArea(area)) forgetAccount(area, login); else purgeArea(area);
    return;
  }
  const all = safe(() => JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '[]'), []);
  if (remember === undefined && !all.some((a) => a.area === area && a.login === login)) return;
  const others = all.filter((a) => !(a.area === area && a.login === login));
  const entry = {
    area, login,
    full_name: user.full_name || '',
    avatar_url: user.avatar_url || null,
    last: Date.now(),
  };
  const sameArea = [entry, ...others.filter((a) => a.area === area)].slice(0, MAX_ACCOUNTS);
  const rest = others.filter((a) => a.area !== area);
  safe(() => localStorage.setItem(ACCOUNTS_KEY, JSON.stringify([...sameArea, ...rest])));
}

export function forgetAccount(area, login) {
  const all = safe(() => JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '[]'), []);
  safe(() => localStorage.setItem(ACCOUNTS_KEY,
    JSON.stringify(all.filter((a) => !(a.area === area && a.login === login)))));
}

/** Para escuchar cambios hechos en otra pestaña */
export const isSessionStorageKey = (key) => typeof key === 'string' && key.startsWith('lab.session.');

/** Iniciales para el avatar */
export const initialsOf = (name) =>
  String(name || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || '?';

// Última elección de la casilla "Recordarme" (por área; por defecto marcada)
export const getRememberChoice = (area) => safe(() => localStorage.getItem(`lab.remember.${area}`)) !== '0';
export const setRememberChoice = (area, value) => safe(() => localStorage.setItem(`lab.remember.${area}`, value ? '1' : '0'));
