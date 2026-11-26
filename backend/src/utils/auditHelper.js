import pool from '../config/db.js';

export const logAudit = async (userId, action, entityType, entityId, detail = {}) => {
  try {
    await pool.query(
      'INSERT INTO audit_log (user_id, action, entity_type, entity_id, detail) VALUES ($1, $2, $3, $4, $5)',
      [userId, action, entityType, entityId, JSON.stringify(detail)]
    );
  } catch (err) {
    console.error('Audit log error:', err.message);
  }
};
