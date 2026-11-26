import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { rateLimit } from 'express-rate-limit';
import pool from './config/db.js';
import { runMigrations } from './db/migrate.js';
import { isAllowedOrigin, parseOriginList } from './utils/cors.js';
import { UPLOADS_DIR, UPLOADS_URL } from './utils/images.js';
import authRoutes from './modules/auth/auth.routes.js';
import usersRoutes from './modules/users/users.routes.js';
import categoriesRoutes from './modules/categories/categories.routes.js';
import inventoryRoutes from './modules/inventory/inventory.routes.js';
import loansRoutes from './modules/loans/loans.routes.js';
import returnsRoutes from './modules/returns/returns.routes.js';
import auditRoutes from './modules/audit/audit.routes.js';
import studentsRoutes from './modules/students/students.routes.js';
import ordersRoutes from './modules/orders/orders.routes.js';
import backupRoutes from './modules/backup/backup.routes.js';
import reportsRoutes from './modules/reports/reports.routes.js';
import { errorHandler } from './middleware/errorHandler.js';

dotenv.config();

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) {
  console.error('❌ JWT_SECRET no está configurado o es demasiado corto (mínimo 16 caracteres). Revisa el archivo .env');
  process.exit(1);
}

const app = express();
const PORT = process.env.PORT || 3001;

// Si el backend corre detrás de un proxy (nginx, Vite), el rate limit necesita la IP real
if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : process.env.TRUST_PROXY);
app.disable('x-powered-by');

// ── CORS: orígenes de CORS_ORIGINS o, si no se define, solo red local ──
const allowList = parseOriginList(process.env.CORS_ORIGINS);
app.use(cors({
  origin: (origin, callback) => callback(null, isAllowedOrigin(origin, allowList)),
  credentials: true,
  exposedHeaders: ['X-Total-Count', 'Content-Disposition'],
}));

// Cabeceras básicas de seguridad (sin dependencias extra)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

// ── Límites de intentos ────────────────────────────────────────────
const tooMany = { error: 'Demasiados intentos. Intenta de nuevo en 15 minutos.' };
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, message: tooMany, standardHeaders: true, legacyHeaders: false });
const studentLoginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, message: tooMany, standardHeaders: true, legacyHeaders: false });
const studentSignupLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 10, message: { error: 'Demasiados registros desde este equipo. Intenta más tarde.' }, standardHeaders: true, legacyHeaders: false });
const studentResetLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 5, message: tooMany, standardHeaders: true, legacyHeaders: false });

app.use('/api/auth/login', authLimiter);
app.use('/api/students/login', studentLoginLimiter);
app.use('/api/students/register', studentSignupLimiter);
app.use('/api/students/request-reset', studentResetLimiter);

// ── Imágenes subidas (artículos y avatares) ────────────────────────
app.use(UPLOADS_URL, express.static(UPLOADS_DIR, {
  maxAge: '7d',
  fallthrough: false,
  setHeaders: (res) => res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'"),
}));

// ── Rutas ───────────────────────────────────────────────────────────
app.use('/api/auth', authRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/categories', categoriesRoutes);
app.use('/api/items', inventoryRoutes);
app.use('/api/loans', loansRoutes);
app.use('/api/returns', returnsRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/students', studentsRoutes);
app.use('/api/orders', ordersRoutes);
app.use('/api/backup', backupRoutes);
app.use('/api/reports', reportsRoutes);

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', db: 'ok', time: new Date() });
  } catch {
    res.status(503).json({ status: 'error', db: 'unreachable', time: new Date() });
  }
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta no encontrada.' }));
app.use(errorHandler);

// Las migraciones corren ANTES de aceptar peticiones; si fallan, no arranca.
async function start() {
  try {
    console.log(`📋 Base de datos: ${process.env.DB_NAME} @ ${process.env.DB_HOST}`);
    await runMigrations();
  } catch (err) {
    console.error('❌ No se pudieron aplicar las migraciones:', err.message);
    process.exit(1);
  }
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Servidor corriendo en http://localhost:${PORT} (y disponible en la red local)`);
    if (!allowList.length) console.log('🔒 CORS: solo localhost y red local (define CORS_ORIGINS para restringir más).');
  });
}

start();

export default app;
