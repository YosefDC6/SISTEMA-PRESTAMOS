import pool from '../config/db.js';
import { HttpError } from '../utils/http.js';
import { verifyConfirmToken, tokenMatchesPassword } from '../utils/tokens.js';

/**
 * Acciones delicadas (borrar cuentas, cambiar roles o contraseñas, aprobar
 * equipos, descargar la copia de seguridad): además de la sesión, piden que
 * la persona haya escrito su contraseña hace menos de 5 minutos.
 * Así, una sesión que se quedó abierta en una PC del laboratorio no basta.
 * El panel pide la contraseña solo (cabecera X-Confirm-Token).
 */
export const requireConfirm = async (req, res, next) => {
  const fail = () => next(new HttpError(403, 'Por seguridad, confirma tu contraseña para continuar.', { code: 'CONFIRM_REQUIRED' }));
  const token = req.headers['x-confirm-token'];
  if (!token) return fail();
  try {
    const d = verifyConfirmToken(String(token));
    if (d.id !== req.user?.id || (d.dev ?? null) !== (req.session?.dev ?? null)) return fail();
    const u = (await pool.query('SELECT password_hash FROM users WHERE id = $1', [d.id])).rows[0];
    if (!u || !tokenMatchesPassword(d, u.password_hash)) return fail();
    next();
  } catch {
    fail();
  }
};
