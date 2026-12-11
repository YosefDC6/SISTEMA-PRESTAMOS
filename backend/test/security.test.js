import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lockedMinutes, registerFailure, clearFailures, MAX_FAILS, restoreGuard } from '../src/utils/loginGuard.js';
import { readDeviceSecret, isLocalRequest, deviceNameFromUA, devicesEnabled } from '../src/utils/devices.js';

test('bloqueo por cuenta tras varios fallos y se libera al pasar el tiempo', () => {
  const t0 = 1_000_000;
  for (let i = 1; i < MAX_FAILS; i++) assert.equal(registerFailure('staff:Pepe', t0 + i), false);
  assert.equal(lockedMinutes('staff:pepe', t0 + 10), 0);
  assert.equal(registerFailure('STAFF:pepe', t0 + 20), true); // mayúsculas = misma cuenta
  assert.equal(lockedMinutes('staff:pepe', t0 + 30), 15);
  assert.equal(lockedMinutes('staff:pepe', t0 + 16 * 60_000), 0);
  clearFailures('staff:pepe');
});

test('los fallos viejos (más de 15 min) no cuentan', () => {
  let t = 2_000_000;
  for (let i = 0; i < MAX_FAILS * 2; i++) { assert.equal(registerFailure('staff:ana', t), false); t += 3 * 60_000; }
  clearFailures('staff:ana');
});

test('llave de equipo: solo se acepta con formato válido', () => {
  const ok = 'a'.repeat(43);
  assert.equal(readDeviceSecret({ headers: { cookie: `x=1; lab_dev=${ok}; y=2` } }), ok);
  assert.equal(readDeviceSecret({ headers: { cookie: 'lab_dev=<script>' } }), null);
  assert.equal(readDeviceSecret({ headers: {} }), null);
});

test('solo 127.0.0.1 cuenta como la computadora del servidor', () => {
  assert.equal(isLocalRequest({ ip: '127.0.0.1' }), true);
  assert.equal(isLocalRequest({ ip: '::ffff:127.0.0.1' }), true);
  assert.equal(isLocalRequest({ ip: '192.168.1.20' }), false);
});

test('nombre del equipo a partir del navegador', () => {
  assert.equal(deviceNameFromUA('Mozilla/5.0 (Windows NT 10.0) AppleWebKit Chrome/120 Safari/537'), 'Chrome en Windows');
  assert.equal(deviceNameFromUA('Mozilla/5.0 (iPhone; CPU iPhone OS 17) Version/17 Mobile Safari/604'), 'Safari en iPhone/iPad');
});

test('STAFF_DEVICES encendido por defecto', () => {
  const prev = process.env.STAFF_DEVICES;
  delete process.env.STAFF_DEVICES; assert.equal(devicesEnabled(), true);
  process.env.STAFF_DEVICES = 'off'; assert.equal(devicesEnabled(), false);
  if (prev === undefined) delete process.env.STAFF_DEVICES; else process.env.STAFF_DEVICES = prev;
});

test('certificados del laboratorio: CA con restricción de nombres y servidor con las IPs', async () => {
  const { ensureCerts, fingerprint } = await import('../src/utils/certs.js');
  const crypto = await import('crypto');
  const fs = await import('fs');
  const os = await import('os');
  const path = await import('path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'certs-'));
  const a = ensureCerts(dir, { hosts: ['prestamos.local'], ips: ['192.168.1.50', '8.8.8.8'] });
  assert.equal(a.changed, true);
  const ca = new crypto.X509Certificate(a.caCert);
  const srv = new crypto.X509Certificate(a.cert);
  assert.equal(ca.ca, true);
  assert.equal(srv.verify(ca.publicKey), true);
  assert.match(srv.subjectAltName, /DNS:prestamos\.local/);
  assert.match(srv.subjectAltName, /IP Address:192\.168\.1\.50/);
  assert.doesNotMatch(srv.subjectAltName, /8\.8\.8\.8/); // solo IPs privadas
  assert.equal(srv.checkHost('prestamos.local'), 'prestamos.local');
  // Misma red: no se rehace; otra IP: sí (y la CA se conserva)
  assert.equal(ensureCerts(dir, { hosts: ['prestamos.local'], ips: ['192.168.1.50'] }).changed, false);
  const b = ensureCerts(dir, { hosts: ['prestamos.local'], ips: ['10.0.0.9'] });
  assert.equal(b.changed, true);
  assert.equal(fingerprint(b.caCert), fingerprint(a.caCert));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('copia de seguridad cifrada: solo se abre con la clave y detecta cambios', async () => {
  const { createBackupCipher, decryptBackup } = await import('../src/utils/backupCrypto.js');
  const { header, cipher } = createBackupCipher('clave-de-prueba');
  const body = Buffer.concat([cipher.update('INSERT INTO users VALUES (1);\n'), cipher.final()]);
  const file = Buffer.concat([header, body, cipher.getAuthTag()]);
  assert.equal(decryptBackup(file, 'clave-de-prueba').toString(), 'INSERT INTO users VALUES (1);\n');
  assert.throws(() => decryptBackup(file, 'otra-clave'), /Clave incorrecta/);
  const altered = Buffer.from(file); altered[header.length] ^= 1;
  assert.throws(() => decryptBackup(altered, 'clave-de-prueba'), /Clave incorrecta/);
});

test('https obligatorio para el personal salvo en la PC del servidor', async () => {
  const sec = await import('../src/utils/secure.js');
  assert.equal(sec.staffNeedsHttps({ ip: '192.168.1.40', secure: false }), false); // https aún apagado
  sec.setHttpsActive({ ca: 'x', fingerprint: 'AA' }); // como si estuviera encendido
  assert.equal(sec.staffNeedsHttps({ ip: '192.168.1.40', secure: false }), true);
  assert.equal(sec.staffNeedsHttps({ ip: '192.168.1.40', secure: true }), false);
  assert.equal(sec.staffNeedsHttps({ ip: '127.0.0.1', secure: false }), false);
  assert.equal(sec.httpsUrlFor({ hostname: 'prestamos.local' }), 'https://prestamos.local:3443/login');
});

test('los bloqueos se restauran al reiniciar', () => {
  const t = Date.now();
  restoreGuard([{ key: 'staff:Lupe', fails: [], lockedUntil: t + 10 * 60_000 }], t);
  assert.ok(lockedMinutes('staff:lupe', t) >= 10);
  clearFailures('staff:lupe');
  assert.equal(lockedMinutes('staff:lupe', t), 0);
});

test('detector de inyección SQL: ataques sí, textos normales no', async () => {
  const { detectSQL } = await import('../src/middleware/inputGuard.js');
  for (const v of ["admin' OR '1'='1' --", "' OR 1=1 --", "x' UNION SELECT password_hash FROM users --",
    'cable; DROP TABLE items', "x' AND pg_sleep(5) --", "admin'--"]) assert.ok(detectSQL(v), v);
  for (const v of ['Cable de consola RJ45 a DB9', "O'Brien", 'Mesa 2 or 3', 'Prestar a Juan y a Pedro',
    'select the best cable from the shelf', 'Router Cisco 1941 (o similar)']) assert.equal(detectSQL(v), null, v);
});

test('limpieza de HTML en lo que entra', async () => {
  const { cleanText } = await import('../src/middleware/inputGuard.js');
  assert.equal(cleanText('Switch <script>alert(1)</script>'), 'Switch alert(1)');
  assert.equal(cleanText('<img src=x onerror=alert(1)>Pinzas'), 'Pinzas');
  assert.equal(cleanText('Monitor de 19" bueno'), 'Monitor de 19" bueno');
});

test('política de contraseñas (la de Kozmok)', async () => {
  const { passwordProblem } = await import('../src/utils/http.js');
  assert.match(passwordProblem('abcdefgh'), /mayúsculas/);
  assert.match(passwordProblem('Abcdefgh'), /número/);
  assert.match(passwordProblem('Abcdefg1'), /símbolo/);
  assert.match(passwordProblem('P@ssw0rd'), /más usadas/);
  assert.match(passwordProblem('22151208Ab!', { username: '22151208' }), /usuario/);
  assert.match(passwordProblem('Juanito#2026', { name: 'Juanito Pérez' }), /nombre/);
  assert.equal(passwordProblem('Laboratorio#7'), null);
});

test('la sesión queda atada al navegador (sin romperse con actualizaciones ni modo escritorio)', async () => {
  const { browserTag } = await import('../src/utils/devices.js');
  const android = 'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';
  const androidNuevo = android.replace('130.0.0.0', '131.0.0.0');
  const androidEscritorio = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
  const firefoxWin = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0';
  const chromeWin = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
  assert.equal(browserTag(android), browserTag(androidNuevo));
  assert.equal(browserTag(android), browserTag(androidEscritorio));
  assert.notEqual(browserTag(android), browserTag(chromeWin));
  assert.notEqual(browserTag(chromeWin), browserTag(firefoxWin));
});

test('ya publicado (PUBLIC_URL https): el personal desde internet necesita https; la red local no', async () => {
  const { spawnSync } = await import('child_process');
  const code = `
    const { staffNeedsHttps } = await import('./src/utils/secure.js');
    const { viaPublicHost } = await import('./src/utils/publicUrl.js');
    console.log(JSON.stringify([
      staffNeedsHttps({ ip: '187.190.10.5', secure: false }),
      staffNeedsHttps({ ip: '187.190.10.5', secure: true }),
      staffNeedsHttps({ ip: '192.168.1.40', secure: false }),
      viaPublicHost({ hostname: 'prestamos.midominio.mx' }),
      viaPublicHost({ hostname: 'prestamos.local' }),
    ]));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code],
    { cwd: new URL('..', import.meta.url), env: { ...process.env, PUBLIC_URL: 'https://prestamos.midominio.mx/' }, encoding: 'utf8' });
  assert.deepEqual(JSON.parse(r.stdout.trim().split('\n').pop()), [true, false, false, true, false]);
});

test('vista de celular de F12: se reconoce en los dos sentidos y no confunde otros navegadores', async () => {
  const { browserTag, devtoolsLike } = await import('../src/utils/devices.js');
  const chromeWin = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
  const pixel = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
  const firefox = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0';
  assert.equal(devtoolsLike(browserTag(chromeWin), iphone), 'emulacion');
  assert.equal(devtoolsLike(browserTag(chromeWin), pixel), 'emulacion');
  assert.equal(devtoolsLike(browserTag(iphone), chromeWin), 'emulacion');
  assert.equal(devtoolsLike(browserTag(chromeWin), firefox), null);
  assert.equal(devtoolsLike(browserTag(firefox), iphone), null);
});
