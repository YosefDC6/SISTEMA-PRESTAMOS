// Bloqueo temporal por cuenta tras varios intentos fallidos.
//
// El límite por IP (express-rate-limit) frena a un equipo; esto además frena a
// quien prueba contraseñas de UNA cuenta desde varios equipos. Se guarda en
// memoria: al reiniciar el servidor se olvida (no hace falta más).
const WINDOW_MS = 15 * 60 * 1000;
export const MAX_FAILS = 8;
const LOCK_MS = 15 * 60 * 1000;

const state = new Map(); // key → { fails: [timestamps], lockedUntil }

const norm = (k) => String(k || '').trim().toLowerCase();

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
  // Limpieza para que el mapa no crezca sin fin
  if (state.size > 5000) {
    for (const [kk, v] of state) if (!v.fails.length && v.lockedUntil <= now) state.delete(kk);
  }
  return justLocked;
}

export function clearFailures(key) {
  state.delete(norm(key));
}

export const lockedMessage = (min) =>
  `Cuenta bloqueada temporalmente por demasiados intentos fallidos. Intenta de nuevo en ${min} min.`;
