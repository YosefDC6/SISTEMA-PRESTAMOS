import pool from '../config/db.js';
import { extractBearer, verifyStudentToken, verifyStaffToken, tokenMatchesPassword } from '../utils/tokens.js';

/**
 * Autenticación de estudiantes. Solo acepta tokens de estudiante y
 * verifica que la cuenta siga activa.
 */
export const authenticateStudent = async (req, res, next) => {
  const token = extractBearer(req);
  if (!token) return res.status(401).json({ error: 'Token de autenticación requerido.' });

  let decoded;
  try {
    decoded = verifyStudentToken(token);
  } catch {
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
    req.session = { remember: !!decoded.rem };
    req.user = { id: s.id, control_number: s.control_number, full_name: s.full_name, role: 'student' };
    next();
  } catch (err) {
    next(err);
  }
};

/**
 * Acepta token de personal o de estudiante (rutas mixtas).
 */
export const authenticateAny = (req, res, next) => {
  const token = extractBearer(req);
  if (!token) return res.status(401).json({ error: 'Token de autenticación requerido.' });
  try {
    req.user = verifyStaffToken(token);
    return next();
  } catch { /* probar como estudiante */ }
  try {
    req.user = verifyStudentToken(token);
    return next();
  } catch {
    return res.status(401).json({ error: 'Token inválido o expirado.' });
  }
};
