// Arranque con un solo comando:  npm start
//   1. Revisa backend/.env (si no existe lo crea desde .env.example con un JWT_SECRET nuevo).
//   2. Instala dependencias de backend y frontend si faltan o cambió package.json.
//   3. Compila la página (frontend/dist) si no existe o si cambió el código.
//   4. Arranca el servidor: página + API en la misma dirección
//      (http://prestamos.local:3001, http://localhost:3001 o la IP del equipo).
//
//   npm run dev  → igual, pero el servidor se reinicia solo al guardar cambios del backend.
import { spawn, spawnSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BACKEND = path.join(RAIZ, 'backend');
const FRONTEND = path.join(RAIZ, 'frontend');
const DEV = process.argv.includes('--dev');
const ES_WINDOWS = process.platform === 'win32';

const paso = (msg) => console.log(`\n▶ ${msg}`);
const fallar = (msg) => { console.error(`\n❌ ${msg}`); process.exit(1); };

// Node 20 o más nuevo (lo piden nodemailer, react-router y vite)
const NODE_MAYOR = parseInt(process.versions.node.split('.')[0], 10);
if (NODE_MAYOR < 20) {
  fallar(`Este sistema necesita Node 20 o más nuevo y tienes Node ${process.versions.node}.\n` +
    '   Descarga la versión LTS de https://nodejs.org, instálala encima y vuelve a correr "npm start".');
}

function npm(args, cwd) {
  // En Windows npm es un .cmd y necesita la consola; se pasa como un solo comando
  // (los argumentos son fijos de este archivo) para evitar el aviso DEP0190 de Node.
  const r = ES_WINDOWS
    ? spawnSync(['npm', ...args].join(' '), { cwd, stdio: 'inherit', shell: true })
    : spawnSync('npm', args, { cwd, stdio: 'inherit' });
  if (r.status !== 0) fallar(`Falló "npm ${args.join(' ')}" en ${path.relative(RAIZ, cwd) || '.'}.`);
}

const mtime = (p) => { try { return fs.statSync(p).mtimeMs; } catch { return 0; } };

// Fecha más reciente de los archivos de una carpeta (sin entrar a node_modules ni dist).
function masReciente(p) {
  let st;
  try { st = fs.statSync(p); } catch { return 0; }
  if (!st.isDirectory()) return st.mtimeMs;
  let max = 0;
  for (const nombre of fs.readdirSync(p)) {
    if (nombre === 'node_modules' || nombre === 'dist') continue;
    max = Math.max(max, masReciente(path.join(p, nombre)));
  }
  return max;
}

// ── 0. Versión de Node ────────────────────────────────────────────
const [mayor, menor] = process.versions.node.split('.').map(Number);
if (mayor < 18 || (mayor === 18 && menor < 11)) fallar(`Se necesita Node.js 18.11 o más reciente (tienes ${process.versions.node}).`);

// ── 1. Configuración del backend ──────────────────────────────────
const ENV = path.join(BACKEND, '.env');
const nuevoSecreto = () => crypto.randomBytes(48).toString('hex');
if (!fs.existsSync(ENV)) {
  const ejemplo = fs.readFileSync(path.join(BACKEND, '.env.example'), 'utf8');
  fs.writeFileSync(ENV, ejemplo.replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${nuevoSecreto()}`));
  console.log('📝 Se creó backend/.env a partir de .env.example (con un JWT_SECRET nuevo).');
  console.log('   ⚠️  Abre backend/.env y pon los datos de tu PostgreSQL (DB_PASSWORD, etc.).');
} else {
  const actual = fs.readFileSync(ENV, 'utf8');
  const m = actual.match(/^JWT_SECRET=(.*)$/m);
  if (!m || m[1].trim().length < 16) {
    const nuevo = m
      ? actual.replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${nuevoSecreto()}`)
      : `${actual.trimEnd()}\nJWT_SECRET=${nuevoSecreto()}\n`;
    fs.writeFileSync(ENV, nuevo);
    console.log('🔑 JWT_SECRET estaba vacío o era muy corto: se generó uno nuevo en backend/.env.');
    console.log('   (Las sesiones abiertas tendrán que volver a iniciar.)');
  }

  // Una sola vez: con el QR en los salones, las cuentas nuevas de estudiante
  // pasan a requerir activación del personal (se puede volver a poner false).
  const env2 = fs.readFileSync(ENV, 'utf8');
  if (/^STUDENT_REQUIRE_APPROVAL=false[ \t]*$/m.test(env2) && !env2.includes('# revisado-qr')) {
    fs.writeFileSync(ENV, env2.replace(/^STUDENT_REQUIRE_APPROVAL=false[ \t]*$/m,
      '# revisado-qr: cuentas nuevas de estudiante esperan activación (pon false para que entren directo)\nSTUDENT_REQUIRE_APPROVAL=true'));
    console.log('🛡️  Las cuentas nuevas de estudiante ahora esperan activación del personal (backend/.env).');
  }
}

// ── 2. Dependencias ───────────────────────────────────────────────
for (const dir of [BACKEND, FRONTEND]) {
  const marca = path.join(dir, 'node_modules', '.package-lock.json');
  const faltan = !fs.existsSync(path.join(dir, 'node_modules'))
    || mtime(path.join(dir, 'package.json')) > mtime(marca);
  if (faltan) {
    paso(`Instalando dependencias de ${path.basename(dir)}…`);
    npm(['install'], dir);
  }
}

// ── 3. Compilar la página ─────────────────────────────────────────
const INDEX = path.join(FRONTEND, 'dist', 'index.html');
const fuentes = Math.max(
  masReciente(path.join(FRONTEND, 'src')),
  masReciente(path.join(FRONTEND, 'public')),
  mtime(path.join(FRONTEND, 'index.html')),
  mtime(path.join(FRONTEND, 'vite.config.js')),
  mtime(path.join(FRONTEND, 'package.json')),
);
if (!fs.existsSync(INDEX) || fuentes > mtime(INDEX)) {
  paso('Compilando la página (frontend)…');
  npm(['run', 'build'], FRONTEND);
} else {
  console.log('✔ Página ya compilada y al día.');
}

// ── 4. Servidor ───────────────────────────────────────────────────
paso(DEV ? 'Arrancando el servidor (se reinicia al guardar cambios)…' : 'Arrancando el servidor…');
const args = DEV ? ['--watch', 'src/app.js'] : ['src/app.js'];
const hijo = spawn(process.execPath, args, { cwd: BACKEND, stdio: 'inherit' });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => hijo.kill(s));
hijo.on('exit', (code, signal) => process.exit(signal ? 0 : (code ?? 0)));
