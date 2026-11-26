import bcrypt from 'bcrypt';
import pool from '../../config/db.js';
import { logAudit } from '../../utils/auditHelper.js';
import { badRequest, cleanText, validatePassword } from '../../utils/http.js';
import { signStaffToken, wantsRemember } from '../../utils/tokens.js';
import { storeImage, deleteStoredImage } from '../../utils/images.js';

// Hash fijo para comparar cuando el usuario no existe: así la respuesta tarda
// lo mismo y no se puede adivinar qué usuarios existen midiendo el tiempo.
const DUMMY_HASH = bcrypt.hashSync('usuario-inexistente', 12);

export const login = async (req, res, next) => {
  try {
    const username = cleanText(req.body.username, 100);
    const password = req.body.password;
    if (!username || !password)
      return res.status(400).json({ error: 'Usuario y contraseña son requeridos.' });

    const user = (await pool.query('SELECT * FROM users WHERE username = $1', [username])).rows[0];
    const valid = await bcrypt.compare(String(password), user?.password_hash || DUMMY_HASH);

    if (!user || !valid)
      return res.status(401).json({ error: 'Credenciales incorrectas.' });
    if (user.status === 'inactive')
      return res.status(401).json({ error: 'Cuenta desactivada. Contacta al administrador.' });

    await pool.query('UPDATE users SET last_login = NOW() WHERE id = $1', [user.id]);
    const remember = wantsRemember(req.body);
    const token = signStaffToken(user, { remember });
    await logAudit(user.id, 'login', 'user', user.id, { username: user.username, remember });

    res.json({
      token,
      user: { id: user.id, full_name: user.full_name, username: user.username, role: user.role, avatar_url: user.avatar_url || null }
    });
  } catch (err) { next(err); }
};

export const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword)
      return res.status(400).json({ error: 'Todos los campos son requeridos.' });
    validatePassword(newPassword);

    const user = (await pool.query('SELECT * FROM users WHERE id = $1', [req.user.id])).rows[0];
    const valid = await bcrypt.compare(String(currentPassword), user.password_hash);
    if (!valid)
      return res.status(400).json({ error: 'Contraseña actual incorrecta.' }); // 400: un 401 cerraría la sesión en el frontend

    const hash = await bcrypt.hash(newPassword, 12);
    await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, req.user.id]);
    await logAudit(req.user.id, 'change_password', 'user', req.user.id, {});
    // Las demás sesiones (otros equipos) se cierran; esta recibe un token nuevo
    res.json({ message: 'Contraseña actualizada correctamente.', token: signStaffToken({ ...user, password_hash: hash }, req.session) });
  } catch (err) { next(err); }
};

// Actualizar perfil propio: nombre y foto de perfil
export const updateProfile = async (req, res, next) => {
  try {
    const full_name = cleanText(req.body.full_name, 255);
    if (!full_name) throw badRequest('El nombre no puede estar vacío.');

    const cur = (await pool.query('SELECT avatar_url FROM users WHERE id = $1', [req.user.id])).rows[0];
    let avatar_url = cur?.avatar_url ?? null;
    if (req.body.avatar_url !== undefined) avatar_url = await storeImage(req.body.avatar_url, 'avatars');

    const result = await pool.query(
      'UPDATE users SET full_name=$1, avatar_url=$2 WHERE id=$3 RETURNING id, full_name, username, role, status, avatar_url',
      [full_name, avatar_url, req.user.id]
    );
    if (cur?.avatar_url && cur.avatar_url !== avatar_url) await deleteStoredImage(cur.avatar_url);

    await logAudit(req.user.id, 'update_profile', 'user', req.user.id, { full_name });
    res.json(result.rows[0]);
  } catch (err) { next(err); }
};

// Cambio de contraseña para admin SIN requerir contraseña actual
// Solo disponible para rol admin y únicamente para su propia cuenta
export const adminResetOwnPassword = async (req, res, next) => {
  try {
    if (req.user.role !== 'admin')
      return res.status(403).json({ error: 'Solo los administradores pueden usar esta función.' });

    const { newPassword, confirmPassword } = req.body;
    if (!newPassword || !confirmPassword)
      return res.status(400).json({ error: 'Todos los campos son requeridos.' });
    if (newPassword !== confirmPassword)
      return res.status(400).json({ error: 'Las contraseñas no coinciden.' });
    validatePassword(newPassword);

    const hash = await bcrypt.hash(newPassword, 12);
    const user = (await pool.query('UPDATE users SET password_hash=$1 WHERE id=$2 RETURNING *', [hash, req.user.id])).rows[0];
    await logAudit(req.user.id, 'admin_reset_own_password', 'user', req.user.id, {});
    res.json({ message: 'Contraseña actualizada correctamente.', token: signStaffToken(user, req.session) });
  } catch (err) { next(err); }
};

export const getMe = async (req, res, next) => {
  try {
    const result = await pool.query(
      'SELECT id, full_name, username, role, status, avatar_url, created_at, last_login FROM users WHERE id = $1',
      [req.user.id]
    );
    res.json(result.rows[0]);
  } catch (err) { next(err); }
};

// Renueva el token de una sesión activa (el navegador lo pide solo mientras se usa
// la app), así una sesión abierta no expira a media jornada.
export const refresh = async (req, res, next) => {
  try {
    const user = (await pool.query('SELECT * FROM users WHERE id = $1', [req.user.id])).rows[0];
    res.json({
      token: signStaffToken(user, req.session),
      user: { id: user.id, full_name: user.full_name, username: user.username, role: user.role, avatar_url: user.avatar_url || null },
    });
  } catch (err) { next(err); }
};
