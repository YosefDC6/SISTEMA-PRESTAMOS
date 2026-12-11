// Pruebas con base de datos de verdad: esquema, migraciones, importador y conteo.
//
// No corren con un simple "npm test" porque necesitan PostgreSQL. Para correrlas:
//   TEST_PG_URL=postgres://postgres:CLAVE@localhost:5432/postgres npm test
// Crean una base temporal (lab_prueba_…), la usan y la borran al final.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';

const URL_ADMIN = process.env.TEST_PG_URL;
const skip = !URL_ADMIN && 'define TEST_PG_URL para correr las pruebas con base de datos';
const DB = `lab_prueba_${process.pid}`;
const __dirname = path.dirname(fileURLToPath(import.meta.url));

let pool, runMigrations, migrations, importItems, counts, reservations, maintenance, loans, returns, lateness;

/** Llama un controlador de Express y devuelve { status, body }. */
function call(handler, { body = {}, params = {}, query = {}, user = { id: 1, role: 'admin', username: 'admin' } } = {}) {
  return new Promise((resolve) => {
    let status = 200;
    const res = {
      status(s) { status = s; return res; },
      json(b) { resolve({ status, body: b }); },
      setHeader() {}, send(b) { resolve({ status, body: b }); },
    };
    handler({ body, params, query, user, headers: {}, ip: '127.0.0.1' }, res,
      (err) => resolve({ status: err?.status || 500, body: { error: err?.message } }));
  });
}

before(async () => {
  if (skip) return;
  const admin = new pg.Client({ connectionString: URL_ADMIN });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${DB}`);
  await admin.query(`CREATE DATABASE ${DB}`);
  await admin.end();
  // El pool del sistema lee estas variables al importarse
  const u = new URL(URL_ADMIN);
  Object.assign(process.env, {
    DB_HOST: u.hostname, DB_PORT: u.port || '5432', DB_USER: decodeURIComponent(u.username),
    DB_PASSWORD: decodeURIComponent(u.password), DB_NAME: DB,
  });
  pool = (await import('../src/config/db.js')).default;
  ({ runMigrations } = await import('../src/db/migrate.js'));
  ({ migrations } = await import('../src/db/migrations.js'));
  ({ importItems } = await import('../src/modules/inventory/inventory.controller.js'));
  counts = await import('../src/modules/counts/counts.controller.js');
  reservations = await import('../src/modules/reservations/reservations.controller.js');
  maintenance = await import('../src/modules/maintenance/maintenance.controller.js');
  loans = await import('../src/modules/loans/loans.controller.js');
  returns = await import('../src/modules/returns/returns.controller.js');
  lateness = await import('../src/utils/lateness.js');

  await pool.query(fs.readFileSync(path.join(__dirname, '../src/db/schema.sql'), 'utf8'));
  for (const m of migrations) await pool.query('INSERT INTO schema_migrations (id) VALUES ($1) ON CONFLICT DO NOTHING', [m.id]);
  await pool.query(`INSERT INTO users (id, username, password_hash, full_name, role) VALUES (1, 'admin', 'x', 'Admin', 'admin')
                    ON CONFLICT DO NOTHING`);
});

after(async () => {
  if (skip) return;
  await pool.end();
  const admin = new pg.Client({ connectionString: URL_ADMIN });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${DB}`);
  await admin.end();
});

test('schema.sql ya trae todas las migraciones (no queda ninguna pendiente)', { skip }, async () => {
  const log = [];
  await runMigrations(pool, (m) => log.push(m));
  assert.deepEqual(log, ['✅ Base de datos al día.']);
});

test('cada migración se puede volver a correr sin romper nada (idempotente)', { skip }, async () => {
  const c = await pool.connect();
  try {
    for (const m of migrations) {
      await c.query('BEGIN');
      try {
        await c.query(m.sql);
      } catch (err) {
        assert.fail(`La migración ${m.id} falla si se corre dos veces: ${err.message}`);
      } finally {
        await c.query('ROLLBACK');
      }
    }
  } finally { c.release(); }
});

test('importador: crea, rechaza filas malas y en modo actualizar respeta celdas vacías', { skip }, async () => {
  const cat = (await pool.query(`INSERT INTO categories (name) VALUES ('Cables prueba') RETURNING id`)).rows[0].id;
  let r = await call(importItems, { body: { rows: [
    { _row: 2, name: 'Cable consola', code: 'T-001', total_qty: '10', category_id: cat, lendable: 'sí', model: 'RJ45' },
    { _row: 3, name: 'Switch', total_qty: '2', lendable: 'no' },
    { _row: 4, name: 'Repetido', code: 't-001', total_qty: '1' },
    { _row: 5, name: '', total_qty: '1' },
    { _row: 6, name: 'Cantidad mala', total_qty: '-3' },
  ] } });
  assert.equal(r.status, 200);
  assert.equal(r.body.created, 2);
  assert.equal(r.body.lendable, 1);
  assert.deepEqual(r.body.errors.map((e) => e.row), [4, 5, 6]);
  const sw = (await pool.query(`SELECT code, lendable, visible_to_students FROM items WHERE name = 'Switch'`)).rows[0];
  assert.match(sw.code, /^ITEM-\d+/);
  assert.equal(sw.lendable, false);
  assert.equal(sw.visible_to_students, false);

  // Sin modo actualizar, lo que ya existe se salta
  r = await call(importItems, { body: { rows: [{ name: 'Cable consola', code: 'T-001', total_qty: '99' }] } });
  assert.equal(r.body.skipped, 1);

  // Modo actualizar: cambia la cantidad y conserva el modelo (celda vacía)
  r = await call(importItems, { body: { mode: 'update', rows: [{ name: 'Cable consola', code: 'T-001', total_qty: '12', model: '' }] } });
  assert.equal(r.body.updated, 1);
  const it = (await pool.query(`SELECT total_qty, available_qty, model, lendable FROM items WHERE code = 'T-001'`)).rows[0];
  assert.deepEqual(it, { total_qty: 12, available_qty: 12, model: 'RJ45', lendable: true });
});

test('conteo: escanear, terminar y ajustar el inventario una sola vez', { skip }, async () => {
  let r = await call(counts.startCount, { body: {} });
  assert.ok([200, 201].includes(r.status), `inició el conteo (${r.status})`);
  const id = r.body.id ?? r.body.count?.id;
  assert.ok(id, 'el conteo se creó');
  assert.equal((await call(counts.startCount, { body: {} })).status, 409, 'solo un conteo abierto');

  for (let k = 0; k < 3; k++) await call(counts.scan, { params: { id }, body: { code: '*t-001*' } });
  r = await call(counts.scan, { params: { id }, body: { code: 'NO-EXISTE' } });
  assert.equal(r.status, 404);

  r = await call(counts.closeCount, { params: { id } });
  assert.equal(r.status, 200);
  const line = r.body.lines.find((l) => l.code === 'T-001');
  assert.equal(line.counted_qty, 3);
  assert.equal(line.expected_qty, 12);

  r = await call(counts.applyCount, { params: { id } });
  assert.equal(r.status, 200);
  const it = (await pool.query(`SELECT total_qty, available_qty FROM items WHERE code = 'T-001'`)).rows[0];
  assert.deepEqual(it, { total_qty: 3, available_qty: 3 });
  assert.equal((await call(counts.applyCount, { params: { id } })).status, 400, 'no se aplica dos veces');
});

test('reservas: apartan material y no dejan prestarlo si choca', { skip }, async () => {
  const id = (await pool.query(`INSERT INTO items (code, name, total_qty, available_qty, lendable) VALUES ('R-1', 'Router reserva', 10, 10, TRUE) RETURNING id`)).rows[0].id;
  const t0 = new Date(Date.now() + 26 * 3600e3), t1 = new Date(Date.now() + 29 * 3600e3);
  let r = await call(reservations.createReservation, { body: { requester: 'Prof. Prueba', starts_at: t0, ends_at: t1, items: [{ item_id: id, quantity: 8 }] } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  r = await call(reservations.createReservation, { body: { requester: 'Otro', starts_at: t0, ends_at: t1, items: [{ item_id: id, quantity: 3 }] } });
  assert.equal(r.status, 400, 'no alcanza para la segunda');
  // Un préstamo que regresa después de que empieza la reserva: solo caben 2
  const due = new Date(Date.now() + 30 * 3600e3);
  r = await call(loans.createLoan, { body: { student_id: '123456', classroom: 'A', due_date: due, items: [{ item_id: id, quantity: 3 }] } });
  assert.equal(r.status, 400);
  r = await call(loans.createLoan, { body: { student_id: '123456', classroom: 'A', due_date: due, items: [{ item_id: id, quantity: 2 }] } });
  assert.equal(r.status, 201);
  // Uno que regresa antes de la reserva no choca
  r = await call(loans.createLoan, { body: { student_id: '123456', classroom: 'A', due_date: new Date(Date.now() + 3 * 3600e3), items: [{ item_id: id, quantity: 8 }] } });
  assert.equal(r.status, 201);
});

test('mantenimiento: una devolución dañada abre un pendiente y al repararla vuelve a disponible', { skip }, async () => {
  const id = (await pool.query(`INSERT INTO items (code, name, total_qty, available_qty, lendable) VALUES ('M-1', 'Switch mant', 3, 3, TRUE) RETURNING id`)).rows[0].id;
  const loan = await call(loans.createLoan, { body: { student_id: '654321', classroom: 'B', items: [{ item_id: id, quantity: 2 }] } });
  const li = (await pool.query('SELECT id FROM loan_items WHERE loan_id = $1', [loan.body.id])).rows[0].id;
  let r = await call(returns.registerReturn, { body: { loan_id: loan.body.id, notes: 'Puerto quemado', items: [{ loan_item_id: li, quantity_returned: 2, condition: 'damaged' }] } });
  assert.equal(r.status, 201);
  const t = (await pool.query(`SELECT * FROM maintenance_tickets WHERE item_id = $1 AND status = 'open'`, [id])).rows;
  assert.equal(t.length, 1);
  assert.equal(t[0].quantity, 2);
  assert.match(t[0].problem, /Puerto quemado/);
  r = await call(maintenance.resolveTicket, { params: { id: t[0].id }, body: { action: 'repaired', resolution: 'Se cambió' } });
  assert.equal(r.status, 200);
  const it = (await pool.query('SELECT available_qty, damaged_qty FROM items WHERE id = $1', [id])).rows[0];
  assert.deepEqual(it, { available_qty: 3, damaged_qty: 0 });
});

test('retrasos: con 3 devoluciones tarde se bloquea y al perdonar se quita', { skip }, async () => {
  const sid = (await pool.query(`INSERT INTO students (control_number, full_name, password_hash) VALUES ('99990001', 'Alumno Tarde', 'x') RETURNING id`)).rows[0].id;
  for (let k = 1; k <= 3; k++) {
    const lid = (await pool.query(
      `INSERT INTO loans (student_id, student_db_id, classroom, status, due_date) VALUES ('99990001', $1, 'A', 'returned', NOW() - ($2 || ' days')::interval) RETURNING id`,
      [sid, k * 3])).rows[0].id;
    await pool.query(`INSERT INTO returns (loan_id, created_at) VALUES ($1, NOW() - ($2 || ' days')::interval + INTERVAL '1 hour')`, [lid, k * 3]);
  }
  let info = await lateness.lateInfo(pool, sid);
  assert.equal(info.late_count, 3);
  assert.ok(info.blocked_until, 'queda bloqueado');
  await pool.query('UPDATE students SET late_forgiven_at = NOW() WHERE id = $1', [sid]);
  info = await lateness.lateInfo(pool, sid);
  assert.equal(info.late_count, 0);
  assert.equal(info.blocked_until, null);
});

test('sesión: cambiar la vista o la red es la misma persona; cambiar las dos a la vez se rechaza', { skip }, async () => {
  process.env.JWT_SECRET ||= 'secreto-de-prueba-para-las-sesiones-1234567890';
  const { authenticateStudent } = await import('../src/middleware/authenticateStudent.js');
  const { startStudentSession } = await import('../src/modules/students/studentSessions.js');
  const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
  const IPH = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
  const st = (await pool.query(`INSERT INTO students (control_number, full_name, password_hash) VALUES ('99990077', 'Sesion Prueba', 'x') RETURNING *`)).rows[0];
  const token = await startStudentSession({ headers: { 'user-agent': WIN }, ip: '192.168.1.70' }, st, false);
  const hit = (ua, ip) => new Promise((resolve) => {
    const res = { append() {}, status: (c) => ({ json: () => resolve(c) }) };
    authenticateStudent({ headers: { authorization: `Bearer ${token}`, 'user-agent': ua }, ip }, res, () => resolve(200));
  });
  assert.equal(await hit(IPH, '192.168.1.70'), 200, 'vista de celular en la misma red');
  assert.equal(await hit(WIN, '10.0.0.5'), 200, 'mismo navegador en otra red');
  assert.equal(await hit(IPH, '172.20.0.9'), 401, 'otro navegador y otra red');
  assert.equal(await hit(WIN, '10.0.0.5'), 401, 'la sesión copiada queda cerrada');
});

test('sesión: otro navegador en la misma red sí se rechaza (no es la vista de celular)', { skip }, async () => {
  process.env.JWT_SECRET ||= 'secreto-de-prueba-para-las-sesiones-1234567890';
  const { authenticateStudent } = await import('../src/middleware/authenticateStudent.js');
  const { startStudentSession } = await import('../src/modules/students/studentSessions.js');
  const IPH = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
  const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
  const FF = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0';
  const st = (await pool.query(`SELECT * FROM students WHERE control_number = '99990077'`)).rows[0];
  const hit = (token, ua, ip) => new Promise((resolve) => {
    const res = { append() {}, status: (c) => ({ json: () => resolve(c) }) };
    authenticateStudent({ headers: { authorization: `Bearer ${token}`, 'user-agent': ua }, ip }, res, () => resolve(200));
  });
  // Sesión abierta en vista de celular (F12) y luego vista normal: misma persona
  const t1 = await startStudentSession({ headers: { 'user-agent': IPH }, ip: '192.168.1.70' }, st, false);
  assert.equal(await hit(t1, WIN, '192.168.1.70'), 200);
  // Copiar la sesión a Firefox en la misma red: se rechaza
  const t2 = await startStudentSession({ headers: { 'user-agent': WIN }, ip: '192.168.1.70' }, st, false);
  assert.equal(await hit(t2, FF, '192.168.1.70'), 401);
});
