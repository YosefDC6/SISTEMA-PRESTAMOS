import pool from '../../config/db.js';
import { logAudit } from '../../utils/auditHelper.js';
import { badRequest, cleanText, toPositiveInt } from '../../utils/http.js';
import { devicesEnabled } from '../../utils/devices.js';
import { currentDeviceId } from './devices.service.js';

const getId = (req) => {
  const id = toPositiveInt(req.params.id);
  if (!id) throw badRequest('Equipo inválido.');
  return id;
};

// GET /api/devices
export const listDevices = async (req, res, next) => {
  try {
    const [rows, current] = await Promise.all([
      pool.query(
        `SELECT d.id, d.name, d.status, d.created_at, d.approved_at, d.last_seen_at, d.last_ip,
                rq.full_name AS requested_by_name, ap.full_name AS approved_by_name, lu.full_name AS last_user_name
           FROM staff_devices d
           LEFT JOIN users rq ON rq.id = d.requested_by
           LEFT JOIN users ap ON ap.id = d.approved_by
           LEFT JOIN users lu ON lu.id = d.last_user_id
          ORDER BY CASE d.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, d.last_seen_at DESC NULLS LAST, d.id DESC`),
      currentDeviceId(req),
    ]);
    res.set('Cache-Control', 'no-store');
    res.json({
      enabled: devicesEnabled(),
      current,
      devices: rows.rows.map((d) => ({ ...d, current: d.id === current })),
    });
  } catch (err) { next(err); }
};

const setStatus = (status, action) => async (req, res, next) => {
  try {
    const id = getId(req);
    if (status === 'revoked' && (await currentDeviceId(req)) === id)
      throw badRequest('No puedes bloquear el equipo que estás usando.');
    const r = await pool.query(
      `UPDATE staff_devices SET status = $2::varchar,
              approved_by = CASE WHEN $2::varchar = 'approved' THEN $3::int ELSE approved_by END,
              approved_at = CASE WHEN $2::varchar = 'approved' THEN NOW() ELSE approved_at END
        WHERE id = $1 RETURNING id, name`, [id, status, req.user.id]);
    if (!r.rows.length) return res.status(404).json({ error: 'Equipo no encontrado.' });
    await logAudit(req.user.id, action, 'device', id, { name: r.rows[0].name });
    res.json({ ok: true });
  } catch (err) { next(err); }
};

// POST /api/devices/:id/approve  ·  POST /api/devices/:id/revoke
export const approveDevice = setStatus('approved', 'device_approve');
export const revokeDevice = setStatus('revoked', 'device_revoke');

// PUT /api/devices/:id  { name }
export const renameDevice = async (req, res, next) => {
  try {
    const id = getId(req);
    const name = cleanText(req.body?.name, 120);
    if (!name) throw badRequest('Escribe un nombre para el equipo.');
    const r = await pool.query('UPDATE staff_devices SET name = $2 WHERE id = $1 RETURNING id', [id, name]);
    if (!r.rows.length) return res.status(404).json({ error: 'Equipo no encontrado.' });
    await logAudit(req.user.id, 'device_rename', 'device', id, { name });
    res.json({ ok: true });
  } catch (err) { next(err); }
};

// DELETE /api/devices/:id  (quitarlo de la lista; si vuelve a entrar, queda pendiente)
export const deleteDevice = async (req, res, next) => {
  try {
    const id = getId(req);
    if ((await currentDeviceId(req)) === id) throw badRequest('No puedes quitar el equipo que estás usando.');
    const r = await pool.query('DELETE FROM staff_devices WHERE id = $1 RETURNING name', [id]);
    if (!r.rows.length) return res.status(404).json({ error: 'Equipo no encontrado.' });
    await logAudit(req.user.id, 'device_delete', 'device', id, { name: r.rows[0].name });
    res.json({ ok: true });
  } catch (err) { next(err); }
};
