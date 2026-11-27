// Inventario GENERAL del laboratorio: todo lo que hay (equipo, mobiliario,
// consumibles, herramientas...). No se presta y los estudiantes no lo ven;
// el inventario de préstamos sigue en /api/items.
import pool from '../../config/db.js';
import { logAudit } from '../../utils/auditHelper.js';
import { HttpError, badRequest, notFound, cleanText, toPositiveInt } from '../../utils/http.js';
import { sendCsv } from '../../utils/csv.js';
import { refreshItemStatus } from '../../utils/stock.js';
import { parseYesNo } from '../../utils/importer.js';
import {
  readImportRequest, activeCategoryIds, rowNumber, parseCondition, parseDateOnly, parseQty,
  checkCategory, nextCodeNumber, formatCode,
  hasValue,
} from '../../utils/importer.js';

export const ASSET_CONDITIONS = ['good', 'fair', 'damaged', 'retired'];
const CONDITION_LABEL = { good: 'Bueno', fair: 'Regular', damaged: 'Dañado', retired: 'De baja' };
const PREFIX = 'LAB';

const SELECT = `
  SELECT a.*, to_char(a.acquired_at, 'YYYY-MM-DD') AS acquired_at, c.name AS category_name,
         CASE WHEN it.active THEN it.code END AS loan_item_code,
         CASE WHEN it.active THEN it.total_qty END AS loan_item_qty
  FROM lab_assets a
  LEFT JOIN categories c ON c.id = a.category_id
  LEFT JOIN items it ON it.id = a.loan_item_id`;

function filters(query) {
  const conds = ['a.active = TRUE'];
  const params = [];
  let i = 1;
  if (query.search) {
    conds.push(`(a.name ILIKE $${i} OR a.code ILIKE $${i} OR a.serial_number ILIKE $${i}
               OR a.inventory_number ILIKE $${i} OR a.brand ILIKE $${i} OR a.model ILIKE $${i}
               OR a.location ILIKE $${i} OR a.responsible ILIKE $${i})`);
    params.push(`%${String(query.search).slice(0, 100)}%`); i++;
  }
  if (query.category) {
    const c = toPositiveInt(query.category);
    if (!c) throw badRequest('Categoría inválida.');
    conds.push(`a.category_id = $${i}`); params.push(c); i++;
  }
  if (query.condition) {
    if (!ASSET_CONDITIONS.includes(query.condition)) throw badRequest('Estado inválido.');
    conds.push(`a.condition = $${i}`); params.push(query.condition); i++;
  }
  if (query.location) {
    conds.push(`a.location = $${i}`); params.push(String(query.location).slice(0, 150)); i++;
  }
  return { where: 'WHERE ' + conds.join(' AND '), params };
}

export const listAssets = async (req, res, next) => {
  try {
    const { where, params } = filters(req.query);
    const r = await pool.query(`${SELECT} ${where} ORDER BY a.name ASC, a.code ASC`, params);
    res.json(r.rows);
  } catch (err) { next(err); }
};

/** Resumen y listas para los filtros (ubicaciones usadas). */
export const assetsSummary = async (req, res, next) => {
  try {
    const totals = (await pool.query(`
      SELECT COUNT(*)::int AS records, COALESCE(SUM(quantity),0)::int AS units,
             COUNT(*) FILTER (WHERE condition = 'damaged')::int AS damaged,
             COUNT(*) FILTER (WHERE condition = 'retired')::int AS retired
      FROM lab_assets WHERE active = TRUE`)).rows[0];
    const locations = (await pool.query(`
      SELECT DISTINCT location FROM lab_assets
      WHERE active = TRUE AND location IS NOT NULL AND location <> '' ORDER BY location`)).rows.map((r) => r.location);
    res.json({ ...totals, locations });
  } catch (err) { next(err); }
};

export const getAsset = async (req, res, next) => {
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Registro no encontrado.');
    const r = await pool.query(`${SELECT} WHERE a.id = $1`, [id]);
    if (!r.rows.length) throw notFound('Registro no encontrado.');
    res.json(r.rows[0]);
  } catch (err) { next(err); }
};

export const getNextAssetCode = async (req, res, next) => {
  try {
    res.json({ next_code: formatCode(PREFIX, await nextCodeNumber(pool, 'lab_assets', PREFIX)) });
  } catch (err) { next(err); }
};

/** Lee y valida los campos de un registro (formulario o fila importada). */
async function readAssetBody(body, catIds) {
  const name = cleanText(body.name, 255);
  if (!name) throw badRequest('El nombre es requerido.');
  const condition = parseCondition(body.condition);
  if (!condition) throw badRequest('Estado no reconocido (usa Bueno, Regular, Dañado o De baja).');
  return {
    name,
    category_id: checkCategory(body.category_id, catIds, false),
    brand: cleanText(body.brand, 100),
    model: cleanText(body.model, 100),
    serial_number: cleanText(body.serial_number, 150),
    inventory_number: cleanText(body.inventory_number, 100),
    quantity: parseQty(body.quantity, 'La cantidad', 1),
    location: cleanText(body.location, 150),
    condition,
    responsible: cleanText(body.responsible, 150),
    acquired_at: parseDateOnly(body.acquired_at),
    observations: cleanText(body.observations, 2000),
  };
}

const FIELDS = ['name', 'category_id', 'brand', 'model', 'serial_number', 'inventory_number',
  'quantity', 'location', 'condition', 'responsible', 'acquired_at', 'observations'];

/** Unidades que este registro tiene en préstamos (0 si no está enlazado). */
async function loanUnits(db, assetId) {
  const r = await db.query(
    `SELECT it.code, it.total_qty FROM lab_assets a JOIN items it ON it.id = a.loan_item_id AND it.active
     WHERE a.id = $1`, [assetId]);
  return r.rows[0] || null;
}

/** El inventario general manda: no puede quedar con menos piezas de las que hay en préstamos. */
async function checkLoanLink(db, assetId, d) {
  const loan = await loanUnits(db, assetId);
  if (!loan || loan.total_qty < 1) return;
  if (d.quantity < loan.total_qty)
    throw badRequest(`No puedes dejar la cantidad en ${d.quantity}: ${loan.total_qty} unidad(es) están en préstamos como ${loan.code}. Primero bájalas en Inventario préstamos.`);
  if (d.condition === 'retired')
    throw badRequest(`Este registro tiene ${loan.total_qty} unidad(es) en préstamos (${loan.code}). Primero da de baja ese artículo en Inventario préstamos.`);
}

export const createAsset = async (req, res, next) => {
  try {
    const d = await readAssetBody(req.body, await activeCategoryIds(pool));
    let code = cleanText(req.body.code, 100);
    if (!code) code = formatCode(PREFIX, await nextCodeNumber(pool, 'lab_assets', PREFIX));

    const dup = (await pool.query('SELECT id, active FROM lab_assets WHERE code = $1', [code])).rows[0];
    let row;
    if (dup && dup.active) throw new HttpError(409, `El código "${code}" ya está en uso.`);
    if (dup) {
      // Estaba dado de baja: se reactiva con los datos nuevos
      row = (await pool.query(
        `UPDATE lab_assets SET ${FIELDS.map((f, i) => `${f}=$${i + 1}`).join(', ')}, active=TRUE, updated_at=NOW()
         WHERE id=$${FIELDS.length + 1} RETURNING *`,
        [...FIELDS.map((f) => d[f]), dup.id]
      )).rows[0];
    } else {
      row = (await pool.query(
        `INSERT INTO lab_assets (code, ${FIELDS.join(', ')})
         VALUES ($1, ${FIELDS.map((_, i) => `$${i + 2}`).join(', ')}) RETURNING *`,
        [code, ...FIELDS.map((f) => d[f])]
      )).rows[0];
    }
    await logAudit(req.user.id, 'create_asset', 'asset', row.id, { code, name: d.name });
    res.status(201).json(row);
  } catch (err) { next(err); }
};

export const updateAsset = async (req, res, next) => {
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Registro no encontrado.');
    const d = await readAssetBody(req.body, await activeCategoryIds(pool));
    const code = cleanText(req.body.code, 100);
    if (!code) throw badRequest('El código es requerido.');
    const dup = await pool.query('SELECT id FROM lab_assets WHERE code = $1 AND id <> $2', [code, id]);
    if (dup.rows.length) throw new HttpError(409, `El código "${code}" ya está en uso.`);

    await checkLoanLink(pool, id, d);
    const r = await pool.query(
      `UPDATE lab_assets SET code=$1, ${FIELDS.map((f, i) => `${f}=$${i + 2}`).join(', ')}, updated_at=NOW()
       WHERE id=$${FIELDS.length + 2} AND active = TRUE RETURNING *`,
      [code, ...FIELDS.map((f) => d[f]), id]
    );
    if (!r.rows.length) throw notFound('Registro no encontrado.');
    await logAudit(req.user.id, 'update_asset', 'asset', id, { code, name: d.name });
    res.json(r.rows[0]);
  } catch (err) { next(err); }
};

export const deleteAsset = async (req, res, next) => {
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Registro no encontrado.');
    const loan = await loanUnits(pool, id);
    if (loan && loan.total_qty > 0)
      throw new HttpError(409, `Este registro está en préstamos como ${loan.code} (${loan.total_qty} unidad(es)). Primero da de baja ese artículo en Inventario préstamos.`);
    const r = await pool.query(
      'UPDATE lab_assets SET active = FALSE, updated_at = NOW() WHERE id = $1 AND active = TRUE RETURNING code, name',
      [id]
    );
    if (!r.rows.length) throw notFound('Registro no encontrado.');
    await logAudit(req.user.id, 'delete_asset', 'asset', id, r.rows[0]);
    res.json({ message: 'Registro eliminado del inventario general.' });
  } catch (err) { next(err); }
};

/**
 * "Habilitar para préstamo": pasa unidades de un registro del inventario
 * general al inventario de préstamos. La primera vez crea el artículo (con
 * nombre, categoría y modelo del registro); después solo le suma unidades.
 * No descuenta del inventario general: las piezas siguen siendo del
 * laboratorio, solo quedan disponibles para prestar.
 */
/**
 * Pasa `quantity` unidades del registro `a` (ya bloqueado con FOR UPDATE) al
 * inventario de préstamos. Si ya tiene artículo enlazado le suma; si no, lo
 * crea con los datos del registro. Devuelve { item, created }.
 */
export async function enableForLoan(client, a, quantity, { visible = true, categoryId = null, catIds = null } = {}) {
  if (a.condition === 'retired') throw badRequest('El registro está dado de baja; no se puede prestar.');
  let item = a.loan_item_id
    ? (await client.query('SELECT * FROM items WHERE id = $1 AND active = TRUE FOR UPDATE', [a.loan_item_id])).rows[0]
    : null;
  const already = item ? item.total_qty : 0;
  if (already + quantity > a.quantity)
    throw badRequest(`Solo hay ${a.quantity} unidad(es) en el inventario general${already ? ` y ${already} ya están en préstamos` : ''}.`);

  let created = false;
  if (item) {
    item = (await client.query(
      'UPDATE items SET total_qty = total_qty + $1, available_qty = available_qty + $1 WHERE id = $2 RETURNING *',
      [quantity, item.id]
    )).rows[0];
  } else {
    const cats = catIds || await activeCategoryIds(client);
    const wanted = categoryId || a.category_id;
    if (categoryId && !cats.has(categoryId)) throw badRequest('La categoría elegida no existe o está inactiva.');
    const code = formatCode('ITEM', await nextCodeNumber(client, 'items', 'ITEM'));
    const description = [
      a.brand && `Marca: ${a.brand}`,
      a.serial_number && `No. serie: ${a.serial_number}`,
      `Inventario general: ${a.code}`,
    ].filter(Boolean).join(' · ');
    item = (await client.query(
      `INSERT INTO items (code, name, category_id, description, model, total_qty, available_qty, observations, visible_to_students)
       VALUES ($1, $2, $3, $4, $5, $6, $6, $7, $8) RETURNING *`,
      [code, a.name, cats.has(wanted) ? wanted : null, description, a.model, quantity, a.observations, visible]
    )).rows[0];
    await client.query('UPDATE lab_assets SET loan_item_id = $1, updated_at = NOW() WHERE id = $2', [item.id, a.id]);
    created = true;
  }
  await refreshItemStatus(client, item.id);
  return { item, created };
}

export const assetToLoan = async (req, res, next) => {
  let client;
  try {
    const id = toPositiveInt(req.params.id);
    if (!id) throw notFound('Registro no encontrado.');
    const quantity = toPositiveInt(req.body?.quantity);
    if (!quantity) throw badRequest('Indica cuántas unidades habilitar (1 o más).');
    const visible = parseYesNo(req.body?.visible_to_students, true);

    client = await pool.connect();
    await client.query('BEGIN');
    const a = (await client.query('SELECT * FROM lab_assets WHERE id = $1 AND active = TRUE FOR UPDATE', [id])).rows[0];
    if (!a) throw notFound('Registro no encontrado.');
    const { item, created } = await enableForLoan(client, a, quantity, {
      visible, categoryId: req.body?.category_id ? toPositiveInt(req.body.category_id) || -1 : null,
    });
    await client.query('COMMIT');
    await logAudit(req.user.id, 'asset_to_loan', 'asset', a.id, { asset: a.code, item: item.code, quantity, created });
    res.json({
      created, quantity, item_id: item.id, item_code: item.code, item_total: item.total_qty,
      message: created
        ? `Se creó "${item.code}" en el inventario de préstamos con ${quantity} unidad(es).`
        : `Se sumaron ${quantity} unidad(es) a "${item.code}" (ahora ${item.total_qty}).`,
    });
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    client?.release();
  }
};

/** Exporta lo que se ve en pantalla (mismos filtros) a CSV para Excel. */
export const exportAssets = async (req, res, next) => {
  try {
    const { where, params } = filters(req.query);
    const rows = (await pool.query(`${SELECT} ${where} ORDER BY a.name ASC, a.code ASC`, params)).rows;
    await logAudit(req.user.id, 'export_report', 'report', null, { report: 'assets', ...req.query });
    sendCsv(res, `inventario_general_${new Date().toISOString().slice(0, 10)}.csv`, [
      { header: 'Código', key: 'code' },
      { header: 'Nombre', key: 'name' },
      { header: 'Categoría', key: 'category_name' },
      { header: 'Marca', key: 'brand' },
      { header: 'Modelo', key: 'model' },
      { header: 'Número de serie', key: 'serial_number' },
      { header: 'Número de inventario', key: 'inventory_number' },
      { header: 'Cantidad', key: 'quantity' },
      { header: 'Ubicación', key: 'location' },
      { header: 'Estado', key: (r) => CONDITION_LABEL[r.condition] || r.condition },
      { header: 'Responsable', key: 'responsible' },
      { header: 'Fecha de adquisición', key: 'acquired_at' },
      { header: 'Observaciones', key: 'observations' },
    ], rows);
  } catch (err) { next(err); }
};

/**
 * Importa registros al inventario general desde un CSV/Excel leído por el
 * navegador. Mismas reglas que la importación de préstamos: categorías solo
 * existentes, código vacío → LAB-###, duplicados se omiten o actualizan.
 */
export const importAssets = async (req, res, next) => {
  let client;
  try {
    const { rows, mode } = readImportRequest(req.body);
    client = await pool.connect();
    await client.query('BEGIN');
    const catIds = await activeCategoryIds(client);
    let nextNum = await nextCodeNumber(client, 'lab_assets', PREFIX);
    const seen = new Set();
    const result = { created: 0, updated: 0, reactivated: 0, skipped: 0, to_loan: 0, errors: [] };

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i] || {};
      const row = rowNumber(r, i);
      try {
        const d = await readAssetBody(r, catIds);
        if (!d.category_id) throw badRequest('La fila no tiene una categoría válida.');
        let code = cleanText(r.code, 100);
        if (!code) code = formatCode(PREFIX, nextNum++);
        const key = code.toUpperCase();
        if (seen.has(key)) throw badRequest(`El código "${code}" está repetido en el archivo.`);
        seen.add(key);
        // "Unidades para préstamo" (opcional): cuántas deben quedar en préstamos
        const loanTarget = hasValue(r.loan_qty) ? parseQty(r.loan_qty, 'Las unidades para préstamo', 0) : null;
        let kind;

        await client.query('SAVEPOINT fila');
        try {
          const cur = (await client.query('SELECT id, active FROM lab_assets WHERE code = $1 FOR UPDATE', [code])).rows[0];
          const values = FIELDS.map((f) => d[f]);
          if (!cur) {
            await client.query(
              `INSERT INTO lab_assets (code, ${FIELDS.join(', ')}) VALUES ($1, ${FIELDS.map((_, k) => `$${k + 2}`).join(', ')})`,
              [code, ...values]
            );
            kind = 'created';
          } else if (!cur.active || mode === 'update') {
            if (!cur.active) {
              // Estaba dado de baja: se reactiva con los datos del archivo
              await client.query(
                `UPDATE lab_assets SET ${FIELDS.map((f, k) => `${f}=$${k + 1}`).join(', ')}, active=TRUE, updated_at=NOW()
                 WHERE id=$${FIELDS.length + 1}`,
                [...values, cur.id]
              );
              kind = 'reactivated';
            } else {
              // Actualizar: las celdas vacías conservan el dato que ya estaba
              const keep = FIELDS.map((f) => hasValue(r[f]) ? d[f] : null);
              await client.query(
                `UPDATE lab_assets SET ${FIELDS.map((f, k) => `${f}=COALESCE($${k + 1}, ${f})`).join(', ')}, updated_at=NOW()
                 WHERE id=$${FIELDS.length + 1}`,
                [...keep, cur.id]
              );
              kind = 'updated';
            }
          } else {
            kind = 'skipped';
          }
          // El general manda: nunca menos piezas (ni de baja) que las que están en préstamos
          const a = (await client.query('SELECT * FROM lab_assets WHERE code = $1 FOR UPDATE', [code])).rows[0];
          if (kind !== 'skipped') await checkLoanLink(client, a.id, a);
          if (loanTarget && kind !== 'skipped') {
            const loan = await loanUnits(client, a.id);
            const missing = loanTarget - (loan?.total_qty || 0);
            if (missing > 0) {
              await enableForLoan(client, a, missing, { catIds });
              result.to_loan += missing;
            }
          }
          await client.query('RELEASE SAVEPOINT fila');
          result[kind]++;
        } catch (e) {
          await client.query('ROLLBACK TO SAVEPOINT fila');
          throw e;
        }
      } catch (e) {
        if (!(e instanceof HttpError) && !/^[0-9A-Z]{5}$/.test(e.code || '')) throw e; // solo errores de datos (SQLSTATE)
        result.errors.push({ row, error: e instanceof HttpError ? e.message : 'Dato inválido para la base de datos.' });
      }
    }

    await client.query('COMMIT');
    await logAudit(req.user.id, 'import_assets', 'asset', null, {
      created: result.created, updated: result.updated, reactivated: result.reactivated,
      skipped: result.skipped, to_loan: result.to_loan, errors: result.errors.length,
    });
    res.json(result);
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    if (client) client.release();
  }
};
