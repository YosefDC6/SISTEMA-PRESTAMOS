// Sesiones y cuentas recordadas.
//
// • Hay DOS sesiones independientes: la del personal (/…) y la de estudiantes
//   (/student/…). Abrir el portal de estudiantes ya no cierra la sesión del
//   personal ni al revés.
// • La sesión va en una cookie HttpOnly que pone el servidor (el JavaScript de
//   la página no la puede leer). "Mantener la sesión" → la cookie dura 30 días
//   y se renueva al usar la app; sin marcar, se borra al cerrar el navegador.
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

// La sesión ya NO se guarda aquí: viaja en una cookie que el JavaScript no
// puede leer (la pone el servidor). Aquí solo queda una "marca" sin secretos
// para que las demás pestañas se enteren de que se inició o cerró sesión, y
// para recordar si se eligió "mantener la sesión".
export function markSession(area, remember) {
  safe(() => localStorage.setItem(TOKEN_KEY(area), JSON.stringify({ t: Date.now(), r: !!remember })));
}

export function clearSessionMark(area) {
  safe(() => sessionStorage.removeItem(TOKEN_KEY(area)));
  safe(() => localStorage.removeItem(TOKEN_KEY(area)));
}

/** ¿Se eligió "mantener la sesión" en este navegador? */
export const isRemembered = (area) => !!safe(() => JSON.parse(localStorage.getItem(TOKEN_KEY(area)) || '{}').r, false);

// Antes el token se guardaba en el navegador; se borra (ya no se usa).
export function migrateLegacySession() {
  safe(() => localStorage.removeItem('token'));
  safe(() => localStorage.removeItem('userRole'));
  for (const area of AREAS) {
    for (const store of [localStorage, sessionStorage]) {
      const v = safe(() => store.getItem(TOKEN_KEY(area)));
      if (v && !v.startsWith('{')) safe(() => store.removeItem(TOKEN_KEY(area)));   // era un token
    }
  }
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
