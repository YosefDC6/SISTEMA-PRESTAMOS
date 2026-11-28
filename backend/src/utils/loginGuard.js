// Bloqueo temporal por cuenta tras varios intentos fallidos.
//
// El límite por IP (express-rate-limit) frena a un equipo; esto además frena a
// quien prueba contraseñas de UNA cuenta desde varios equipos. Se lleva en
// memoria y se copia a la base de datos (utils/loginGuardStore.js), así un
// reinicio del servidor no desbloquea la cuenta.
const WINDOW_MS = 15 * 60 * 1000;
export const MAX_FAILS = 8;
const LOCK_MS = 15 * 60 * 1000;

const state = new Map(); // key → { fails: [timestamps], lockedUntil }

const norm = (k) => String(k || '').trim().toLowerCase();

// Dónde se guarda una copia (la base de datos). Sin esto, solo memoria.
let store = null;
export function setGuardStore(s) { store = s; }

/** Carga bloqueos y fallos guardados (al arrancar). */
export function restoreGuard(entries, now = Date.now()) {
  for (const e of entries) {
    const fails = (e.fails || []).map(Number).filter((t) => now - t < WINDOW_MS);
    const lockedUntil = Number(e.lockedUntil) || 0;
    if (fails.length || lockedUntil > now) state.set(norm(e.key), { fails, lockedUntil });
  }
}

/** Minutos que faltan si la cuenta está bloqueada; 0 si no. */
export function lockedMinutes(key, now = Date.now()) {
  const s = state.get(norm(key));
  if (!s || !s.lockedUntil || s.lockedUntil <= now) return 0;
  return Math.ceil((s.lockedUntil - now) / 60000);
}

/** Registra un intento fallido. Devuelve true si con este la cuenta quedó bloqueada. */
export function registerFailure(key, now = Date.now()) {
  const k = norm(key);
  const s = state.get(k) || { fails: [], lockedUntil: 0 };
  s.fails = s.fails.filter((t) => now - t < WINDOW_MS);
  s.fails.push(now);
  let justLocked = false;
  if (s.fails.length >= MAX_FAILS) {
    s.lockedUntil = now + LOCK_MS;
    s.fails = [];
    justLocked = true;
  }
  state.set(k, s);
  store?.save(k, s);
  // Limpieza para que el mapa no crezca sin fin
  if (state.size > 5000) {
    for (const [kk, v] of state) if (!v.fails.length && v.lockedUntil <= now) state.delete(kk);
  }
  return justLocked;
}

/** Fallos recientes de la cuenta (para el retraso progresivo). */
export function failCount(key, now = Date.now()) {
  const s = state.get(norm(key));
  return s ? s.fails.filter((t) => now - t < WINDOW_MS).length : 0;
}

/** Retraso progresivo: cada fallo seguido tarda un poco más en responder (máx. 2 s). */
export const failDelay = (key) => new Promise((r) => setTimeout(r, Math.min(failCount(key) * 250, 2000)));

export function clearFailures(key) {
  const k = norm(key);
  if (state.delete(k)) store?.remove(k);
}

export const lockedMessage = (min) =>
  `Cuenta bloqueada temporalmente por demasiados intentos fallidos. Intenta de nuevo en ${min} min.`;
