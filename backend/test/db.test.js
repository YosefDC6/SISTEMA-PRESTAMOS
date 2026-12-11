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

let pool, runMigrations, migrations, importItems, counts;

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
