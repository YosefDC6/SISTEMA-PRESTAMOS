import pool from '../config/db.js';
import { extractBearer, verifyStaffToken, tokenMatchesPassword } from '../utils/tokens.js';

/**
 * Autenticación del personal (admin / aux).
 * - Rechaza tokens de estudiante (se firman con otro secreto y otro rol).
 * - Verifica en la base de datos que la cuenta siga activa y usa el rol
 *   actual (si un admin degrada o desactiva a alguien, aplica de inmediato).
 */
export const authenticate = async (req, res, next) => {
  const token = extractBearer(req);
  if (!token) return res.status(401).json({ error: 'Token de autenticación requerido.' });

  let decoded;
  try {
    decoded = verifyStaffToken(token);
  } catch {
    return res.status(401).json({ error: 'Token inválido o expirado.' });
  }

  try {
    const r = await pool.query(
      'SELECT id, username, full_name, role, status, password_hash FROM users WHERE id = $1',
      [decoded.id]
    );
    const u = r.rows[0];
    if (!u || u.status !== 'active')
      return res.status(401).json({ error: 'La cuenta no está activa.' });
    if (!tokenMatchesPassword(decoded, u.password_hash))
      return res.status(401).json({ error: 'La contraseña cambió. Vuelve a iniciar sesión.' });
    req.session = { remember: !!decoded.rem };
    req.user = { id: u.id, username: u.username, full_name: u.full_name, role: u.role };
    next();
  } catch (err) {
    next(err);
  }
};
