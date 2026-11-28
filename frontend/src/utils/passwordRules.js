// Las mismas reglas que el servidor (backend/src/utils/http.js → passwordProblem)
const COMMON = new Set([
  '12345678', '123456789', '1234567890', 'password', 'password1', 'contraseña', 'contrasena', 'qwerty123',
  'qwertyuiop', '11111111', '00000000', 'abc12345', 'abcd1234', 'iloveyou', 'admin123', 'administrador',
  'password123', 'passw0rd', 'p@ssw0rd', 'p@ssword1', 'welcome1', 'bienvenido', 'superman', 'letmein1',
  'qwerty12', 'asdfghjk', 'zxcvbnm1', 'admin1234', 'laboratorio', 'laboratorio1', 'redes123', 'prestamos1',
]);

export const PASSWORD_HINT = 'Mínimo 8 caracteres, con mayúscula, minúscula, número y símbolo.';

/** Lista de reglas con si se cumplen (para la lista en vivo). */
export function passwordChecks(pwd = '') {
  return [
    { label: '8 caracteres o más', ok: pwd.length >= 8 },
    { label: 'Mayúscula y minúscula', ok: /[a-zñ]/.test(pwd) && /[A-ZÑ]/.test(pwd) },
    { label: 'Un número', ok: /\d/.test(pwd) },
    { label: 'Un símbolo (# ! $ % …)', ok: /[^A-Za-zÑñ0-9]/.test(pwd) },
  ];
}

/** Mensaje del problema o null (igual que el servidor). */
export function passwordProblem(pwd, { username = '', name = '' } = {}) {
  const p = String(pwd || '');
  if (p.length < 8) return 'La contraseña debe tener al menos 8 caracteres.';
  if (new TextEncoder().encode(p).length > 72) return 'La contraseña es demasiado larga (máximo 72 caracteres).';
  if (!/[a-zñ]/.test(p) || !/[A-ZÑ]/.test(p)) return 'La contraseña debe combinar mayúsculas y minúsculas.';
  if (!/\d/.test(p)) return 'La contraseña debe incluir al menos un número.';
  if (!/[^A-Za-zÑñ0-9]/.test(p)) return 'La contraseña debe incluir al menos un símbolo (por ejemplo # ! $ %).';
  const low = p.toLowerCase();
  if (COMMON.has(low)) return 'Esa contraseña es de las más usadas; elige otra.';
  const user = String(username || '').trim().toLowerCase();
  if (user.length >= 4 && low.includes(user)) return 'La contraseña no debe contener tu usuario o número de control.';
  const first = String(name || '').trim().split(/\s+/)[0].toLowerCase();
  if (first.length >= 4 && low.includes(first)) return 'La contraseña no debe contener tu nombre.';
  return null;
}
