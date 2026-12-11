import jwt from 'jsonwebtoken';
import crypto from 'crypto';

// Los tokens de personal y de estudiantes se firman con secretos distintos,
// así un token de estudiante nunca es aceptado por las rutas del personal.
function staffSecret() {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error('JWT_SECRET no está configurado.');
  return s;
}

// Confirmación de contraseña para acciones delicadas (dura 5 minutos)
const confirmSecret = () => `${staffSecret()}::confirm`;

function studentSecret() {
  return process.env.JWT_STUDENT_SECRET || `${staffSecret()}::student`;
}

// Sesión normal: dura lo de JWT_EXPIRES_IN (8 h). "Recordarme": JWT_REMEMBER_EXPIRES_IN (30 días).
// En ambos casos el navegador la renueva sola mientras se use (ver /refresh).
const EXPIRES = process.env.JWT_EXPIRES_IN || '8h';
const REMEMBER_EXPIRES = process.env.JWT_REMEMBER_EXPIRES_IN || '30d';

/**
 * Huella corta del hash de la contraseña. Va dentro del token: si la
 * contraseña cambia (o un admin la restablece), todas las sesiones abiertas
 * con la contraseña anterior dejan de servir, en cualquier dispositivo.
 */
export const passwordStamp = (passwordHash) =>
  crypto.createHash('sha256').update(String(passwordHash || '')).digest('base64url').slice(0, 12);

const options = (remember) => ({ expiresIn: remember ? REMEMBER_EXPIRES : EXPIRES });

// dev = equipo autorizado con el que se inició sesión ('local' = la computadora
// del servidor). La sesión solo vale desde ese equipo (ver utils/devices.js).
// ub = navegador con el que se abrió (utils/devices.js → browserTag)
// lip = red (IP) donde se inició sesión: si cambian navegador y red a la vez, se rechaza
export const signStaffToken = (user, { remember = false, dev = null, ub = null, lip = null, sid = null } = {}) =>
  jwt.sign(
    { id: user.id, username: user.username, role: user.role, full_name: user.full_name,
      pv: passwordStamp(user.password_hash), rem: !!remember, ...(dev ? { dev } : {}), ...(ub ? { ub } : {}), ...(lip ? { lip } : {}), ...(sid ? { sid } : {}) },
    staffSecret(),
    options(remember)
  );

// sid = sesión del alumno en student_sessions (para ver y cerrar sus dispositivos)
export const signStudentToken = (student, { remember = false, sid = null, ub = null } = {}) =>
  jwt.sign(
    { id: student.id, control_number: student.control_number, full_name: student.full_name, role: 'student',
      pv: passwordStamp(student.password_hash), rem: !!remember, ...(sid ? { sid } : {}), ...(ub ? { ub } : {}) },
    studentSecret(),
    options(remember)
  );

/** ¿El token sigue correspondiendo a la contraseña actual? (tokens viejos sin huella: sí, hasta que expiren) */
export const tokenMatchesPassword = (decoded, passwordHash) =>
  !decoded.pv || decoded.pv === passwordStamp(passwordHash);

/** Pide "recordarme" en el cuerpo del login (true/'true'/1). */
export const wantsRemember = (body) => [true, 'true', 1, '1', 'on'].includes(body?.remember);

export const verifyStaffToken = (token) => {
  const decoded = jwt.verify(token, staffSecret());
  if (!['admin', 'aux'].includes(decoded.role)) throw new Error('Rol inválido');
  return decoded;
};

export const verifyStudentToken = (token) => {
  const decoded = jwt.verify(token, studentSecret());
  if (decoded.role !== 'student') throw new Error('Rol inválido');
  return decoded;
};

export const extractBearer = (req) => {
  const h = req.headers.authorization;
  if (!h || !h.startsWith('Bearer ')) return null;
  return h.slice(7).trim() || null;
};

/** Token corto que demuestra que el usuario acaba de escribir su contraseña. */
export const signConfirmToken = (user, dev) =>
  jwt.sign({ id: user.id, typ: 'confirm', pv: passwordStamp(user.password_hash), ...(dev ? { dev } : {}) },
    confirmSecret(), { expiresIn: '5m' });

export const verifyConfirmToken = (token) => {
  const d = jwt.verify(token, confirmSecret());
  if (d.typ !== 'confirm') throw new Error('Tipo inválido');
  return d;
};
