// Solicitudes en papel: el personal toma foto del formato impreso y, con lo
// que el navegador detecta, confirma los datos. Aquí se guarda el préstamo:
//   • mode 'active'     → préstamo nuevo (descuenta stock, como en ventanilla)
//   • mode 'historical' → solicitud vieja ya devuelta (no toca existencias;
//                          queda en el historial y en los reportes)
import pool from '../../config/db.js';
import { logAudit } from '../../utils/auditHelper.js';
import {
  badRequest, notFound, cleanText, validateClassroom, parseItemList, parseOptionalDate, toPositiveInt, parseDueDate } from '../../utils/http.js';
import { lockItemsForLoan, takeStock, resolveDueDate, LAB_TZ } from '../../utils/stock.js';
import { storePrivateImage, privateImagePath, deletePrivateImage } from '../../utils/images.js';

const FOLDER = 'solicitudes';
const NO_CONTROL = 'S/N';

// ── Materiales del formato ──────────────────────────────────────────
export const listMaterials = async (req, res, next) => {
  try {
    const r = await pool.query(
      `SELECT f.position, f.label, f.item_id, i.code AS item_code, i.name AS item_name,
              i.active AS item_active, i.lendable AS item_lendable, i.available_qty
       FROM form_materials f LEFT JOIN items i ON i.id = f.item_id
       ORDER BY f.position`
    );
    res.json(r.rows);
  } catch (err) { next(err); }
};

export const saveMaterials = async (req, res, next) => {
  let client;
  try {
    const list = req.body?.materials;
    if (!Array.isArray(list) || list.length > 10) throw badRequest('Lista de materiales inválida.');
    client = await pool.connect();
    await client.query('BEGIN');
    for (const m of list) {
      const position = Number(m?.position);
      if (!Number.isInteger(position) || position < 0 || position > 9) throw badRequest('Posición inválida.');
      const itemId = m.item_id === null || m.item_id === '' || m.item_id === undefined ? null : toPositiveInt(m.item_id);
      if (m.item_id && !itemId) throw badRequest('Artículo inválido.');
      if (itemId) {
        const ok = await client.query('SELECT 1 FROM items WHERE id = $1 AND active = TRUE', [itemId]);
        if (!ok.rows.length) throw badRequest('Uno de los artículos elegidos no existe o está dado de baja.');
        // Lo que viene en la hoja de solicitud se presta
        await client.query('UPDATE items SET lendable = TRUE WHERE id = $1', [itemId]);
      }
      await client.query('UPDATE form_materials SET item_id = $1 WHERE position = $2', [itemId, position]);
    }
    await client.query('COMMIT');
    await logAudit(req.user.id, 'update_form_materials', 'form', null, { count: list.length });
    req.body = {};
    return listMaterials(req, res, next);
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    client?.release();
  }
};

// ── Crear préstamo desde una solicitud ──────────────────────────────
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;

export const createFromPaper = async (req, res, next) => {
  let client;
  let imageName = null;
  try {
    const b = req.body || {};
    const mode = b.mode === 'historical' ? 'historical' : b.mode === 'active' ? 'active' : null;
    if (!mode) throw badRequest('Indica si es un préstamo nuevo o una solicitud histórica.');

    const controlNumber = cleanText(b.student_id, 50);
    const requesterName = cleanText(b.requester_name, 255);
    const requesterCareer = cleanText(b.requester_career, 150);
    if (mode === 'active' && !controlNumber)
      throw badRequest('El número de control es requerido (tómalo de la credencial).');
    if (!controlNumber && !requesterName)
      throw badRequest('Escribe el número de control o el nombre del estudiante.');
    const classroom = b.classroom;
    const classroomDescription = validateClassroom(classroom, b.classroom_description);
    const notes = cleanText(b.notes, 2000);
    const items = parseItemList(b.items);

    let date = null, time = '12:00';
    if (mode === 'historical') {
      const dm = String(b.date || '').match(DATE_RE);
      if (!dm) throw badRequest('Escribe la fecha de la solicitud.');
      const check = new Date(`${b.date}T00:00:00Z`);
      if (Number.isNaN(check.getTime()) || check.toISOString().slice(0, 10) !== b.date) throw badRequest('Fecha inválida.');
      date = b.date;
      if (b.time) {
        const tm = String(b.time).match(TIME_RE);
        if (!tm) throw badRequest('Hora inválida (usa HH:MM).');
        time = `${tm[1].padStart(2, '0')}:${tm[2]}`;
      }
    }

    if (b.image) imageName = await storePrivateImage(b.image, FOLDER);

    client = await pool.connect();
    await client.query('BEGIN');
    const studentDbId = controlNumber
      ? (await client.query('SELECT id FROM students WHERE control_number = $1', [controlNumber])).rows[0]?.id ?? null
      : null;

    let loanId;
    if (mode === 'active') {
      await lockItemsForLoan(client, items);
      const dueDate = await resolveDueDate(client, parseDueDate(b.due_date));
      loanId = (await client.query(
        `INSERT INTO loans (student_id, student_db_id, classroom, classroom_description, user_id, notes, due_date,
                            source, requester_name, requester_career, request_image)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'paper',$8,$9,$10) RETURNING id`,
        [controlNumber, studentDbId, classroom, classroomDescription, req.user.id, notes, dueDate,
         requesterName, requesterCareer, imageName]
      )).rows[0].id;
      for (const { item_id, quantity } of items) {
        await client.query('INSERT INTO loan_items (loan_id, item_id, quantity) VALUES ($1,$2,$3)', [loanId, item_id, quantity]);
        await takeStock(client, item_id, quantity);
      }
    } else {
      // Solicitud vieja: ya se devolvió. No mueve existencias.
      for (const { item_id } of items) {
        const ok = await client.query('SELECT 1 FROM items WHERE id = $1', [item_id]);
        if (!ok.rows.length) throw badRequest(`Artículo ${item_id} no encontrado.`);
      }
      const when = (await client.query(
        `SELECT ($1::date + $2::time) AT TIME ZONE $3 AS at,
                ($1::date + interval '1 day' - interval '1 minute') AT TIME ZONE $3 AS due`,
        [date, time, LAB_TZ]
      )).rows[0];
      if (new Date(when.at).getTime() > Date.now() + 60_000) throw badRequest('La fecha de la solicitud no puede ser futura.');
      loanId = (await client.query(
        `INSERT INTO loans (student_id, student_db_id, classroom, classroom_description, user_id, notes, due_date,
                            status, created_at, source, requester_name, requester_career, request_image)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'returned',$8,'paper',$9,$10,$11) RETURNING id`,
        [controlNumber || NO_CONTROL, studentDbId, classroom, classroomDescription, req.user.id, notes, when.due,
         when.at, requesterName, requesterCareer, imageName]
      )).rows[0].id;
      const returnId = (await client.query(
        `INSERT INTO returns (loan_id, user_id, notes, created_at) VALUES ($1,$2,$3,$4) RETURNING id`,
        [loanId, req.user.id, 'Registro histórico capturado desde la solicitud en papel.', when.at]
      )).rows[0].id;
      for (const { item_id, quantity } of items) {
        const li = (await client.query(
          'INSERT INTO loan_items (loan_id, item_id, quantity, returned_qty) VALUES ($1,$2,$3,$3) RETURNING id',
          [loanId, item_id, quantity]
        )).rows[0].id;
        await client.query(
          `INSERT INTO return_items (return_id, loan_item_id, item_id, quantity_returned, condition)
           VALUES ($1,$2,$3,$4,'functional')`,
          [returnId, li, item_id, quantity]
        );
      }
    }

    await client.query('COMMIT');
    await logAudit(req.user.id, 'create_loan_paper', 'loan', loanId, {
      mode, student_id: controlNumber || null, name: requesterName, item_count: items.length,
    });
    res.status(201).json({
      id: loanId, mode,
      message: mode === 'active' ? `Préstamo #${loanId} registrado.` : `Solicitud guardada en el historial (#${loanId}).`,
    });
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    if (imageName) await deletePrivateImage(FOLDER, imageName);
    next(err);
  } finally {
    client?.release();
  }
};

// ── Foto de la solicitud de un préstamo ─────────────────────────────
export const attachImage = async (req, res, next) => {
  let name = null;
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Préstamo no encontrado.');
    const loan = (await pool.query('SELECT id, request_image FROM loans WHERE id = $1', [id])).rows[0];
    if (!loan) throw notFound('Préstamo no encontrado.');
    if (!req.body?.image) throw badRequest('Falta la foto.');
    name = await storePrivateImage(req.body.image, FOLDER);
    await pool.query('UPDATE loans SET request_image = $1 WHERE id = $2', [name, id]);
    if (loan.request_image) await deletePrivateImage(FOLDER, loan.request_image);
    await logAudit(req.user.id, 'attach_request_image', 'loan', id, {});
    res.json({ message: 'Foto de la solicitud guardada.', request_image: name });
  } catch (err) {
    if (name) await deletePrivateImage(FOLDER, name);
    next(err);
  }
};

export const getImage = async (req, res, next) => {
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Préstamo no encontrado.');
    const loan = (await pool.query('SELECT request_image FROM loans WHERE id = $1', [id])).rows[0];
    const file = loan && privateImagePath(FOLDER, loan.request_image);
    if (!file) throw notFound('Este préstamo no tiene foto de solicitud.');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.sendFile(file, (err) => { if (err && !res.headersSent) next(notFound('No se encontró el archivo de la foto.')); });
  } catch (err) { next(err); }
};

/** Quita la foto de la solicitud de un préstamo (por ejemplo, si se adjuntó la equivocada). */
export const removeImage = async (req, res, next) => {
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Préstamo no encontrado.');
    const loan = (await pool.query('SELECT id, request_image FROM loans WHERE id = $1', [id])).rows[0];
    if (!loan) throw notFound('Préstamo no encontrado.');
    if (!loan.request_image) return res.json({ message: 'Este préstamo no tenía foto.' });
    await pool.query('UPDATE loans SET request_image = NULL WHERE id = $1', [id]);
    await deletePrivateImage(FOLDER, loan.request_image);
    await logAudit(req.user.id, 'remove_request_image', 'loan', id, {});
    res.json({ message: 'Foto de la solicitud quitada.' });
  } catch (err) { next(err); }
};
