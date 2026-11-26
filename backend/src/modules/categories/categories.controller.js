import pool from '../../config/db.js';
import { logAudit } from '../../utils/auditHelper.js';

export const listCategories = async (req, res, next) => {
  try {
    const { all } = req.query;
    const whereClause = all === 'true' ? '' : 'WHERE active = TRUE';
    const result = await pool.query(`SELECT * FROM categories ${whereClause} ORDER BY name ASC`);
    res.json(result.rows);
  } catch (err) { next(err); }
};

export const createCategory = async (req, res, next) => {
  try {
    const { name, description } = req.body;
    if (!name) return res.status(400).json({ error: 'El nombre es requerido.' });
    const result = await pool.query(
      'INSERT INTO categories (name, description) VALUES ($1,$2) RETURNING *',
      [name, description || null]
    );
    await logAudit(req.user.id, 'create_category', 'category', result.rows[0].id, { name });
    res.status(201).json(result.rows[0]);
  } catch (err) { next(err); }
};

export const updateCategory = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, description } = req.body;
    const result = await pool.query(
      'UPDATE categories SET name=$1, description=$2 WHERE id=$3 RETURNING *',
      [name, description || null, id]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Categoría no encontrada.' });
    await logAudit(req.user.id, 'update_category', 'category', id, { name });
    res.json(result.rows[0]);
  } catch (err) { next(err); }
};

export const toggleCategory = async (req, res, next) => {
  try {
    const { id } = req.params;
    const cur = await pool.query('SELECT active FROM categories WHERE id = $1', [id]);
    if (!cur.rows.length) return res.status(404).json({ error: 'Categoría no encontrada.' });
    const result = await pool.query(
      'UPDATE categories SET active = $1 WHERE id = $2 RETURNING *',
      [!cur.rows[0].active, id]
    );
    await logAudit(req.user.id, 'toggle_category', 'category', id, { active: !cur.rows[0].active });
    res.json(result.rows[0]);
  } catch (err) { next(err); }
};
