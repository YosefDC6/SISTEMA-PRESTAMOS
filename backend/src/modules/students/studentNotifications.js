// Avisos para el alumno (campana del portal): su pedido fue aprobado o
// rechazado. Así no tiene que ir al laboratorio a preguntar.
import pool from '../../config/db.js';

const short = (t, n) => {
  const s = String(t ?? '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
};

export const STUDENT_CATEGORIES = {
  approved: 'Pedido aprobado',
  rejected: 'Pedido rechazado',
};

export async function notifyStudent(studentId, { category, title, body = null, url = '/student/orders' }, db = pool) {
  await db.query(
    `INSERT INTO student_notifications (student_id, category, title, body, url) VALUES ($1, $2, $3, $4, $5)`,
    [studentId, category, short(title, 160), body ? short(body, 400) : null, url]
  );
}
