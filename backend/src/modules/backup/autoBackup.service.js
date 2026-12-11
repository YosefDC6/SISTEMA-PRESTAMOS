// Respaldo automático diario.
//
// Una vez al día (la primera revisión después de BACKUP_HOUR, o al arrancar si
// hoy no se ha hecho) guarda una copia completa de la base de datos en
// BACKUP_DIR y deja solo las últimas BACKUP_KEEP. También copia las fotos
// nuevas a BACKUP_DIR/fotos para que no se pierdan si falla el disco del sistema.
//
// Si en el .env hay BACKUP_PASSWORD, las copias salen cifradas (.sql.cifrado,
// se abren con "npm run descifrar-respaldo"); si no, salen como .sql normal.
import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import pool from '../../config/db.js';
import { writeBackup } from './backup.controller.js';
import { createBackupCipher } from '../../utils/backupCrypto.js';
import { logAudit } from '../../utils/auditHelper.js';
import { UPLOADS_DIR, PRIVATE_DIR } from '../../utils/images.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const off = (v) => ['off', 'false', '0', 'no'].includes(String(v || '').trim().toLowerCase());
export const config = () => ({
  enabled: !off(process.env.AUTO_BACKUP),
  dir: process.env.BACKUP_DIR ? path.resolve(process.env.BACKUP_DIR) : path.resolve(__dirname, '../../../respaldos'),
  keep: Math.max(1, parseInt(process.env.BACKUP_KEEP, 10) || 30),
  hour: Math.min(23, Math.max(0, parseInt(process.env.BACKUP_HOUR ?? '2', 10) || 0)),
  password: process.env.BACKUP_PASSWORD || '',
});

const NAME_RE = /^respaldo-auto-(\d{4}-\d{2}-\d{2})_(\d{6})\.sql(\.cifrado)?$/;
const localDay = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/** Copias automáticas que hay en la carpeta, de la más nueva a la más vieja. */
export async function listAutoBackups(dir = config().dir) {
  let names = [];
  try { names = await fsp.readdir(dir); } catch { return []; }
  const out = [];
  for (const name of names) {
    const m = NAME_RE.exec(name);
    if (!m) continue;
    try {
      const st = await fsp.stat(path.join(dir, name));
      out.push({ name, day: m[1], size: st.size, created_at: st.mtime.toISOString(), encrypted: !!m[3] });
    } catch { /* se borró mientras se leía */ }
  }
  return out.sort((a, b) => b.name.localeCompare(a.name));
}

/** Copia a destino los archivos que aún no están (o cambiaron de tamaño). Devuelve cuántos copió. */
async function mirror(src, dst) {
  let copied = 0;
  let entries;
  try { entries = await fsp.readdir(src, { withFileTypes: true }); } catch { return 0; }
  await fsp.mkdir(dst, { recursive: true });
  for (const e of entries) {
    const a = path.join(src, e.name);
    const b = path.join(dst, e.name);
    if (e.isDirectory()) { copied += await mirror(a, b); continue; }
    if (!e.isFile()) continue;
    try {
      const [sa, sb] = await Promise.all([fsp.stat(a), fsp.stat(b).catch(() => null)]);
      if (sb && sb.size === sa.size) continue;
      await fsp.copyFile(a, b);
      copied++;
    } catch { /* un archivo que no se pudo copiar no detiene el resto */ }
  }
  return copied;
}

let running = false;

/** Hace una copia ahora. Devuelve { name, size, removed, photos }. */
export async function runAutoBackup({ who = 'respaldo automático' } = {}) {
  if (running) throw new Error('Ya se está haciendo una copia.');
  running = true;
  const cfg = config();
  const now = new Date();
  const hhmm = [now.getHours(), now.getMinutes(), now.getSeconds()].map((n) => String(n).padStart(2, "0")).join("");
  const name = `respaldo-auto-${localDay(now)}_${hhmm}.sql${cfg.password ? '.cifrado' : ''}`;
  const final = path.join(cfg.dir, name);
  const tmp = `${final}.parcial`;
  const client = await pool.connect();
  try {
    await fsp.mkdir(cfg.dir, { recursive: true });
    const file = fs.createWriteStream(tmp);
    const done = new Promise((resolve, reject) => { file.on('finish', resolve); file.on('error', reject); });
    let out;
    if (cfg.password) {
      const { header, cipher } = createBackupCipher(cfg.password);
      file.write(header);
      cipher.on('data', (c) => file.write(c));
      cipher.on('end', () => file.end(cipher.getAuthTag()));
      out = { write: (s) => cipher.write(s), end: () => cipher.end() };
    } else {
      out = { write: (s) => file.write(s), end: () => file.end() };
    }
    try {
      await writeBackup(client, out, who);
    } finally {
      out.end();
      await done;
    }
    // Solo cuando quedó completa se le pone el nombre final
    await fsp.rename(tmp, final);
    const { size } = await fsp.stat(final);

    // Se quedan las últimas N
    const all = await listAutoBackups(cfg.dir);
    let removed = 0;
    for (const old of all.slice(cfg.keep)) {
      await fsp.unlink(path.join(cfg.dir, old.name)).catch(() => {});
      removed++;
    }

    const photos = (await mirror(UPLOADS_DIR, path.join(cfg.dir, 'fotos', 'uploads')))
      + (await mirror(PRIVATE_DIR, path.join(cfg.dir, 'fotos', 'private_uploads')));

    await logAudit(null, 'BACKUP_DB_AUTO', 'database', null, { file: name, size, removed, photos });
    return { name, size, removed, photos };
  } catch (err) {
    await fsp.unlink(tmp).catch(() => {});
    await logAudit(null, 'BACKUP_DB_AUTO_FAILED', 'database', null, { error: err.message });
    throw err;
  } finally {
    client.release();
    running = false;
  }
}

/** ¿Toca hacer la copia de hoy? */
async function due() {
  const cfg = config();
  if (!cfg.enabled) return false;
  const now = new Date();
  if (now.getHours() < cfg.hour) {
    // Antes de la hora: solo si ayer tampoco se hizo (el servidor estuvo apagado)
    const last = (await listAutoBackups(cfg.dir))[0];
    const yesterday = localDay(new Date(now.getTime() - 86400000));
    return !last || last.day < yesterday;
  }
  const last = (await listAutoBackups(cfg.dir))[0];
  return !last || last.day < localDay(now);
}

async function tick() {
  try {
    if (!(await due())) return;
    const r = await runAutoBackup();
    console.log(`💾 Copia automática guardada: ${r.name} (${(r.size / 1024 / 1024).toFixed(1)} MB)`);
  } catch (err) {
    console.error('⚠️  No se pudo hacer la copia automática:', err.message);
  }
}

export function startAutoBackup() {
  const cfg = config();
  if (!cfg.enabled) { console.log('💾 Copias automáticas apagadas (AUTO_BACKUP=off).'); return; }
  console.log(`💾 Copias automáticas en ${cfg.dir} (diarias, se guardan las últimas ${cfg.keep}${cfg.password ? ', cifradas' : ''}).`);
  // Al arrancar se espera un poco para no competir con el inicio; luego cada 30 min
  setTimeout(tick, 90 * 1000).unref();
  setInterval(tick, 30 * 60 * 1000).unref();
}
