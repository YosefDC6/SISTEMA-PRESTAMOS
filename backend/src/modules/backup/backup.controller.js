import pool from '../../config/db.js';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { logAudit } from '../../utils/auditHelper.js';
import { badRequest } from '../../utils/http.js';
import { createBackupCipher } from '../../utils/backupCrypto.js';
import { config as autoConfig, listAutoBackups, runAutoBackup } from './autoBackup.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Orden de dependencias (las tablas referenciadas van primero)
const TABLES = [
  'schema_migrations',
  'users',
  'students',
  'categories',
  'items',
  'lab_assets',
  'orders',
  'order_items',
  'loans',
  'loan_items',
  'returns',
  'return_items',
  'inventory_counts',
  'inventory_count_lines',
  'loan_email_notices',
  'reservations',
  'reservation_items',
  'maintenance_tickets',
  'student_tokens',
  'mail_log',
  'form_materials',
  'staff_devices',
  'student_sessions',
  'staff_sessions',
  'student_notifications',
  'notifications',
  'notif_cursor',
  'notif_low_stock',
  'security_events',
  'audit_log'
];
// login_guard (intentos fallidos) no se respalda: es temporal.

function sqlValue(val) {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (typeof val === 'number') return String(val);
  if (val instanceof Date) return `'${val.toISOString()}'`;
  if (typeof val === 'object') return `'${JSON.stringify(val).replace(/'/g, "''")}'::jsonb`;
  return `'${String(val).replace(/'/g, "''")}'`;
}

/**
 * Genera un archivo SQL completo con la estructura y los datos de todas las tablas,
 * CIFRADO con la clave que escribe el admin (trae los datos de los alumnos y las
 * contraseñas cifradas). Se descifra con: npm run descifrar-respaldo -- archivo
 * Se escribe en partes (stream) para no armar todo el archivo en memoria.
 * Nota: las imágenes guardadas en disco (carpeta uploads/) no van en este archivo;
 * respáldala aparte.
 */
/**
 * Escribe el respaldo completo (estructura + datos) en "out" ({ write, end }).
 * Lo usan la descarga desde la app y el respaldo automático.
 */
export async function writeBackup(client, out, who = 'admin') {
  // Fotografía consistente de todas las tablas
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    const schemaSql = await fs.readFile(path.join(__dirname, '../../db/schema.sql'), 'utf-8');
    out.write(`-- ============================================================\n`);
    out.write(`-- RESPALDO COMPLETO DE BASE DE DATOS - LABORATORIO DE REDES\n`);
    out.write(`-- Generado por: ${who}\n`);
    out.write(`-- Fecha: ${new Date().toLocaleString('es-MX', { timeZone: 'America/Mexico_City' })}\n`);
    out.write(`-- Las imágenes (carpeta uploads/) se respaldan por separado.\n`);
    out.write(`-- ============================================================\n\n`);
    out.write(`SET statement_timeout = 0;\nSET lock_timeout = 0;\nSET client_encoding = 'UTF8';\n`);
    out.write(`SET standard_conforming_strings = on;\nSET client_min_messages = warning;\n\n`);
    out.write(`BEGIN;\n\n`);

    out.write(`-- ── ELIMINAR TABLAS EXISTENTES ────────────────────────────────\n`);
    for (const table of [...TABLES].reverse()) out.write(`DROP TABLE IF EXISTS ${table} CASCADE;\n`);
    out.write(`\n-- ── CREACIÓN DE ESTRUCTURA ────────────────────────────────────\n`);
    out.write(schemaSql);
    out.write(`\n\n-- ── INSERCIÓN DE DATOS ────────────────────────────────────────\n\n`);

    for (const table of TABLES) {
      out.write(`-- Datos de la tabla: ${table}\n`);
      // schema.sql trae algunas filas iniciales (p. ej. form_materials): se quitan
      // para que no choquen con las del respaldo
      out.write(`DELETE FROM ${table};\n`);
      const { rows, fields } = await client.query(`SELECT * FROM ${table} ORDER BY 1 ASC`);
      if (rows.length === 0) {
        out.write(`-- (Sin registros para ${table})\n\n`);
        continue;
      }
      const columns = fields.map(f => f.name);
      let chunk = '';
      for (const row of rows) {
        chunk += `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(c => sqlValue(row[c])).join(', ')});\n`;
        if (chunk.length > 64 * 1024) { out.write(chunk); chunk = ''; }
      }
      out.write(chunk);
      if (columns.includes('id') && table !== 'schema_migrations') {
        out.write(`SELECT setval(pg_get_serial_sequence('${table}', 'id'), coalesce(max(id), 1), max(id) IS NOT null) FROM ${table};\n`);
      }
      out.write(`\n`);
    }
    out.write(`COMMIT;\n`);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  }
}

export const generateBackup = async (req, res, next) => {
  const password = String(req.body?.password || '');
  if (password.length < 8) return next(badRequest('Escribe una clave de al menos 8 caracteres para proteger la copia.'));
  if (password !== String(req.body?.password_confirm || '')) return next(badRequest('Las dos claves no coinciden.'));
  const client = await pool.connect();
  let out = null;
  try {
    const dateStr = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="respaldo-inventario-${dateStr}.sql.cifrado"`);
    // Todo lo que se escribe pasa por el cifrado; al final va la etiqueta de integridad
    const { header, cipher } = createBackupCipher(password);
    res.write(header);
    cipher.on('data', (chunk) => res.write(chunk));
    cipher.on('end', () => res.end(cipher.getAuthTag()));
    out = { write: (s) => cipher.write(s), end: () => cipher.end() };

    await writeBackup(client, out, `${req.user?.username || 'admin'} (${req.user?.role || 'admin'})`);
    await logAudit(req.user?.id, 'BACKUP_DB', 'database', null, {
      username: req.user?.username,
      timestamp: new Date().toISOString()
    });
    out.end();
  } catch (err) {
    if (out) {
      // Ya se enviaron cabeceras: se marca el archivo como incompleto y se corta.
      out.write(`\n-- ERROR: el respaldo quedó incompleto (${err.message}). No lo uses.\nROLLBACK;\n`);
      out.end();
    } else {
      next(err);
    }
  } finally {
    client.release();
  }
};

/**
 * Retorna información estadística de la base de datos para la UI.
 */
export const getBackupInfo = async (req, res, next) => {
  try {
    const lastBackupQuery = await pool.query(
      `SELECT created_at FROM audit_log WHERE action IN ('BACKUP_DB', 'BACKUP_DB_AUTO') ORDER BY created_at DESC LIMIT 1`
    );
    const lastBackup = lastBackupQuery.rows[0]?.created_at || null;

    const stats = [];
    let totalRows = 0;
    for (const table of TABLES) {
      if (table === 'schema_migrations') continue;
      const countResult = await pool.query(`SELECT COUNT(*) as count FROM ${table}`);
      const count = parseInt(countResult.rows[0].count, 10);
      stats.push({ table, count });
      totalRows += count;
    }

    res.json({
      database: process.env.DB_NAME || 'lab_inventory',
      host: process.env.DB_HOST || 'localhost',
      lastBackup,
      tableCount: stats.length,
      auto: await autoInfo(),
      totalRows,
      stats
    });
  } catch (err) {
    next(err);
  }
};

async function autoInfo() {
  const cfg = autoConfig();
  const files = await listAutoBackups(cfg.dir);
  const fail = await pool.query(
    `SELECT created_at, detail->>'error' AS error FROM audit_log
      WHERE action = 'BACKUP_DB_AUTO_FAILED' ORDER BY created_at DESC LIMIT 1`);
  const lastFail = fail.rows[0] || null;
  return {
    enabled: cfg.enabled,
    dir: cfg.dir,
    keep: cfg.keep,
    hour: cfg.hour,
    encrypted: !!cfg.password,
    count: files.length,
    totalSize: files.reduce((a, f) => a + f.size, 0),
    files: files.slice(0, 10),
    // El último fallo solo importa si es más nuevo que la última copia buena
    lastError: lastFail && (!files[0] || new Date(lastFail.created_at) > new Date(files[0].created_at)) ? lastFail : null,
  };
}

/** Hace la copia automática en este momento (botón "Hacer copia ahora"). */
export const runAutoBackupNow = async (req, res, next) => {
  try {
    const r = await runAutoBackup({ who: `${req.user?.username || 'admin'} (botón)` });
    res.json({ ...r, auto: await autoInfo() });
  } catch (err) {
    if (/Ya se está/.test(err.message)) return next(badRequest(err.message));
    next(err);
  }
};
