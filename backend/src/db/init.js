import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import pool from '../config/db.js';
import { migrations } from './migrations.js';
import dotenv from 'dotenv';
dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function initDB() {
  const client = await pool.connect();
  try {
    console.log('📦 Inicializando base de datos...');
    const sql = readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    await client.query(sql);
    // schema.sql ya contiene el estado final: se marcan las migraciones como aplicadas.
    for (const m of migrations) {
      await client.query(
        'INSERT INTO schema_migrations (id) VALUES ($1) ON CONFLICT (id) DO NOTHING',
        [m.id]
      );
    }
    console.log('✅ Schema creado correctamente.');
  } catch (err) {
    console.error('❌ Error al inicializar la base de datos:', err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

initDB();
