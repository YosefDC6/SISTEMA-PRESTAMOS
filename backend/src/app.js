import express from 'express';
import http from 'http';
import https from 'https';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import cors from 'cors';
import dotenv from 'dotenv';
import { rateLimit } from 'express-rate-limit';
import pool from './config/db.js';
import { runMigrations } from './db/migrate.js';
import { isAllowedOrigin, parseOriginList } from './utils/cors.js';
import { UPLOADS_DIR, UPLOADS_URL } from './utils/images.js';
import { iniciarMdns, ipsLocales } from './utils/mdns.js';
import { ensureCerts, fingerprint } from './utils/certs.js';
import { HTTPS_WANTED, HTTPS_PORT, setHttpsActive, httpsActive, labCaPem, secureInfo } from './utils/secure.js';
import { startLoginGuardStore } from './utils/loginGuardStore.js';
import { checkOrigin, sqlInjectionFilter, sanitizeInput } from './middleware/inputGuard.js';
import { PUBLIC, viaPublicHost } from './utils/publicUrl.js';
import { logSecurityEvent, onceEvery, ipOf, pruneSecurityEvents } from './utils/securityEvents.js';
import securityRoutes from './modules/security/security.routes.js';
import { createNotifications } from './modules/notifications/notifications.service.js';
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
import paperRoutes from './modules/paper/paper.routes.js';
import notificationsRoutes from './modules/notifications/notifications.routes.js';
import devicesRoutes from './modules/devices/devices.routes.js';
import countsRoutes from './modules/counts/counts.routes.js';
import { authenticate } from './middleware/authenticate.js';
import { authorize } from './middleware/authorize.js';
import { startNotifications } from './modules/notifications/notifications.service.js';
import { startAutoBackup } from './modules/backup/autoBackup.service.js';
import { startMailNotices, mailConfig } from './modules/mail/mail.service.js';
import { setLocalBase } from './utils/baseUrl.js';
import mailRoutes from './modules/mail/mail.routes.js';
import reservationsRoutes from './modules/reservations/reservations.routes.js';
import maintenanceRoutes from './modules/maintenance/maintenance.routes.js';
import { errorHandler } from './middleware/errorHandler.js';

dotenv.config();

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) {
  console.error('❌ JWT_SECRET no está configurado o es demasiado corto (mínimo 16 caracteres). Revisa el archivo .env');
  process.exit(1);
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT) || 3001;
// 0.0.0.0 = se abre también desde otros equipos y celulares de la red local.
// HOST=127.0.0.1 en el .env = solo desde esta computadora.
const HOST = process.env.HOST || '0.0.0.0';
const ABIERTO_A_RED = ['0.0.0.0', '::'].includes(HOST);

// Además del puerto principal, se escucha en el 80 (el normal de las páginas
// web) para que la dirección quede sin número: http://prestamos.local
// Así, si el navegador del celular intenta https primero, falla al instante y
// regresa solo a http (con :3001 algunos navegadores se quedan en el error
// "no puede proporcionar una conexión segura"). PUERTO_80=no lo apaga.
const QUIERE_PUERTO_80 = ABIERTO_A_RED && PORT !== 80
  && !['no', '0', 'false', 'apagado', 'off'].includes(String(process.env.PUERTO_80 ?? 'si').trim().toLowerCase());
let puerto80 = false; // ¿se pudo abrir?
const conPuerto = (host, port = PORT) => (port === 80 ? `http://${host}` : `http://${host}:${port}`);

// Nombre fijo en la red local (utils/mdns.js): http://prestamos.local:3001
// sin importar la IP. Solo cuando el servidor se abre a la red.
const MDNS_NOMBRE = (() => {
  const v = String(process.env.MDNS_NOMBRE ?? 'prestamos').trim().toLowerCase().replace(/\.local$/, '');
  if (['', 'no', '0', 'false', 'apagado'].includes(v) || !ABIERTO_A_RED) return null;
  return /^[a-z0-9-]{1,40}$/.test(v) ? `${v}.local` : 'prestamos.local';
})();

// Página ya compilada (npm start la genera en frontend/dist)
const FRONTEND_DIST = process.env.FRONTEND_DIST
  ? path.resolve(process.env.FRONTEND_DIST)
  : path.resolve(__dirname, '../../frontend/dist');
const HAY_FRONTEND = fs.existsSync(path.join(FRONTEND_DIST, 'index.html'));
// Certificados del https del laboratorio (no se suben a git; la llave de la CA no sale de aquí)
const CERTS_DIR = process.env.CERTS_DIR ? path.resolve(process.env.CERTS_DIR) : path.resolve(__dirname, '../certs');

// Proxy de confianza para leer la IP real (límite de intentos). Por defecto
// solo se cree a un proxy en esta misma computadora (nginx, túnel, Vite):
// un equipo de la red no puede falsificar su IP con X-Forwarded-For.
app.set('trust proxy', process.env.TRUST_PROXY
  ? (process.env.TRUST_PROXY === 'true' ? 1 : process.env.TRUST_PROXY)
  : 'loopback');
app.disable('x-powered-by');

// ── CORS: orígenes de CORS_ORIGINS o, si no se define, solo red local ──
const allowList = parseOriginList(process.env.CORS_ORIGINS);
// La dirección pública (si hay) siempre se acepta
if (PUBLIC && !allowList.includes(PUBLIC.origin)) allowList.push(PUBLIC.origin);
app.use(cors({
  origin: (origin, callback) => callback(null, isAllowedOrigin(origin, allowList)),
  credentials: true,
  exposedHeaders: ['X-Total-Count', 'Content-Disposition'],
}));

// Cabeceras básicas de seguridad (sin dependencias extra)
// La página y la API salen del mismo origen, así que la política solo
// permite cargar código y datos de este mismo servidor (más las fuentes
// de Google que usa el diseño).
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');
// Dirección pública con https: quien entre por http se manda a https, y el
// navegador recuerda usar siempre https (HSTS). La red local no se toca.
if (PUBLIC?.https) {
  app.use((req, res, next) => {
    if (!viaPublicHost(req)) return next();
    if (!req.secure) return res.redirect(308, PUBLIC.url + req.originalUrl);
    res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    next();
  });
}

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=(), payment=()');
  if (!req.path.startsWith('/api/')) res.setHeader('Content-Security-Policy', CSP);
  next();
});

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

// ── Defensas de entrada (las de Kozmok, middleware/inputGuard.js) ──
// Las respuestas de la API no se guardan en caché (pueden traer datos personales),
// lo que cambia datos debe venir de esta página, y se detectan inyección SQL y XSS.
app.use('/api', (req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
app.use('/api', checkOrigin, sqlInjectionFilter, sanitizeInput);

// ── Límites de intentos ────────────────────────────────────────────
const tooMany = { error: 'Demasiados intentos. Intenta de nuevo en 15 minutos.' };
// Al pasarse del límite se responde 429 y se deja constancia (una vez cada 15 min por IP)
const limitHandler = (name) => (req, res, next, options) => {
  if (onceEvery(`limite:${name}:${ipOf(req)}`)) {
    logSecurityEvent(req, { type: 'limite_peticiones', severity: 'media', detail: `${name}: más de ${options.limit ?? options.max} peticiones en ${Math.round(options.windowMs / 60000)} min` });
  }
  res.status(options.statusCode).json(options.message);
};
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, message: tooMany, standardHeaders: true, legacyHeaders: false, handler: limitHandler('Inicio de sesión del personal') });
const studentLoginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, message: tooMany, standardHeaders: true, legacyHeaders: false, handler: limitHandler('Inicio de sesión de alumnos') });
const studentSignupLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 10, message: { error: 'Demasiados registros desde este equipo. Intenta más tarde.' }, standardHeaders: true, legacyHeaders: false, handler: limitHandler('Registro de alumnos') });
const studentResetLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 5, message: tooMany, standardHeaders: true, legacyHeaders: false, handler: limitHandler('Recuperar contraseña') });

app.use('/api/auth/login', authLimiter);
app.use('/api/students/login', studentLoginLimiter);
app.use('/api/students/register', studentSignupLimiter);
app.use('/api/students/request-reset', studentResetLimiter);
// Enlaces de los correos: límite para que nadie pruebe enlaces al azar
app.use(['/api/students/verify-email', '/api/students/reset-with-token'], studentLoginLimiter);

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
app.use('/api/counts', countsRoutes);
app.use('/api/mail', mailRoutes);
app.use('/api/reservations', reservationsRoutes);
app.use('/api/maintenance', maintenanceRoutes);
app.use('/api/loans', loansRoutes);
app.use('/api/returns', returnsRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/students', studentsRoutes);
app.use('/api/orders', ordersRoutes);
app.use('/api/backup', backupRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/paper', paperRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/devices', devicesRoutes);
app.use('/api/security', securityRoutes);

// Direcciones con las que se puede abrir el sistema (para el QR de los salones)
app.get('/api/server/addresses', authenticate, authorize('admin'), (req, res) => {
  res.json({
    // Si el puerto 80 está abierto, el QR usa la dirección sin número
    port: puerto80 ? 80 : PORT,
    // Dirección pública (PUBLIC_URL), si el sistema ya está publicado
    public_url: PUBLIC?.url || null,
    mdns: MDNS_NOMBRE,
    ips: ABIERTO_A_RED ? ipsLocales().map((i) => i.address) : [],
  });
});

// ¿Hay conexión segura? (público: lo usa la pantalla de inicio de sesión)
app.get('/api/server/secure', (req, res) => res.json(secureInfo(req)));

// Certificado de la CA del laboratorio, para instalarlo en los equipos del personal.
// Es público a propósito: solo contiene la parte pública (la llave nunca sale).
app.get('/certificado-laboratorio.crt', (req, res) => {
  if (!httpsActive()) return res.status(404).type('text').send('La conexión segura no está activada en este servidor.');
  res.setHeader('Content-Type', 'application/x-x509-ca-cert');
  res.setHeader('Content-Disposition', 'attachment; filename="certificado-laboratorio.crt"');
  res.setHeader('Cache-Control', 'no-cache');
  res.send(labCaPem());
});

// Funciones que se prenden desde el .env (por ahora solo el lector de códigos de barras).
// ESCANER=on muestra todo lo del lector; por defecto está apagado y todo se captura a mano.
app.get('/api/features', (req, res) => {
  const on = ['on', '1', 'true', 'si', 'sí', 'yes'].includes(String(process.env.ESCANER || '').trim().toLowerCase());
  res.set('Cache-Control', 'no-cache').json({ scanner: on, mail: mailConfig().enabled });
});

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', db: 'ok', time: new Date() });
  } catch {
    res.status(503).json({ status: 'error', db: 'unreachable', time: new Date() });
  }
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta no encontrada.' }));

// ── Página (frontend compilado) en la misma dirección que la API ───
if (HAY_FRONTEND) {
  app.use(express.static(FRONTEND_DIST, {
    index: false,
    setHeaders: (res, file) => {
      // Los archivos de /assets llevan huella en el nombre: se pueden guardar para siempre
      if (file.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    },
  }));
  // Rutas de React (/inventory, /student/login, ...): siempre index.html
  app.get('*', (req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(FRONTEND_DIST, 'index.html'));
  });
} else {
  app.get('/', (req, res) => res.type('text').send(
    'El backend está corriendo, pero falta compilar la página.\n' +
    'Arranca con "npm start" desde la carpeta principal del proyecto (la compila sola).'
  ));
}

app.use(errorHandler);

function mostrarDirecciones(titulo) {
  const ips = ipsLocales();
  // Para los enlaces de los correos
  setLocalBase(conPuerto(MDNS_NOMBRE || ips[0]?.address || 'localhost', puerto80 ? 80 : PORT));
  if (!ips.length) { console.log('   Sin red local detectada: solo se puede abrir desde esta computadora.'); return; }
  console.log(titulo);
  const p = puerto80 ? 80 : PORT;
  if (MDNS_NOMBRE) {
    console.log(`   Con nombre fijo (no cambia aunque cambie la IP):`);
    console.log(`     Personal:     ${conPuerto(MDNS_NOMBRE, p)}/login`);
    console.log(`     Estudiantes:  ${conPuerto(MDNS_NOMBRE, p)}/student/login`);
    console.log('   Por IP (si algún equipo no abre el nombre):');
  }
  ips.forEach((i) => console.log(`     ${conPuerto(i.address, p)}`));
  if (httpsActive()) {
    console.log(`   🔒 Personal (conexión segura): https://${MDNS_NOMBRE || ips[0].address}:${HTTPS_PORT}/login`);
    console.log(`      Primero instala el certificado del laboratorio: ${conPuerto(MDNS_NOMBRE || ips[0].address, p)}/conexion-segura`);
  }
  if (puerto80) console.log(`   (También funcionan con :${PORT}, por ejemplo ${conPuerto(MDNS_NOMBRE || ips[0].address)}/student/login)`);
}

const nombresCert = () => ({
  hosts: MDNS_NOMBRE ? [MDNS_NOMBRE] : [],
  ips: ipsLocales().map((i) => i.address),
});

// Abre https en HTTPS_PORT con el certificado del laboratorio (utils/certs.js).
async function abrirHttps() {
  if (!HTTPS_WANTED || !ABIERTO_A_RED) return null;
  let c;
  try {
    c = ensureCerts(CERTS_DIR, nombresCert());
  } catch (err) {
    console.error('⚠️  No se pudo crear el certificado para https:', err.message);
    return null;
  }
  return new Promise((resolve) => {
    const s = https.createServer({ key: c.key, cert: c.cert, minVersion: 'TLSv1.2' }, app);
    s.once('error', (err) => {
      console.log(`⚠️  No se pudo abrir https en el puerto ${HTTPS_PORT} (${err.code || err.message}). El personal podrá entrar por http.`);
      resolve(null);
    });
    s.listen(HTTPS_PORT, HOST, () => {
      setHttpsActive({ ca: c.caCert, fingerprint: fingerprint(c.caCert) });
      resolve(s);
    });
  });
}

// PostgreSQL solo debería aceptar conexiones de esta misma computadora.
async function revisarPostgres() {
  try {
    const v = (await pool.query('SHOW listen_addresses')).rows[0]?.listen_addresses || '';
    const abiertas = v.split(',').map((x) => x.trim()).filter((x) => x && !['localhost', '127.0.0.1', '::1'].includes(x));
    if (!abiertas.length) return;
    console.log(`⚠️  PostgreSQL acepta conexiones desde la red (listen_addresses = '${v}').`);
    console.log("   Si no lo necesitas, cámbialo a 'localhost' en postgresql.conf y reinicia PostgreSQL.");
    const titulo = 'La base de datos acepta conexiones desde la red';
    const ya = await pool.query(
      "SELECT 1 FROM notifications WHERE title = $1 AND created_at > NOW() - INTERVAL '7 days' LIMIT 1", [titulo]);
    if (ya.rows.length) return; // ya se avisó esta semana
    await createNotifications([{
      category: 'security', url: '/backup',
      title: titulo,
      body: `PostgreSQL tiene listen_addresses = '${v}'. Si nadie más la usa, ponlo en 'localhost' (postgresql.conf).`,
    }]).catch(() => {});
  } catch { /* sin permiso para leerlo: no pasa nada */ }
}

// Las migraciones corren ANTES de aceptar peticiones; si fallan, no arranca.
async function start() {
  try {
    console.log(`📋 Base de datos: ${process.env.DB_NAME} @ ${process.env.DB_HOST}`);
    await runMigrations();
    await startLoginGuardStore();
    await pruneSecurityEvents();
  } catch (err) {
    console.error('❌ No se pudieron aplicar las migraciones:', err.message);
    process.exit(1);
  }
  revisarPostgres();
  // Primero se intenta el puerto 80; si no se puede (ocupado o sin permiso), se
  // sigue solo con el principal.
  if (QUIERE_PUERTO_80) {
    await new Promise((resolve) => {
      const s80 = http.createServer(app);
      s80.once('error', (err) => {
        console.log(err.code === 'EADDRINUSE'
          ? '⚠️  El puerto 80 ya lo usa otro programa: las direcciones llevarán :' + PORT + '.'
          : `⚠️  No se pudo abrir el puerto 80 (${err.code || err.message}): las direcciones llevarán :${PORT}.`);
        resolve();
      });
      s80.listen(80, HOST, () => { puerto80 = true; resolve(); });
    });
  }
  const httpsServer = await abrirHttps();
  const server = app.listen(PORT, HOST, () => {
    // Revisión periódica de avisos para la campana del panel
    startNotifications();
    startAutoBackup();
    startMailNotices();
    console.log(`🚀 Servidor corriendo en http://localhost:${PORT}`);
    if (!HAY_FRONTEND) console.log('⚠️  No se encontró frontend/dist: usa "npm start" desde la carpeta principal para compilar la página.');
    if (ABIERTO_A_RED) {
      mostrarDirecciones('🌐 Desde otros equipos de la red:');
      if (MDNS_NOMBRE) iniciarMdns({ nombre: MDNS_NOMBRE });
      // Si cambia la red (otro Wi-Fi, se fue la señal y volvió) se avisa sin reiniciar.
      let antes = ipsLocales().map((i) => i.address).sort().join(',');
      setInterval(() => {
        const ahora = ipsLocales().map((i) => i.address).sort().join(',');
        if (ahora === antes) return;
        antes = ahora;
        console.log(`\n[${new Date().toLocaleTimeString('es-MX')}] Cambió la red.`);
        if (httpsServer) {
          // El certificado lleva las IPs: se rehace con las nuevas
          try {
            const c = ensureCerts(CERTS_DIR, nombresCert());
            if (c.changed) httpsServer.setSecureContext({ key: c.key, cert: c.cert });
          } catch (err) { console.error('⚠️  No se pudo renovar el certificado:', err.message); }
        }
        mostrarDirecciones('🌐 Direcciones nuevas:');
      }, 10000).unref();
    } else {
      console.log(`🔒 Solo disponible en ${HOST} (HOST en .env).`);
    }
    if (PUBLIC) {
      console.log(`🌍 Dirección pública: ${PUBLIC.url}/student/login${PUBLIC.https ? '' : '  ⚠️  sin https: ponla con https:// cuando la publiques'}`);
      if (PUBLIC.https && app.get('trust proxy') === 'loopback') console.log('   Si el https lo da un proxy en otra computadora o un túnel, pon TRUST_PROXY=1 en backend/.env');
    }
    if (!allowList.length) console.log('🔒 CORS: solo localhost y red local (define CORS_ORIGINS para restringir más).');
  });
  server.on('error', (err) => {
    console.error(err.code === 'EADDRINUSE'
      ? `❌ El puerto ${PORT} ya está en uso. ¿El servidor ya está abierto en otra ventana?`
      : `❌ No se pudo abrir el servidor: ${err.message}`);
    process.exit(1);
  });
}

start();

export default app;
