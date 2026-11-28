// Copia en la base de datos de los intentos fallidos y bloqueos (utils/loginGuard.js).
import pool from '../config/db.js';
import { setGuardStore, restoreGuard } from './loginGuard.js';

const quiet = (p) => p.catch((err) => console.error('No se pudo guardar el bloqueo de inicio de sesión:', err.message));

export async function startLoginGuardStore() {
  await pool.query(`DELETE FROM login_guard WHERE updated_at < NOW() - INTERVAL '1 day'`);
  const r = await pool.query('SELECT key, fails, locked_until FROM login_guard');
  restoreGuard(r.rows.map((x) => ({ key: x.key, fails: x.fails || [], lockedUntil: x.locked_until })));
  setGuardStore({
    save: (key, s) => quiet(pool.query(
      `INSERT INTO login_guard (key, fails, locked_until, updated_at) VALUES ($1, $2, $3, NOW())
       ON CONFLICT (key) DO UPDATE SET fails = EXCLUDED.fails, locked_until = EXCLUDED.locked_until, updated_at = NOW()`,
      [key, s.fails.map(String), s.lockedUntil || 0])),
    remove: (key) => quiet(pool.query('DELETE FROM login_guard WHERE key = $1', [key])),
  });
}
