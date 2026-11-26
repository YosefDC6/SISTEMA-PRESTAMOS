// Ejecutor de migraciones.
//   - Desde el servidor: app.js llama a runMigrations() ANTES de abrir el puerto.
//   - Manualmente:      node src/db/migrate.js
import { fileURLToPath } from 'url';
import pool from '../config/db.js';
import { migrations } from './migrations.js';

export async function runMigrations(db = pool, log = console.log) {
  const client = await db.connect();
  try {
    // Candado para que dos procesos no migren al mismo tiempo
    await client.query('SELECT pg_advisory_lock(727001)');
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id VARCHAR(100) PRIMARY KEY,
        applied_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      )
    `);
    const done = new Set(
      (await client.query('SELECT id FROM schema_migrations')).rows.map((r) => r.id)
    );

    let applied = 0;
    for (const m of migrations) {
      if (done.has(m.id)) continue;
      try {
        await client.query('BEGIN');
        await client.query(m.sql);
        await client.query('INSERT INTO schema_migrations (id) VALUES ($1)', [m.id]);
        await client.query('COMMIT');
        applied++;
        log(`  ✔ Migración aplicada: ${m.id}`);
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Falló la migración ${m.id}: ${err.message}`);
      }
    }
    log(applied ? `✅ ${applied} migración(es) aplicada(s).` : '✅ Base de datos al día.');
  } finally {
    await client.query('SELECT pg_advisory_unlock(727001)').catch(() => {});
    client.release();
  }
}

// Ejecución directa: node src/db/migrate.js
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runMigrations()
    .then(() => pool.end())
    .catch((err) => {
      console.error('❌', err.message);
      pool.end().finally(() => process.exit(1));
    });
}
