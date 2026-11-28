// Confirmación de contraseña para acciones delicadas (backend: middleware/requireConfirm.js).
// Al confirmar, el servidor da un permiso de 5 minutos: mientras dure, no se vuelve a pedir.
let cached = null; // { token, exp }

export function confirmToken() {
  if (cached && cached.exp - Date.now() > 10_000) return cached.token;
  cached = null;
  return null;
}

export function saveConfirmToken(token, seconds = 300) {
  cached = { token, exp: Date.now() + seconds * 1000 };
}

export const clearConfirmToken = () => { cached = null; };

/** Pide la contraseña (lo muestra ConfirmPasswordHost). Resuelve con el token o rechaza si se cancela. */
export function requestConfirm(reason) {
  return new Promise((resolve, reject) => {
    window.dispatchEvent(new CustomEvent('lab:confirm-request', { detail: { reason, resolve, reject } }));
  });
}
