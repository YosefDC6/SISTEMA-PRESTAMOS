import pool from '../../config/db.js';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { logAudit } from '../../utils/auditHelper.js';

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
  'form_materials',
  'audit_log'
];

function sqlValue(val) {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (typeof val === 'number') return String(val);
  if (val instanceof Date) return `'${val.toISOString()}'`;
  if (typeof val === 'object') return `'${JSON.stringify(val).replace(/'/g, "''")}'::jsonb`;
  return `'${String(val).replace(/'/g, "''")}'`;
}

/**
 * Genera un archivo SQL completo con la estructura y los datos de todas las tablas.
 * Se escribe en partes (stream) para no armar todo el archivo en memoria.
 * Nota: las imágenes guardadas en disco (carpeta uploads/) no van en este archivo;
 * respáldala aparte.
 */
export const generateBackup = async (req, res, next) => {
  const client = await pool.connect();
  let started = false;
  try {
    // Fotografía consistente de todas las tablas
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');

    const schemaSql = await fs.readFile(path.join(__dirname, '../../db/schema.sql'), 'utf-8');

    const dateStr = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="backup-inventario-${dateStr}.sql"`);
    started = true;

    res.write(`-- ============================================================\n`);
    res.write(`-- RESPALDO COMPLETO DE BASE DE DATOS - LABORATORIO DE REDES\n`);
    res.write(`-- Generado por: ${req.user?.username || 'admin'} (${req.user?.role || 'admin'})\n`);
    res.write(`-- Fecha: ${new Date().toLocaleString('es-MX', { timeZone: 'America/Mexico_City' })}\n`);
    res.write(`-- Las imágenes (carpeta uploads/) se respaldan por separado.\n`);
    res.write(`-- ============================================================\n\n`);
    res.write(`SET statement_timeout = 0;\nSET lock_timeout = 0;\nSET client_encoding = 'UTF8';\n`);
    res.write(`SET standard_conforming_strings = on;\nSET client_min_messages = warning;\n\n`);
    res.write(`BEGIN;\n\n`);

    res.write(`-- ── ELIMINAR TABLAS EXISTENTES ────────────────────────────────\n`);
    for (const table of [...TABLES].reverse()) res.write(`DROP TABLE IF EXISTS ${table} CASCADE;\n`);
    res.write(`\n-- ── CREACIÓN DE ESTRUCTURA ────────────────────────────────────\n`);
    res.write(schemaSql);
    res.write(`\n\n-- ── INSERCIÓN DE DATOS ────────────────────────────────────────\n\n`);

    for (const table of TABLES) {
      res.write(`-- Datos de la tabla: ${table}\n`);
      const { rows, fields } = await client.query(`SELECT * FROM ${table} ORDER BY 1 ASC`);
      if (rows.length === 0) {
        res.write(`-- (Sin registros para ${table})\n\n`);
        continue;
      }
      const columns = fields.map(f => f.name);
      let chunk = '';
      for (const row of rows) {
        chunk += `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(c => sqlValue(row[c])).join(', ')});\n`;
        if (chunk.length > 64 * 1024) { res.write(chunk); chunk = ''; }
      }
      res.write(chunk);
      if (columns.includes('id') && table !== 'schema_migrations') {
        res.write(`SELECT setval(pg_get_serial_sequence('${table}', 'id'), coalesce(max(id), 1), max(id) IS NOT null) FROM ${table};\n`);
      }
      res.write(`\n`);
    }
    res.write(`COMMIT;\n`);

    await client.query('COMMIT');
    await logAudit(req.user?.id, 'BACKUP_DB', 'database', null, {
      username: req.user?.username,
      timestamp: new Date().toISOString()
    });
    res.end();
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (started) {
      // Ya se enviaron cabeceras: se marca el archivo como incompleto y se corta.
      res.write(`\n-- ERROR: el respaldo quedó incompleto (${err.message}). No lo uses.\nROLLBACK;\n`);
      res.end();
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
      `SELECT created_at FROM audit_log WHERE action = 'BACKUP_DB' ORDER BY created_at DESC LIMIT 1`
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
      totalRows,
      stats
    });
  } catch (err) {
    next(err);
  }
};
