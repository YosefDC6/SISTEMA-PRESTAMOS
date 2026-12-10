// Abre el firewall de Windows SOLO para la red local:  npm run firewall
// (Ejecuta la terminal como administrador.)
//
// Si la red de la escuela está marcada como "Pública", Windows bloquea a los
// celulares de los alumnos aunque el servidor esté bien. Esta regla deja entrar
// a los puertos del sistema solo a equipos de la misma red (remoteip=localsubnet):
// desde internet o desde otra red no se puede, ni con la red marcada como pública.
//   npm run firewall -- quitar   → borra la regla
import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// Sin espacios para que netsh lo reciba tal cual
const NOMBRE = 'SistemaPrestamos-LabRedes-SoloRedLocal';

if (process.platform !== 'win32') {
  console.log('Esto solo hace falta en Windows. En Linux/Mac abre los puertos 80 y 3001 para tu red local con el firewall de tu sistema.');
  process.exit(0);
}

// Puertos del .env (o los de siempre)
const env = (() => {
  try { return fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../backend/.env'), 'utf8'); } catch { return ''; }
})();
const val = (k, d) => (env.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1] || '').trim() || d;
const ports = [val('PORT', '3001')];
if (!/^(no|0|false|off|apagado)$/i.test(val('PUERTO_80', 'si'))) ports.push('80');
if (/^(si|sí|1|true|on)$/i.test(val('HTTPS', 'no'))) ports.push(val('HTTPS_PORT', '3443'));

const netsh = (...args) => spawnSync('netsh', ['advfirewall', 'firewall', ...args], { encoding: 'utf8' });

const NOMBRE_MDNS = `${NOMBRE}-mDNS`;
netsh('delete', 'rule', `name=${NOMBRE}`);
netsh('delete', 'rule', `name=${NOMBRE_MDNS}`);
if (process.argv[2] === 'quitar') {
  console.log('Listo: se quitó la regla del firewall.');
  process.exit(0);
}
const r = netsh('add', 'rule', `name=${NOMBRE}`, 'dir=in', 'action=allow', 'protocol=TCP',
  `localport=${[...new Set(ports)].join(',')}`, 'remoteip=localsubnet', 'profile=any');
if (r.status !== 0) {
  console.error((r.stdout || r.stderr || '').trim());
  console.error('\nNo se pudo crear la regla. Abre la terminal como ADMINISTRADOR (clic derecho → "Ejecutar como administrador") y vuelve a correr: npm run firewall');
  process.exit(1);
}
// prestamos.local (mDNS, 5353/UDP), también solo desde la red local
if (!/^(no|0|false|apagado)$/i.test(val('MDNS_NOMBRE', 'prestamos'))) {
  const m = netsh('add', 'rule', `name=${NOMBRE_MDNS}`, 'dir=in', 'action=allow', 'protocol=UDP', 'localport=5353', 'remoteip=localsubnet', 'profile=any');
  if (m.status !== 0) console.error('⚠️  No se pudo abrir 5353/UDP: el nombre .local no funcionará, usa la IP.');
}
console.log(`Listo: el firewall deja entrar a los puertos ${[...new Set(ports)].join(', ')} solo desde la red local.`);
console.log('Si Windows ya había creado reglas para "Node.js" que permiten "Cualquiera", puedes desactivarlas en');
console.log('"Firewall de Windows Defender con seguridad avanzada" → Reglas de entrada.');
