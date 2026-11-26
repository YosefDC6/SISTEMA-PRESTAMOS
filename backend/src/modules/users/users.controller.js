import bcrypt from 'bcrypt';
import pool from '../../config/db.js';
import { logAudit } from '../../utils/auditHelper.js';

export const listUsers = async (req, res, next) => {
  try {
    const result = await pool.query(
      'SELECT id, full_name, username, role, status, created_at, last_login FROM users ORDER BY created_at DESC'
    );
    res.json(result.rows);
  } catch (err) { next(err); }
};

export const createUser = async (req, res, next) => {
  try {
    const { full_name, username, password, role } = req.body;
    if (!full_name || !username || !password || !role)
      return res.status(400).json({ error: 'Todos los campos son requeridos.' });
    if (!['admin', 'aux'].includes(role))
      return res.status(400).json({ error: 'Rol inválido.' });
    if (password.length < 8)
      return res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres.' });

    const existing = await pool.query('SELECT id FROM users WHERE username = $1', [username]);
    if (existing.rows.length > 0)
      return res.status(400).json({ error: 'El nombre de usuario ya existe.' });

    const hash = await bcrypt.hash(password, 12);
    const result = await pool.query(
      'INSERT INTO users (full_name, username, password_hash, role) VALUES ($1,$2,$3,$4) RETURNING id, full_name, username, role, status, created_at',
      [full_name, username, hash, role]
    );
    await logAudit(req.user.id, 'create_user', 'user', result.rows[0].id, { username, role });
    res.status(201).json(result.rows[0]);
  } catch (err) { next(err); }
};

export const updateUser = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { full_name, username, role } = req.body;
    if (!['admin', 'aux'].includes(role))
      return res.status(400).json({ error: 'Rol inválido.' });

    const targetUser = await pool.query('SELECT role, id FROM users WHERE id = $1', [id]);
    if (!targetUser.rows.length) return res.status(404).json({ error: 'Usuario no encontrado.' });
    if (targetUser.rows[0].role === 'admin' && targetUser.rows[0].id !== req.user.id) {
      return res.status(403).json({ error: 'No tienes permisos para modificar a otro administrador.' });
    }

    const dup = await pool.query('SELECT id FROM users WHERE username = $1 AND id != $2', [username, id]);
    if (dup.rows.length > 0)
      return res.status(400).json({ error: 'El nombre de usuario ya existe.' });

    const result = await pool.query(
      'UPDATE users SET full_name=$1, username=$2, role=$3 WHERE id=$4 RETURNING id, full_name, username, role, status',
      [full_name, username, role, id]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Usuario no encontrado.' });
    await logAudit(req.user.id, 'update_user', 'user', id, { full_name, username, role });
    res.json(result.rows[0]);
  } catch (err) { next(err); }
};

export const toggleStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (parseInt(id) === req.user.id)
      return res.status(400).json({ error: 'No puedes desactivar tu propia cuenta.' });

    const targetUser = await pool.query('SELECT role, status, id FROM users WHERE id = $1', [id]);
    if (!targetUser.rows.length) return res.status(404).json({ error: 'Usuario no encontrado.' });
    if (targetUser.rows[0].role === 'admin' && targetUser.rows[0].id !== req.user.id) {
      return res.status(403).json({ error: 'No tienes permisos para modificar a otro administrador.' });
    }

    const newStatus = targetUser.rows[0].status === 'active' ? 'inactive' : 'active';
    const result = await pool.query(
      'UPDATE users SET status=$1 WHERE id=$2 RETURNING id, full_name, username, role, status',
      [newStatus, id]
    );
    await logAudit(req.user.id, newStatus === 'active' ? 'activate_user' : 'deactivate_user', 'user', id, { status: newStatus });
    res.json(result.rows[0]);
  } catch (err) { next(err); }
};

export const resetPassword = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { newPassword } = req.body;
    if (!newPassword || newPassword.length < 8)
      return res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres.' });

    const targetUser = await pool.query('SELECT role, id FROM users WHERE id = $1', [id]);
    if (!targetUser.rows.length) return res.status(404).json({ error: 'Usuario no encontrado.' });
    if (targetUser.rows[0].role === 'admin' && targetUser.rows[0].id !== req.user.id) {
      return res.status(403).json({ error: 'No tienes permisos para modificar a otro administrador.' });
    }

    const hash = await bcrypt.hash(newPassword, 12);
    const result = await pool.query('UPDATE users SET password_hash=$1 WHERE id=$2 RETURNING id', [hash, id]);
    if (!result.rows.length) return res.status(404).json({ error: 'Usuario no encontrado.' });
    await logAudit(req.user.id, 'reset_password', 'user', id, {});
    res.json({ message: 'Contraseña restablecida correctamente.' });
  } catch (err) { next(err); }
};
