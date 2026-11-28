import pool from '../config/db.js';
import { logSecurityEvent, onceEvery, ipOf } from '../utils/securityEvents.js';
import { extractBearer, verifyStudentToken, tokenMatchesPassword } from '../utils/tokens.js';
import { checkStudentSession } from '../modules/students/studentSessions.js';

/**
 * Autenticación de estudiantes. Solo acepta tokens de estudiante,
 * verifica que la cuenta siga activa y que la sesión de ese dispositivo
 * no se haya cerrado (el alumno puede cerrarla desde su perfil).
 */
export const authenticateStudent = async (req, res, next) => {
  const token = extractBearer(req);
  if (!token) return res.status(401).json({ error: 'Token de autenticación requerido.' });

  let decoded;
  try {
    decoded = verifyStudentToken(token);
  } catch (err) {
    // Vencido es normal; firma inválida o alterada se registra (una vez cada 15 min por IP)
    if (err?.name !== 'TokenExpiredError' && onceEvery(`token:${ipOf(req)}`)) {
      logSecurityEvent(req, { type: 'token_invalido', severity: 'media', detail: 'Llegó una sesión con firma inválida o alterada' });
    }
    return res.status(401).json({ error: 'Token inválido o expirado.' });
  }

  try {
    const r = await pool.query(
      'SELECT id, control_number, full_name, status, password_hash FROM students WHERE id = $1',
      [decoded.id]
    );
    const s = r.rows[0];
    if (!s || s.status !== 'active')
      return res.status(401).json({ error: 'La cuenta no está activa.' });
    if (!tokenMatchesPassword(decoded, s.password_hash))
      return res.status(401).json({ error: 'La contraseña cambió. Vuelve a iniciar sesión.' });
    const sessionError = await checkStudentSession(req, decoded);
    if (sessionError) return res.status(401).json({ error: sessionError });
    req.session = { remember: !!decoded.rem, sid: decoded.sid };
    req.user = { id: s.id, control_number: s.control_number, full_name: s.full_name, role: 'student' };
    next();
  } catch (err) {
    next(err);
  }
};
