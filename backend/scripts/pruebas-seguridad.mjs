// Ataques simulados contra el sistema (como pruebas-seguridad de Kozmok).
// Con el servidor corriendo:   npm run prueba:seguridad
// Otra dirección:              npm run prueba:seguridad -- http://prestamos.local:3001
//
// No cambia datos: solo intenta entrar, inyectar SQL o código y falsificar
// sesiones; todo debe ser rechazado. Los intentos quedan en Administración →
// Seguridad (y la cuenta de alumno inventada queda bloqueada 15 min).
const BASE = (process.argv[2] || process.env.PRUEBAS_URL || 'http://localhost:3001').replace(/\/$/, '');
let ok = 0;
let fail = 0;

const leaks = (t) => /\$2[aby]\$|password_hash|syntax error|at character|pg_shadow|information_schema/i.test(t);

async function req(method, path, body, headers = {}) {
  const r = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'pruebas-seguridad/1.0', ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* no es JSON */ }
  return { status: r.status, text, json };
}

function check(name, cond, extra = '') {
  if (cond) { ok++; console.log(`  ✔ ${name}`); } else { fail++; console.log(`  ✘ ${name} ${extra}`); }
}
const title = (t) => console.log(`\n${t}`);

try {
  await req('GET', '/api/health');
} catch {
  console.error(`No se pudo conectar con ${BASE}. ¿Está corriendo el servidor (npm start)?`);
  process.exit(1);
}

title('1) Inyección SQL para saltarse el inicio de sesión');
for (const u of ["admin' OR '1'='1' --", "' OR 1=1 --", "admin'--"]) {
  const r = await req('POST', '/api/auth/login', { username: u, password: 'cualquiera' });
  check(`No entra con usuario ${u}`, r.status !== 200 && !r.json?.token, `(${r.status})`);
  check('  y no muestra detalles de la base', !leaks(r.text));
}
const rp = await req('POST', '/api/students/login', { control_number: '00000000', password: "' OR '1'='1" });
check('La contraseña tampoco se puede inyectar (portal de alumnos)', rp.status !== 200 && !rp.json?.token, `(${rp.status})`);

title('2) Leer o borrar tablas desde un buscador');
for (const q of ["x' UNION SELECT username, password_hash FROM users --", "cable'; DROP TABLE items; --", "x' AND pg_sleep(5) --"]) {
  const t0 = Date.now();
  const r = await req('GET', `/api/items/catalog?search=${encodeURIComponent(q)}`);
  check(`Bloqueado: ${q.slice(0, 40)}`, r.status === 400 || r.status === 401, `(${r.status})`);
  check('  sin datos internos y sin esperar 5 s', !leaks(r.text) && Date.now() - t0 < 4000);
}

title('3) Código HTML/JavaScript en un formulario (XSS)');
const rx = await req('POST', '/api/students/login', { control_number: '<script>alert(1)</script>', password: 'x' });
check('Se rechaza sin errores del servidor', rx.status < 500, `(${rx.status})`);
check('La respuesta no devuelve el código', !/<script>/i.test(rx.text));

title('4) Petición desde otra página (CSRF)');
const rc = await req('POST', '/api/auth/login', { username: 'admin', password: 'x' }, { Origin: 'http://pagina-maliciosa.com' });
check('Se rechaza la petición que viene de otro sitio', rc.status === 403, `(${rc.status})`);

title('5) Sesión falsa o alterada');
const fake = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6MSwicm9sZSI6ImFkbWluIn0.firma-falsa';
const rt = await req('GET', '/api/users', null, { Authorization: `Bearer ${fake}` });
check('Un token inventado no da acceso al panel', rt.status === 401 || rt.status === 403, `(${rt.status})`);
const none = 'eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJpZCI6MSwicm9sZSI6ImFkbWluIn0.';
const rn = await req('GET', '/api/users', null, { Authorization: `Bearer ${none}` });
check('Un token sin firma (alg: none) tampoco', rn.status === 401 || rn.status === 403, `(${rn.status})`);

title('6) Adivinar contraseñas (fuerza bruta)');
const victim = `prueba${Date.now() % 100000}`;
let locked = false;
for (let i = 1; i <= 9 && !locked; i++) {
  const r = await req('POST', '/api/students/login', { control_number: victim, password: `Intento#${i}` });
  if (r.status === 429) locked = true;
}
check('Tras 8 contraseñas equivocadas la cuenta se bloquea 15 min', locked);

console.log(`\nResultado: ${ok} correctas, ${fail} fallidas.`);
console.log('Los intentos quedaron registrados en Administración → Seguridad.');
process.exit(fail ? 1 : 0);
